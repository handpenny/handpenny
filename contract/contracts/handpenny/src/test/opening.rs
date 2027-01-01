use super::*;
use crate::{Counts, Error, MandateState};

#[test]
fn opening_records_the_mandate_and_counts_up_from_one() {
    let w = World::new();
    assert_eq!(w.c().counts(), Counts::default());
    let (buy, sell) = w.open_both();
    assert_eq!((buy, sell), (1, 2));
    let m = w.c().mandate(&buy);
    assert_eq!(m.owner, w.buyer.owner);
    assert_eq!(m.agent, w.buyer.agent);
    assert_eq!(m.table, w.table());
    assert_eq!(m.state, MandateState::Open);
    assert_eq!(w.c().counts().mandates, 2);
}

#[test]
fn opening_needs_a_usable_step() {
    let w = World::new();
    for step in [0, -1, i128::MAX, i128::MAX / 9_999] {
        let t = Table { step, ..w.table() };
        assert_eq!(try_open(&w, &t, None, T0 + DAY), Err(Error::BadStep));
    }
    let t = Table {
        step: i128::MAX / 10_000,
        ..w.table()
    };
    assert_eq!(try_open(&w, &t, None, T0 + DAY), Ok(1));
}

#[test]
fn opening_bounds_the_inspection_window() {
    let w = World::new();
    for (inspect_secs, want) in [
        (59, Err(Error::BadInspection)),
        (60, Ok(1)),
        (30 * DAY, Ok(2)),
        (30 * DAY + 1, Err(Error::BadInspection)),
    ] {
        let t = Table {
            inspect_secs,
            ..w.table()
        };
        assert_eq!(try_open(&w, &t, None, T0 + DAY), want);
    }
}

#[test]
fn opening_bounds_the_expiry() {
    let w = World::new();
    for (at, want) in [
        (T0, Err(Error::BadExpiry)),
        (T0 + 1, Ok(1)),
        (T0 + 90 * DAY, Ok(2)),
        (T0 + 90 * DAY + 1, Err(Error::BadExpiry)),
    ] {
        assert_eq!(try_open(&w, &w.table(), None, at), want);
    }
}

#[test]
fn an_owner_cannot_be_their_own_arbiter_or_counterparty() {
    let w = World::new();
    let me = w.buyer.owner.clone();
    let t = Table {
        arbiter: Some(me.clone()),
        ..w.table()
    };
    assert_eq!(try_open(&w, &t, None, T0 + DAY), Err(Error::SameParty));
    assert_eq!(
        try_open(&w, &w.table(), Some(me), T0 + DAY),
        Err(Error::SameParty)
    );
}

#[test]
fn revoking_closes_a_mandate_once() {
    let w = World::new();
    let (buy, _) = w.open_both();
    w.c().revoke(&buy);
    assert_eq!(w.c().mandate(&buy).state, MandateState::Revoked);
    assert_eq!(w.c().try_revoke(&buy), Err(Ok(Error::MandateClosed)));
    assert_eq!(w.c().try_revoke(&99), Err(Ok(Error::NoSuchMandate)));
}

fn try_open(w: &World, t: &Table, only: Option<Address>, expires: u64) -> Result<u32, Error> {
    let p = &w.buyer;
    match w.c().try_open(
        &p.owner,
        &p.agent,
        &p.side,
        t,
        &p.seals(&w.env),
        &only,
        &expires,
    ) {
        Ok(id) => Ok(id.unwrap()),
        Err(e) => Err(e.unwrap()),
    }
}
