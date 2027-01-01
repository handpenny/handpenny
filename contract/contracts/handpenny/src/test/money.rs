//! Random bargains pushed through random steps. Money is never made or lost.

use proptest::prelude::*;

use super::*;
use crate::BargainState;

const START: i128 = 10_000 * ONE;

#[derive(Clone, Debug)]
enum Step {
    Deliver,
    Accept,
    Object,
    Claim,
    Reclaim,
    Settle(u32),
    Arbitrate(u32),
    Wait(u64),
}

fn step() -> impl Strategy<Value = Step> {
    prop_oneof![
        Just(Step::Deliver),
        Just(Step::Accept),
        Just(Step::Object),
        Just(Step::Claim),
        Just(Step::Reclaim),
        (0u32..=110).prop_map(Step::Settle),
        (0u32..=110).prop_map(Step::Arbitrate),
        (1u64..=12 * 24).prop_map(|h| Step::Wait(h * HOUR)),
    ]
}

/// Rules 2 and 3 of the specification.
fn check(w: &World, bargains: &[u32]) {
    let mut held = 0;
    let (mut from_buyer, mut to_seller) = (0, 0);
    for id in bargains {
        let b = w.c().bargain(id);
        let left = b.price - b.deposit;
        held += b.held;
        from_buyer += b.price;
        to_seller += b.deposit;
        match b.state {
            BargainState::Paid => to_seller += left,
            BargainState::Refunded => from_buyer -= left,
            BargainState::Split(s) => {
                to_seller += s;
                from_buyer -= left - s;
            }
            _ => assert_eq!(b.held, left),
        }
    }
    assert_eq!(w.balance(&w.id), held, "the contract holds what it says");
    assert_eq!(w.balance(&w.buyer.owner), START - from_buyer);
    assert_eq!(w.balance(&w.seller.owner), to_seller);
    assert_eq!(from_buyer, to_seller + held, "nothing made, nothing lost");
}

proptest! {
    #![proptest_config(ProptestConfig { cases: 48, failure_persistence: None, ..ProptestConfig::default() })]

    #[test]
    fn money_is_conserved(
        deals in prop::collection::vec((1_200u32..=1_500, 20u32..=40, 10u32..=30), 1..3),
        steps in prop::collection::vec((0usize..3, step()), 1..14),
    ) {
        let w = World::new();
        let ids: std::vec::Vec<u32> = deals.iter().map(|v| w.struck_at(*v)).collect();
        check(&w, &ids);
        for (which, step) in steps {
            let id = &ids[which % ids.len()];
            let share = |pct: u32| w.c().bargain(id).held * pct as i128 / 100;
            let c = w.c();
            // Most of these are refused. A refusal must change nothing.
            let _ = match step {
                Step::Deliver => c.try_deliver(id, &w.hash(5)).is_ok(),
                Step::Accept => c.try_accept(id).is_ok(),
                Step::Object => c.try_object(id, &w.hash(6)).is_ok(),
                Step::Claim => c.try_claim(id).is_ok(),
                Step::Reclaim => c.try_reclaim(id).is_ok(),
                Step::Settle(p) => c.try_settle(id, &share(p)).is_ok(),
                Step::Arbitrate(p) => c.try_arbitrate(id, &share(p)).is_ok(),
                Step::Wait(s) => { w.wait(s); true }
            };
            check(&w, &ids);
        }
    }

    /// A strike succeeds exactly when every value is inside both limits.
    #[test]
    fn strikes_exactly_inside_the_zone_of_agreement(
        price in 1_150u32..=1_550, deposit in 15u32..=45, days in 5u32..=35,
    ) {
        let w = World::new();
        let ids = w.open_both();
        let v = (price, deposit, days);
        let inside = (1_200..=1_500).contains(&price)
            && (20..=40).contains(&deposit)
            && (10..=30).contains(&days);
        let got = w.c().try_strike(
            &w.terms(ids, v),
            &w.buyer.slips(&w.env, v),
            &w.seller.slips(&w.env, v),
        );
        prop_assert_eq!(got.is_ok(), inside);
    }
}
