#![no_std]
//! Sealed limits.
//!
//! An owner commits to a secret limit by publishing one 32-byte seal. Later,
//! anyone holding the right 32-byte slip can prove that a number is inside the
//! limit. The proof says nothing about where the limit is.
//!
//! The commitment is a SHA-256 hash chain. `SPEC.md` section 3 has the
//! argument for why it works.

use soroban_sdk::{BytesN, Env};

#[cfg(test)]
mod test;

/// Which way an owner is held.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Bound {
    /// Values up to the limit are allowed. Used for buyers.
    AtMost,
    /// Values down to the limit are allowed. Used for sellers.
    AtLeast,
}

impl Bound {
    /// How many steps `value` is from the end that costs the owner nothing.
    ///
    /// Returns `None` when `value` is past `max`.
    pub fn steps(self, value: u32, max: u32) -> Option<u32> {
        match self {
            Bound::AtMost if value <= max => Some(value),
            Bound::AtLeast => max.checked_sub(value),
            Bound::AtMost => None,
        }
    }
}

/// Hash `from` forward `steps` times.
pub fn walk(env: &Env, from: &BytesN<32>, steps: u32) -> BytesN<32> {
    let mut link = from.clone();
    for _ in 0..steps {
        link = env.crypto().sha256(&link.into()).into();
    }
    link
}

/// Check that `slip` proves `value` is inside the limit behind `seal`.
///
/// Costs one SHA-256 per step, so callers must bound `max`.
pub fn holds(
    env: &Env,
    bound: Bound,
    value: u32,
    max: u32,
    slip: &BytesN<32>,
    seal: &BytesN<32>,
) -> bool {
    match bound.steps(value, max) {
        Some(steps) => walk(env, slip, steps) == *seal,
        None => false,
    }
}

/// Seal `limit` with a random `seed`. Returns `None` when `limit` is past `max`.
///
/// Owners do this off-chain. It lives here so tests and other Rust tools build
/// seals the same way the contract checks them.
pub fn seal(
    env: &Env,
    bound: Bound,
    limit: u32,
    max: u32,
    seed: &BytesN<32>,
) -> Option<BytesN<32>> {
    Some(walk(env, seed, bound.steps(limit, max)?))
}

/// The slip that proves `value`, or `None` when `value` is outside the limit.
pub fn slip(
    env: &Env,
    bound: Bound,
    limit: u32,
    value: u32,
    max: u32,
    seed: &BytesN<32>,
) -> Option<BytesN<32>> {
    let room = bound
        .steps(limit, max)?
        .checked_sub(bound.steps(value, max)?)?;
    Some(walk(env, seed, room))
}
