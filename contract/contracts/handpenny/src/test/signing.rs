//! Who has to sign, and exactly what they sign.

use soroban_sdk::{
    testutils::{AuthorizedFunction, AuthorizedInvocation, MockAuth, MockAuthInvoke},
    IntoVal, Symbol, Val, Vec,
};

use super::*;
use crate::MandateState;

const OK: Values = (1_400, 30, 21);

/// Call `strike` with only these agents' signatures over `signed`.
fn strikes(w: &World, ids: (u32, u32), signers: &[(&Address, &Terms)]) -> bool {
    let args: std::vec::Vec<Vec<Val>> = signers
        .iter()
        .map(|(_, t)| ((*t).clone(),).into_val(&w.env))
        .collect();
    let invokes: std::vec::Vec<MockAuthInvoke> = args
        .iter()
        .map(|a| MockAuthInvoke {
            contract: &w.id,
            fn_name: "strike",
            args: a.clone(),
            sub_invokes: &[],
        })
        .collect();
    let auths: std::vec::Vec<MockAuth> = signers
        .iter()
        .zip(&invokes)
        .map(|((address, _), invoke)| MockAuth { address, invoke })
        .collect();
    w.c()
        .mock_auths(&auths)
        .try_strike(
            &w.terms(ids, OK),
            &w.buyer.slips(&w.env, OK),
            &w.seller.slips(&w.env, OK),
        )
        .is_ok()
}

/// An offer is one agent's signature over the terms alone. It can be made
/// before the other side has produced a single slip.
#[test]
fn each_agent_signs_the_terms_and_nothing_else() {
    let w = World::new();
    let ids = w.open_both();
    let terms = w.terms(ids, OK);
    w.c().strike(
        &terms,
        &w.buyer.slips(&w.env, OK),
        &w.seller.slips(&w.env, OK),
    );
    let want = AuthorizedInvocation {
        function: AuthorizedFunction::Contract((
            w.id.clone(),
            Symbol::new(&w.env, "strike"),
            (terms,).into_val(&w.env),
        )),
        sub_invocations: std::vec![],
    };
    assert_eq!(
        w.env.auths(),
        std::vec![
            (w.buyer.agent.clone(), want.clone()),
            (w.seller.agent.clone(), want)
        ]
    );
}

#[test]
fn striking_needs_both_agents() {
    let w = World::new();
    let ids = w.open_both();
    let t = w.terms(ids, OK);
    assert!(!strikes(&w, ids, &[]));
    assert!(!strikes(&w, ids, &[(&w.buyer.agent, &t)]));
    assert!(!strikes(&w, ids, &[(&w.seller.agent, &t)]));
    assert_eq!(w.c().mandate(&ids.0).state, MandateState::Open);
    assert!(strikes(
        &w,
        ids,
        &[(&w.buyer.agent, &t), (&w.seller.agent, &t)]
    ));
}

#[test]
fn a_signature_on_other_terms_does_not_count() {
    let w = World::new();
    let ids = w.open_both();
    let t = w.terms(ids, OK);
    for other in [
        Terms {
            price: 1_399,
            ..t.clone()
        },
        Terms {
            deposit: 29,
            ..t.clone()
        },
        Terms {
            days: 22,
            ..t.clone()
        },
        Terms {
            sell: 7,
            ..t.clone()
        },
    ] {
        assert!(!strikes(
            &w,
            ids,
            &[(&w.buyer.agent, &t), (&w.seller.agent, &other)]
        ));
    }
}

#[test]
fn an_owner_cannot_sign_in_place_of_their_agent() {
    let w = World::new();
    let ids = w.open_both();
    let t = w.terms(ids, OK);
    assert!(!strikes(
        &w,
        ids,
        &[(&w.buyer.owner, &t), (&w.seller.agent, &t)]
    ));
}

/// Every call that moves money or changes a mandate names who must sign it.
#[test]
fn nobody_else_can_act_for_an_owner() {
    let w = World::new();
    let id = w.struck();
    let (open, _) = w.open_both();
    let c = w.c();
    let none = c.mock_auths(&[]);
    assert!(none.try_revoke(&open).is_err());
    assert!(none.try_deliver(&id, &w.hash(5)).is_err());
    assert!(none.try_accept(&id).is_err());
    assert!(none.try_settle(&id, &0).is_err());
    w.wait(22 * DAY);
    assert!(none.try_reclaim(&id).is_err());

    w.env.mock_all_auths();
    c.deliver(&id, &w.hash(5));
    assert!(c.mock_auths(&[]).try_object(&id, &w.hash(6)).is_err());
    w.env.mock_all_auths();
    c.object(&id, &w.hash(6));
    assert!(c.mock_auths(&[]).try_arbitrate(&id, &0).is_err());
    assert_eq!(w.balance(&w.id), 980 * ONE);
}

#[test]
fn settling_needs_both_owners() {
    let w = World::new();
    let id = w.struck();
    let half = 490 * ONE;
    let invoke = MockAuthInvoke {
        contract: &w.id,
        fn_name: "settle",
        args: (id, half).into_val(&w.env),
        sub_invokes: &[],
    };
    let by = |address| MockAuth {
        address,
        invoke: &invoke,
    };
    let (b, s) = (&w.buyer.owner, &w.seller.owner);
    assert!(w.c().mock_auths(&[by(b)]).try_settle(&id, &half).is_err());
    assert!(w.c().mock_auths(&[by(s)]).try_settle(&id, &half).is_err());
    assert!(w
        .c()
        .mock_auths(&[by(b), by(s)])
        .try_settle(&id, &half)
        .is_ok());
}
