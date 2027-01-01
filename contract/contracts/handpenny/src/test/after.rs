//! What can happen between the handshake and the last payment.

use super::*;
use crate::{BargainState, Error};

#[test]
fn accepting_pays_the_seller_from_any_open_state() {
    for stage in 0..3 {
        let w = World::new();
        let id = w.struck();
        if stage > 0 {
            w.c().deliver(&id, &w.hash(5));
        }
        if stage > 1 {
            w.c().object(&id, &w.hash(6));
        }
        w.c().accept(&id);
        let b = w.c().bargain(&id);
        assert_eq!((b.state, b.held), (BargainState::Paid, 0));
        assert_eq!(w.balance(&w.seller.owner), 1_400 * ONE);
        assert_eq!(w.balance(&w.id), 0);
    }
}

#[test]
fn the_seller_is_paid_once_the_window_ends_and_not_a_second_before() {
    let w = World::new();
    let id = w.struck();
    assert_eq!(w.c().try_claim(&id), Err(Ok(Error::NotDelivered)));
    w.c().deliver(&id, &w.hash(5));
    w.wait(3 * DAY - 1);
    assert_eq!(w.c().try_claim(&id), Err(Ok(Error::WindowOpen)));
    w.wait(1);
    // Anyone may finish the job: no signature is needed.
    w.c().mock_auths(&[]).claim(&id);
    assert_eq!(w.balance(&w.seller.owner), 1_400 * ONE);
}

#[test]
fn the_buyer_can_object_until_the_window_ends() {
    let w = World::new();
    let id = w.struck();
    assert_eq!(
        w.c().try_object(&id, &w.hash(6)),
        Err(Ok(Error::NotDelivered))
    );
    w.c().deliver(&id, &w.hash(5));
    w.wait(3 * DAY);
    assert_eq!(
        w.c().try_object(&id, &w.hash(6)),
        Err(Ok(Error::WindowOver))
    );

    let w = World::new();
    let id = w.struck();
    w.c().deliver(&id, &w.hash(5));
    w.wait(3 * DAY - 1);
    w.c().object(&id, &w.hash(6));
    let b = w.c().bargain(&id);
    assert_eq!(b.state, BargainState::Objected);
    assert_eq!(b.evidence, Some(w.hash(5)));
    assert_eq!(b.objection, Some(w.hash(6)));
    // The clock has stopped, so waiting does not pay the seller.
    w.wait(300 * DAY);
    assert_eq!(w.c().try_claim(&id), Err(Ok(Error::NotDelivered)));
}

#[test]
fn a_missed_deadline_returns_the_balance_but_not_the_deposit() {
    let w = World::new();
    let id = w.struck();
    w.wait(21 * DAY);
    assert_eq!(w.c().try_reclaim(&id), Err(Ok(Error::NotDueYet)));
    w.wait(1);
    w.c().reclaim(&id);
    assert_eq!(w.c().bargain(&id).state, BargainState::Refunded);
    assert_eq!(w.balance(&w.buyer.owner), 9_580 * ONE);
    assert_eq!(w.balance(&w.seller.owner), 420 * ONE);
}

#[test]
fn a_late_delivery_counts_until_the_buyer_reclaims() {
    let w = World::new();
    let id = w.struck();
    w.wait(40 * DAY);
    w.c().deliver(&id, &w.hash(5));
    assert_eq!(w.c().try_reclaim(&id), Err(Ok(Error::AlreadyDelivered)));
    assert_eq!(
        w.c().try_deliver(&id, &w.hash(5)),
        Err(Ok(Error::AlreadyDelivered))
    );
}

#[test]
fn both_owners_can_split_the_balance_any_way_they_like() {
    for to_seller in [0, 1, 300 * ONE, 980 * ONE] {
        let w = World::new();
        let id = w.struck();
        w.c().settle(&id, &to_seller);
        assert_eq!(w.c().bargain(&id).state, BargainState::Split(to_seller));
        assert_eq!(w.balance(&w.seller.owner), 420 * ONE + to_seller);
        assert_eq!(w.balance(&w.buyer.owner), 9_580 * ONE - to_seller);
    }
    let w = World::new();
    let id = w.struck();
    for bad in [-1, 980 * ONE + 1] {
        assert_eq!(w.c().try_settle(&id, &bad), Err(Ok(Error::BadSplit)));
    }
}

#[test]
fn the_arbiter_decides_only_after_an_objection() {
    let w = World::new();
    let id = w.struck();
    let half = 490 * ONE;
    assert_eq!(w.c().try_arbitrate(&id, &half), Err(Ok(Error::NotObjected)));
    w.c().deliver(&id, &w.hash(5));
    assert_eq!(w.c().try_arbitrate(&id, &half), Err(Ok(Error::NotObjected)));
    w.c().object(&id, &w.hash(6));
    assert_eq!(
        w.c().try_arbitrate(&id, &(980 * ONE + 1)),
        Err(Ok(Error::BadSplit))
    );
    w.c().arbitrate(&id, &half);
    assert_eq!(w.c().bargain(&id).state, BargainState::Split(half));
}

#[test]
fn without_an_arbiter_only_agreement_ends_an_objection() {
    let w = World::new();
    let t = Table {
        arbiter: None,
        ..w.table()
    };
    let ids = (w.open_at(&w.buyer, &t), w.open_at(&w.seller, &t));
    let v = (1_400, 30, 21);
    let id = w.c().strike(
        &w.terms(ids, v),
        &w.buyer.slips(&w.env, v),
        &w.seller.slips(&w.env, v),
    );
    w.c().deliver(&id, &w.hash(5));
    w.c().object(&id, &w.hash(6));
    assert_eq!(w.c().try_arbitrate(&id, &0), Err(Ok(Error::NoArbiter)));
    w.c().settle(&id, &(100 * ONE));
    assert_eq!(w.balance(&w.id), 0);
}

#[test]
fn a_closed_bargain_never_moves_again() {
    let w = World::new();
    let id = w.struck();
    w.c().accept(&id);
    w.wait(100 * DAY);
    let closed = Err(Ok(Error::BargainClosed));
    let c = w.c();
    assert_eq!(c.try_deliver(&id, &w.hash(5)), closed);
    assert_eq!(c.try_accept(&id), closed);
    assert_eq!(c.try_object(&id, &w.hash(6)), closed);
    assert_eq!(c.try_claim(&id), closed);
    assert_eq!(c.try_reclaim(&id), closed);
    assert_eq!(c.try_settle(&id, &0), closed);
    assert_eq!(c.try_arbitrate(&id, &0), closed);
    assert_eq!(c.try_accept(&9), Err(Ok(Error::NoSuchBargain)));
}
