use super::*;
use crate::{BargainState, Error, MandateState};

const OK: Values = (1_400, 30, 21);

fn try_strike(w: &World, ids: (u32, u32), v: Values) -> Result<u32, Error> {
    match w.c().try_strike(
        &w.terms(ids, v),
        &w.buyer.slips(&w.env, v),
        &w.seller.slips(&w.env, v),
    ) {
        Ok(id) => Ok(id.unwrap()),
        Err(e) => Err(e.unwrap()),
    }
}

#[test]
fn striking_pays_the_deposit_and_holds_the_balance() {
    let w = World::new();
    let id = w.struck_at(OK);
    let b = w.c().bargain(&id);
    assert_eq!(b.price, 1_400 * ONE);
    assert_eq!(b.deposit, 420 * ONE);
    assert_eq!(b.held, 980 * ONE);
    assert_eq!(b.due_at, T0 + 21 * DAY);
    assert_eq!(b.state, BargainState::Struck);
    assert_eq!(w.balance(&w.buyer.owner), 8_600 * ONE);
    assert_eq!(w.balance(&w.seller.owner), 420 * ONE);
    assert_eq!(w.balance(&w.id), 980 * ONE);
    assert_eq!(w.c().mandate(&1).state, MandateState::Struck(id));
    assert_eq!(w.c().mandate(&2).state, MandateState::Struck(id));
}

#[test]
fn a_bargain_can_sit_exactly_on_every_limit() {
    for v in [(1_500, 40, 30), (1_200, 20, 10)] {
        let w = World::new();
        let ids = w.open_both();
        assert_eq!(try_strike(&w, ids, v), Ok(1));
    }
}

/// The heart of the product: one step past any limit and the contract refuses,
/// even though both agents signed and the cheat holds the owner's seed.
#[test]
fn nothing_strikes_one_step_past_any_limit() {
    for (v, want) in [
        ((1_501, 30, 21), Error::BuyerPrice),
        ((1_400, 41, 21), Error::BuyerDeposit),
        ((1_400, 30, 31), Error::BuyerDays),
        ((1_199, 30, 21), Error::SellerPrice),
        ((1_400, 19, 21), Error::SellerDeposit),
        ((1_400, 30, 9), Error::SellerDays),
    ] {
        let w = World::new();
        let ids = w.open_both();
        assert_eq!(try_strike(&w, ids, v), Err(want), "{v:?}");
        assert_eq!(w.balance(&w.buyer.owner), 10_000 * ONE);
        assert_eq!(w.c().mandate(&ids.0).state, MandateState::Open);
        // The refusal costs nothing: a fair bargain still strikes.
        assert_eq!(try_strike(&w, ids, OK), Ok(1));
    }
}

#[test]
fn a_slip_for_a_lower_price_does_not_prove_a_higher_one() {
    let w = World::new();
    let ids = w.open_both();
    let v = (1_450, 30, 21);
    let got = w.c().try_strike(
        &w.terms(ids, v),
        &w.buyer.slips(&w.env, OK),
        &w.seller.slips(&w.env, v),
    );
    assert_eq!(got, Err(Ok(Error::BuyerPrice)));
}

#[test]
fn a_mandate_strikes_once() {
    let w = World::new();
    let ids = w.open_both();
    assert_eq!(try_strike(&w, ids, OK), Ok(1));
    assert_eq!(try_strike(&w, ids, OK), Err(Error::MandateClosed));
    let again = w.open_at(&w.seller, &w.table());
    assert_eq!(
        try_strike(&w, (ids.0, again), OK),
        Err(Error::MandateClosed)
    );
}

#[test]
fn revoked_and_expired_mandates_do_not_strike() {
    let w = World::new();
    let ids = w.open_both();
    w.c().revoke(&ids.1);
    assert_eq!(try_strike(&w, ids, OK), Err(Error::MandateClosed));

    let w = World::new();
    let ids = w.open_both();
    w.wait(7 * DAY);
    assert_eq!(try_strike(&w, ids, OK), Err(Error::MandateExpired));

    let w = World::new();
    let ids = w.open_both();
    w.wait(7 * DAY - 1);
    assert_eq!(try_strike(&w, ids, OK), Ok(1));
}

#[test]
fn both_sides_must_sit_at_the_same_table() {
    let w = World::new();
    let base = w.table();
    let buy = w.open_at(&w.buyer, &base);
    let other = Address::generate(&w.env);
    for t in [
        Table {
            brief: w.hash(2),
            ..base.clone()
        },
        Table {
            token: other.clone(),
            ..base.clone()
        },
        Table {
            step: ONE + 1,
            ..base.clone()
        },
        Table {
            inspect_secs: 2 * DAY,
            ..base.clone()
        },
        Table {
            arbiter: Some(other),
            ..base.clone()
        },
        Table {
            arbiter: None,
            ..base.clone()
        },
    ] {
        let sell = w.open_at(&w.seller, &t);
        assert_eq!(try_strike(&w, (buy, sell), OK), Err(Error::DifferentTables));
    }
}

