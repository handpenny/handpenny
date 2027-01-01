//! Who pays for storage, and for how long. See `SPEC.md` section 11.

use super::*;
use crate::store::Key;
use soroban_sdk::testutils::storage::{Instance as _, Persistent as _};

const LEDGERS_PER_DAY: u32 = 17_280;

impl World {
    fn days_left(&self, key: Key) -> u32 {
        self.env.as_contract(&self.id, || {
            self.env.storage().persistent().get_ttl(&key) / LEDGERS_PER_DAY
        })
    }

    fn contract_ttl(&self) -> u32 {
        self.env
            .as_contract(&self.id, || self.env.storage().instance().get_ttl())
    }

    /// Let the same number of days pass on the clock and in ledgers.
    fn wait_days(&self, days: u32) {
        self.wait(days as u64 * DAY);
        let ledger = self.env.ledger().sequence();
        self.env
            .ledger()
            .set_sequence_number(ledger + days * LEDGERS_PER_DAY);
    }
}

#[test]
fn no_user_ever_pays_for_the_contract_itself() {
    let w = World::new();
    w.wait_days(6);
    // One day from being archived, which is when a careless contract would
    // charge the next caller for everything.
    let before = w.contract_ttl();
    assert_eq!(before, 120_960 - 1 - 6 * LEDGERS_PER_DAY);
    w.allow(&w.buyer.owner, 10_000 * ONE);
    let t = w.table();
    let expires = w.env.ledger().timestamp() + DAY;
    let ids = [&w.buyer, &w.seller].map(|p| {
        w.c().open(
            &p.owner,
            &p.agent,
            &p.side,
            &t,
            &p.seals(&w.env),
            &None,
            &expires,
        )
    });
    let v = (1_400, 30, 21);
    let id = w.c().strike(
        &w.terms((ids[0], ids[1]), v),
        &w.buyer.slips(&w.env, v),
        &w.seller.slips(&w.env, v),
    );
    w.c().deliver(&id, &w.hash(5));
    w.c().accept(&id);
    assert_eq!(w.contract_ttl(), before);
}

#[test]
fn a_mandate_lasts_as_long_as_it_can_be_used() {
    let w = World::new();
    let open = |days: u64| {
        w.c().open(
            &w.buyer.owner,
            &w.buyer.agent,
            &Side::Buy,
            &w.table(),
            &w.buyer.seals(&w.env),
            &None,
            &(T0 + days * DAY),
        )
    };
    // The network gives every new entry its first week.
    assert_eq!(w.days_left(Key::Mandate(open(1))), 6);
    assert_eq!(w.days_left(Key::Mandate(open(45))), 45);
    assert_eq!(w.days_left(Key::Mandate(open(90))), 90);
}

#[test]
fn a_bargain_lasts_past_its_last_deadline() {
    let w = World::new();
    // 21 days to deliver, 3 to inspect, 30 to spare.
    let id = w.struck();
    assert_eq!(w.days_left(Key::Bargain(id)), 21 + 3 + 30);

    // Delivering late starts a new inspection window, so it pays for more.
    w.wait_days(40);
    assert_eq!(w.days_left(Key::Bargain(id)), 14);
    w.c().deliver(&id, &w.hash(5));
    assert_eq!(w.days_left(Key::Bargain(id)), 3 + 30);

    // Closing it pays nothing more.
    w.wait_days(1);
    w.c().accept(&id);
    assert_eq!(w.days_left(Key::Bargain(id)), 32);
}

#[test]
fn a_very_long_bargain_pays_for_as_much_as_the_network_allows() {
    let mut w = World::new();
    w.buyer.limits.2 = 365;
    let id = w.struck_at((1_400, 30, 365));
    assert_eq!(w.days_left(Key::Bargain(id)), 180);
}
