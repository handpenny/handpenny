//! Storage. Counts live in the instance entry; each mandate and bargain has its own.
//!
//! Users pay rent for their own entries and never for the contract itself. See
//! `SPEC.md` section 11 before adding an `extend_ttl` on the instance.

use soroban_sdk::{contracttype, Env};

use crate::{
    error::Error,
    types::{Bargain, Counts, Mandate},
    DAY,
};

/// Ledgers close every five to six seconds. Counting five buys a little extra.
const SECS_PER_LEDGER: u64 = 5;
/// How long a bargain stays readable after its last possible deadline.
const GRACE: u64 = 30 * DAY;

#[contracttype]
#[derive(Clone)]
pub enum Key {
    Counts,
    Mandate(u32),
    Bargain(u32),
}

pub fn counts(env: &Env) -> Counts {
    env.storage()
        .instance()
        .get(&Key::Counts)
        .unwrap_or_default()
}

fn set_counts(env: &Env, counts: &Counts) {
    env.storage().instance().set(&Key::Counts, counts);
}

pub fn mandate(env: &Env, id: u32) -> Result<Mandate, Error> {
    env.storage()
        .persistent()
        .get(&Key::Mandate(id))
        .ok_or(Error::NoSuchMandate)
}

pub fn set_mandate(env: &Env, id: u32, mandate: &Mandate) {
    let key = Key::Mandate(id);
    env.storage().persistent().set(&key, mandate);
    keep_until(env, &key, mandate.expires_at);
}

pub fn add_mandate(env: &Env, mandate: &Mandate) -> u32 {
    let mut counts = counts(env);
    counts.mandates += 1;
    set_counts(env, &counts);
    set_mandate(env, counts.mandates, mandate);
    counts.mandates
}

pub fn bargain(env: &Env, id: u32) -> Result<Bargain, Error> {
    env.storage()
        .persistent()
        .get(&Key::Bargain(id))
        .ok_or(Error::NoSuchBargain)
}

pub fn set_bargain(env: &Env, id: u32, bargain: &Bargain) {
    let key = Key::Bargain(id);
    env.storage().persistent().set(&key, bargain);
    if bargain.held > 0 {
        let last_delivery = bargain.due_at.max(env.ledger().timestamp());
        keep_until(env, &key, last_delivery + bargain.inspect_secs + GRACE);
    }
}

pub fn add_bargain(env: &Env, bargain: &Bargain) -> u32 {
    let mut counts = counts(env);
    counts.bargains += 1;
    set_counts(env, &counts);
    set_bargain(env, counts.bargains, bargain);
    counts.bargains
}

/// Pay rent on one entry until `time`, or for as long as the network allows.
/// Costs nothing if the entry already lasts that long.
fn keep_until(env: &Env, key: &Key, time: u64) {
    let secs = time.saturating_sub(env.ledger().timestamp());
    let ledgers = u32::try_from(secs / SECS_PER_LEDGER)
        .unwrap_or(u32::MAX)
        .min(env.storage().max_ttl());
    env.storage().persistent().extend_ttl(key, ledgers, ledgers);
}