#[test]
fn mandates_must_be_on_opposite_sides_and_exist() {
    let w = World::new();
    let (buy, sell) = w.open_both();
    assert_eq!(try_strike(&w, (sell, buy), OK), Err(Error::WrongSide));
    assert_eq!(try_strike(&w, (buy, buy), OK), Err(Error::WrongSide));
    assert_eq!(try_strike(&w, (buy, 9), OK), Err(Error::NoSuchMandate));
}

#[test]
fn nobody_bargains_with_themselves() {
    let w = World::new();
    let t = w.table();
    let buy = w.open_at(&w.buyer, &t);
    let mut same_owner = w.seller.clone();
    same_owner.owner = w.buyer.owner.clone();
    let mut same_agent = w.seller.clone();
    same_agent.agent = w.buyer.agent.clone();
    for p in [same_owner, same_agent] {
        let sell = w.open_at(&p, &t);
        assert_eq!(try_strike(&w, (buy, sell), OK), Err(Error::SameParty));
    }
}

#[test]
fn an_owner_can_name_the_only_counterparty() {
    let w = World::new();
    let open = |p: &Party, only: &Address| {
        w.c().open(
            &p.owner,
            &p.agent,
            &p.side,
            &w.table(),
            &p.seals(&w.env),
            &Some(only.clone()),
            &(T0 + DAY),
        )
    };
    let stranger = Address::generate(&w.env);
    let (buy, sell) = w.open_both();
    let buy_elsewhere = open(&w.buyer, &stranger);
    let sell_elsewhere = open(&w.seller, &stranger);
    assert_eq!(
        try_strike(&w, (buy_elsewhere, sell), OK),
        Err(Error::NotInvited)
    );
    assert_eq!(
        try_strike(&w, (buy, sell_elsewhere), OK),
        Err(Error::NotInvited)
    );
    let buy_here = open(&w.buyer, &w.seller.owner);
    let sell_here = open(&w.seller, &w.buyer.owner);
    assert_eq!(try_strike(&w, (buy_here, sell_here), OK), Ok(1));
}

#[test]
fn values_off_the_scale_are_refused() {
    let w = World::new();
    let ids = w.open_both();
    for v in [
        (0, 30, 21),
        (10_001, 30, 21),
        (1_400, 101, 21),
        (1_400, 30, 366),
    ] {
        assert_eq!(try_strike(&w, ids, v), Err(Error::OutOfRange), "{v:?}");
    }
}

#[test]
fn the_buyer_must_have_the_money_and_have_allowed_it() {
    let w = World::new();
    let ids = w.open_both();
    w.allow(&w.buyer.owner, 1_400 * ONE - 1);
    assert_eq!(try_strike(&w, ids, OK), Err(Error::NotFunded));
    w.allow(&w.buyer.owner, 10_000 * ONE);
    w.money()
        .transfer(&w.buyer.owner, &w.arbiter, &(8_600 * ONE + 1));
    assert_eq!(try_strike(&w, ids, OK), Err(Error::NotFunded));
    w.money().transfer(&w.arbiter, &w.buyer.owner, &1);
    assert_eq!(try_strike(&w, ids, OK), Ok(1));
}

#[test]
fn a_full_deposit_closes_at_once_and_no_deposit_holds_it_all() {
    let mut w = World::new();
    w.buyer.limits.1 = 100;
    let id = w.struck_at((1_300, 100, 15));
    assert_eq!(w.c().bargain(&id).state, BargainState::Paid);
    assert_eq!(w.balance(&w.seller.owner), 1_300 * ONE);
    assert_eq!(w.balance(&w.id), 0);

    let mut w = World::new();
    w.seller.limits.1 = 0;
    let id = w.struck_at((1_300, 0, 15));
    assert_eq!(w.c().bargain(&id).held, 1_300 * ONE);
    assert_eq!(w.balance(&w.seller.owner), 0);
}

#[test]
fn the_deposit_rounds_down() {
    let w = World::new();
    let t = Table {
        step: 1,
        ..w.table()
    };
    let ids = (w.open_at(&w.buyer, &t), w.open_at(&w.seller, &t));
    let id = try_strike(&w, ids, (1_333, 33, 21)).unwrap();
    let b = w.c().bargain(&id);
    assert_eq!((b.price, b.deposit, b.held), (1_333, 439, 894));
}
