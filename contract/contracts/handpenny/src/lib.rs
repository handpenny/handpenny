#![no_std]
//! Handpenny: AI agents strike bargains inside limits their owners sealed.
//!
//! Each owner opens a mandate that seals the most (or least) their agent may
//! agree to. `strike` closes a bargain only if both agents signed the same
//! terms and both owners' seals hold. The deposit goes to the seller at once
//! and the balance is held here until delivery.
//!
//! There is no admin, no upgrade and no fee. `SPEC.md` is the source of truth.

use soroban_sdk::{contract, contractimpl, token::TokenClient, Address, BytesN, Env, IntoVal};

mod error;
mod event;
mod store;
mod types;

#[cfg(test)]
mod test;

pub use error::Error;
pub use event::{Closed, Delivered, Objected, Opened, Revoked, Struck};
pub use types::{
    Bargain, BargainState, Counts, Mandate, MandateState, Seals, Side, Slips, Table, Terms,
};

use handpenny_seal::{holds, Bound};

/// Largest price, in price steps.
pub const PRICE_STEPS: u32 = 10_000;
/// Largest deposit, in percent.
pub const DEPOSIT_STEPS: u32 = 100;
/// Longest delivery time, in days.
pub const DAY_STEPS: u32 = 365;

const MINUTE: u64 = 60;
const DAY: u64 = 86_400;
const MIN_INSPECT: u64 = MINUTE;
const MAX_INSPECT: u64 = 30 * DAY;
const MAX_MANDATE_LIFE: u64 = 90 * DAY;

#[contract]
pub struct Handpenny;

#[contractimpl]
impl Handpenny {
    // ---- before the handshake ----

    /// Record an owner's permission for `agent` to strike one bargain.
    #[allow(clippy::too_many_arguments)]
    pub fn open(
        env: Env,
        owner: Address,
        agent: Address,
        side: Side,
        table: Table,
        seals: Seals,
        only_with: Option<Address>,
        expires_at: u64,
    ) -> Result<u32, Error> {
        owner.require_auth();

        if table.step <= 0 || table.step.checked_mul(PRICE_STEPS as i128).is_none() {
            return Err(Error::BadStep);
        }
        if !(MIN_INSPECT..=MAX_INSPECT).contains(&table.inspect_secs) {
            return Err(Error::BadInspection);
        }
        let now = env.ledger().timestamp();
        if expires_at <= now || expires_at > now + MAX_MANDATE_LIFE {
            return Err(Error::BadExpiry);
        }
        if table.arbiter.as_ref() == Some(&owner) || only_with.as_ref() == Some(&owner) {
            return Err(Error::SameParty);
        }

        let brief = table.brief.clone();
        let id = store::add_mandate(
            &env,
            &Mandate {
                owner: owner.clone(),
                agent,
                side,
                table,
                seals,
                only_with,
                expires_at,
                state: MandateState::Open,
            },
        );
        Opened {
            id,
            owner,
            side,
            brief,
            expires_at,
        }
        .publish(&env);
        Ok(id)
    }

    /// Close an open mandate. Offers signed under it stop working.
    pub fn revoke(env: Env, id: u32) -> Result<(), Error> {
        let mut mandate = store::mandate(&env, id)?;
        mandate.owner.require_auth();
        if mandate.state != MandateState::Open {
            return Err(Error::MandateClosed);
        }
        mandate.state = MandateState::Revoked;
        store::set_mandate(&env, id, &mandate);
        Revoked { id }.publish(&env);
        Ok(())
    }

    // ---- the handshake ----

