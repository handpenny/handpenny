//! Measures the compiled contract against Stellar's per-transaction limits.
//!
//! Needs the Wasm: run `stellar contract build` first, then
//! `cargo test -- --ignored --nocapture`.

use super::*;

const WASM: &str = concat!(
    env!("CARGO_MANIFEST_DIR"),
    "/../../target/wasm32v1-none/release/handpenny.wasm"
);
/// Mainnet and testnet, read with `stellar network settings` on 2027-01-01.
const TX_INSTRUCTIONS: i64 = 400_000_000;
const TX_MEMORY: i64 = 41_943_040;

#[test]
#[ignore = "needs the compiled contract"]
fn the_dearest_strike_fits_well_inside_one_transaction() {
    let wasm = std::fs::read(WASM).expect("run `stellar contract build` first");
    for price in [1_200, 1_350, 1_500] {
        let mut w = World::new();
        w.id = w.env.register(wasm.as_slice(), ());
        w.allow(&w.buyer.owner, 10_000 * ONE);
        let v = (price, 30, 21);
        let ids = w.open_both();
        let (terms, b, s) = (
            w.terms(ids, v),
            w.buyer.slips(&w.env, v),
            w.seller.slips(&w.env, v),
        );
        w.c().strike(&terms, &b, &s);
        let used = w.env.cost_estimate().resources();
        std::println!(
            "price {price}: {} instructions, {} bytes of memory",
            used.instructions,
            used.mem_bytes
        );
        assert!(used.instructions < TX_INSTRUCTIONS / 2);
        assert!(used.mem_bytes < TX_MEMORY / 2);
    }
}