    /// Strike a bargain on terms both agents signed.
    ///
    /// Each agent authorizes `terms` alone, not the slips, so one side can sign
    /// an offer before the other side has decided.
    pub fn strike(
        env: Env,
        terms: Terms,
        buy_slips: Slips,
        sell_slips: Slips,
    ) -> Result<u32, Error> {
        let mut buy = store::mandate(&env, terms.buy)?;
        let mut sell = store::mandate(&env, terms.sell)?;
        check_pair(&env, &buy, &sell)?;
        if !(1..=PRICE_STEPS).contains(&terms.price)
            || terms.deposit > DEPOSIT_STEPS
            || terms.days > DAY_STEPS
        {
            return Err(Error::OutOfRange);
        }

        let signed = (terms.clone(),).into_val(&env);
        buy.agent.require_auth_for_args(signed);
        let signed = (terms.clone(),).into_val(&env);
        sell.agent.require_auth_for_args(signed);

        check_seals(&env, &terms, &buy, &buy_slips)?;
        check_seals(&env, &terms, &sell, &sell_slips)?;

        // `open` checked that step * PRICE_STEPS fits, and price <= PRICE_STEPS.
        let price = buy.table.step * terms.price as i128;
        let deposit = percent(price, terms.deposit);
        let held = price - deposit;

        let token = TokenClient::new(&env, &buy.table.token);
        let here = env.current_contract_address();
        if token.allowance(&buy.owner, &here) < price || token.balance(&buy.owner) < price {
            return Err(Error::NotFunded);
        }

        let now = env.ledger().timestamp();
        let due_at = now + terms.days as u64 * DAY;
        let id = store::add_bargain(
            &env,
            &Bargain {
                terms: terms.clone(),
                buyer: buy.owner.clone(),
                seller: sell.owner.clone(),
                token: buy.table.token.clone(),
                arbiter: buy.table.arbiter.clone(),
                price,
                deposit,
                held,
                struck_at: now,
                due_at,
                inspect_secs: buy.table.inspect_secs,
                evidence: None,
                objection: None,
                state: if held == 0 {
                    BargainState::Paid
                } else {
                    BargainState::Struck
                },
            },
        );
        buy.state = MandateState::Struck(id);
        sell.state = MandateState::Struck(id);
        store::set_mandate(&env, terms.buy, &buy);
        store::set_mandate(&env, terms.sell, &sell);

        if deposit > 0 {
            token.transfer_from(&here, &buy.owner, &sell.owner, &deposit);
        }
        if held > 0 {
            token.transfer_from(&here, &buy.owner, &here, &held);
        }

        Struck {
            id,
            buyer: buy.owner,
            seller: sell.owner,
            terms,
            price,
            deposit,
            held,
            due_at,
        }
        .publish(&env);
        Ok(id)
    }

    // ---- after the handshake ----

    /// The seller says the goods arrived. Starts the inspection window.
    pub fn deliver(env: Env, id: u32, evidence: BytesN<32>) -> Result<(), Error> {
        let mut bargain = open_bargain(&env, id)?;
        bargain.seller.require_auth();
        if bargain.state != BargainState::Struck {
            return Err(Error::AlreadyDelivered);
        }
        let now = env.ledger().timestamp();
        bargain.state = BargainState::Delivered(now);
        bargain.evidence = Some(evidence.clone());
        store::set_bargain(&env, id, &bargain);
        Delivered {
            id,
            evidence,
            object_before: now + bargain.inspect_secs,
        }
        .publish(&env);
        Ok(())
    }

    /// The buyer is satisfied. Pays the held balance to the seller.
    pub fn accept(env: Env, id: u32) -> Result<(), Error> {
        let bargain = open_bargain(&env, id)?;
        bargain.buyer.require_auth();
        let held = bargain.held;
        close(&env, id, bargain, BargainState::Paid, held);
        Ok(())
    }

    /// The buyer objects to what was delivered. Stops the clock.
    pub fn object(env: Env, id: u32, reason: BytesN<32>) -> Result<(), Error> {
        let mut bargain = open_bargain(&env, id)?;
        bargain.buyer.require_auth();
        let BargainState::Delivered(at) = bargain.state else {
            return Err(Error::NotDelivered);
        };
        if env.ledger().timestamp() >= at + bargain.inspect_secs {
            return Err(Error::WindowOver);
        }
        bargain.state = BargainState::Objected;
        bargain.objection = Some(reason.clone());
        store::set_bargain(&env, id, &bargain);
        Objected { id, reason }.publish(&env);
        Ok(())
    }

    /// The inspection window ended without an objection. Pays the seller.
    ///
    /// Anyone may call this, because the money can only go to the seller.
    pub fn claim(env: Env, id: u32) -> Result<(), Error> {
        let bargain = open_bargain(&env, id)?;
        let BargainState::Delivered(at) = bargain.state else {
            return Err(Error::NotDelivered);
        };
        if env.ledger().timestamp() < at + bargain.inspect_secs {
            return Err(Error::WindowOpen);
        }
        let held = bargain.held;
        close(&env, id, bargain, BargainState::Paid, held);
        Ok(())
    }

    /// The deadline passed with nothing delivered. Returns the held balance.
    pub fn reclaim(env: Env, id: u32) -> Result<(), Error> {
        let bargain = open_bargain(&env, id)?;
        bargain.buyer.require_auth();
        if bargain.state != BargainState::Struck {
            return Err(Error::AlreadyDelivered);
        }
        if env.ledger().timestamp() <= bargain.due_at {
            return Err(Error::NotDueYet);
        }
        close(&env, id, bargain, BargainState::Refunded, 0);
        Ok(())
    }

    /// Both owners agree how to split the held balance.
    pub fn settle(env: Env, id: u32, to_seller: i128) -> Result<(), Error> {
        let bargain = open_bargain(&env, id)?;
        bargain.buyer.require_auth();
        bargain.seller.require_auth();
        split(&env, id, bargain, to_seller)
    }

    /// The arbiter both sides named splits the held balance after an objection.
    pub fn arbitrate(env: Env, id: u32, to_seller: i128) -> Result<(), Error> {
        let bargain = open_bargain(&env, id)?;
        let Some(arbiter) = bargain.arbiter.clone() else {
            return Err(Error::NoArbiter);
        };
        arbiter.require_auth();
        if bargain.state != BargainState::Objected {
            return Err(Error::NotObjected);
        }
        split(&env, id, bargain, to_seller)
    }

    // ---- reading ----

    pub fn mandate(env: Env, id: u32) -> Result<Mandate, Error> {
        store::mandate(&env, id)
    }

    pub fn bargain(env: Env, id: u32) -> Result<Bargain, Error> {
        store::bargain(&env, id)
    }

    pub fn counts(env: Env) -> Counts {
        store::counts(&env)
    }
}

/// Everything about a pair of mandates that does not depend on the terms.
fn check_pair(env: &Env, buy: &Mandate, sell: &Mandate) -> Result<(), Error> {
    if buy.side != Side::Buy || sell.side != Side::Sell {
        return Err(Error::WrongSide);
    }
    let now = env.ledger().timestamp();
    for mandate in [buy, sell] {
        if mandate.state != MandateState::Open {
            return Err(Error::MandateClosed);
        }
        if now >= mandate.expires_at {
            return Err(Error::MandateExpired);
        }
    }
    if buy.table != sell.table {
        return Err(Error::DifferentTables);
    }
    if buy.owner == sell.owner || buy.agent == sell.agent {
        return Err(Error::SameParty);
    }
    let invited = |guest: &Option<Address>, owner: &Address| match guest {
        Some(only) => only == owner,
        None => true,
    };
    if !invited(&buy.only_with, &sell.owner) || !invited(&sell.only_with, &buy.owner) {
        return Err(Error::NotInvited);
    }
    Ok(())
}

/// Check all three haggled values against one owner's seals, cheapest first.
fn check_seals(env: &Env, terms: &Terms, mandate: &Mandate, slips: &Slips) -> Result<(), Error> {
    let seals = &mandate.seals;
    let (bound, price, deposit, days) = match mandate.side {
        Side::Buy => (
            Bound::AtMost,
            Error::BuyerPrice,
            Error::BuyerDeposit,
            Error::BuyerDays,
        ),
        Side::Sell => (
            Bound::AtLeast,
            Error::SellerPrice,
            Error::SellerDeposit,
            Error::SellerDays,
        ),
    };
    if !holds(
        env,
        bound,
        terms.deposit,
        DEPOSIT_STEPS,
        &slips.deposit,
        &seals.deposit,
    ) {
        return Err(deposit);
    }
    if !holds(env, bound, terms.days, DAY_STEPS, &slips.days, &seals.days) {
        return Err(days);
    }
    if !holds(
        env,
        bound,
        terms.price,
        PRICE_STEPS,
        &slips.price,
        &seals.price,
    ) {
        return Err(price);
    }
    Ok(())
}

/// `pct` percent of `amount`, rounded down, without overflowing on large amounts.
fn percent(amount: i128, pct: u32) -> i128 {
    let pct = pct as i128;
    (amount / 100) * pct + (amount % 100) * pct / 100
}

fn open_bargain(env: &Env, id: u32) -> Result<Bargain, Error> {
    let bargain = store::bargain(env, id)?;
    match bargain.state {
        BargainState::Struck | BargainState::Delivered(_) | BargainState::Objected => Ok(bargain),
        BargainState::Paid | BargainState::Refunded | BargainState::Split(_) => {
            Err(Error::BargainClosed)
        }
    }
}

fn split(env: &Env, id: u32, bargain: Bargain, to_seller: i128) -> Result<(), Error> {
    if !(0..=bargain.held).contains(&to_seller) {
        return Err(Error::BadSplit);
    }
    close(env, id, bargain, BargainState::Split(to_seller), to_seller);
    Ok(())
}

/// Close a bargain and pay out everything held. The only way money leaves.
fn close(env: &Env, id: u32, mut bargain: Bargain, state: BargainState, to_seller: i128) {
    let to_buyer = bargain.held - to_seller;
    bargain.held = 0;
    bargain.state = state;
    store::set_bargain(env, id, &bargain);

    let token = TokenClient::new(env, &bargain.token);
    let here = env.current_contract_address();
    if to_seller > 0 {
        token.transfer(&here, &bargain.seller, &to_seller);
    }
    if to_buyer > 0 {
        token.transfer(&here, &bargain.buyer, &to_buyer);
    }
    Closed {
        id,
        to_seller,
        to_buyer,
    }
    .publish(env);
}
