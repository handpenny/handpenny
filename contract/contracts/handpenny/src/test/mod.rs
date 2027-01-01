extern crate std;

mod after;
mod cost;
mod money;
mod opening;
mod rent;
mod signing;
mod striking;

use soroban_sdk::{
    testutils::{Address as _, Ledger},
    token::{StellarAssetClient, TokenClient},
    Address, BytesN, Env,
};

use crate::{
    Handpenny, HandpennyClient, Seals, Side, Slips, Table, Terms, DAY_STEPS, DEPOSIT_STEPS,
    PRICE_STEPS,
};
use handpenny_seal::{seal, slip, Bound};

/// One dollar in a seven-decimal token.
pub const ONE: i128 = 10_000_000;
pub const T0: u64 = 1_800_000_000;
pub const HOUR: u64 = 3_600;
pub const DAY: u64 = 86_400;

/// The three haggled values, in the order price, deposit, days.
pub type Values = (u32, u32, u32);

/// An owner with their agent and secret limits.
#[derive(Clone)]
pub struct Party {
    pub owner: Address,
    pub agent: Address,
    pub side: Side,
    pub limits: Values,
    seed: u8,
}

impl Party {
    fn bound(&self) -> Bound {
        match self.side {
            Side::Buy => Bound::AtMost,
            Side::Sell => Bound::AtLeast,
        }
    }

    fn seeds(&self, env: &Env) -> [BytesN<32>; 3] {
        [0u8, 1, 2].map(|i| BytesN::from_array(env, &[self.seed + i; 32]))
    }

    pub fn seals(&self, env: &Env) -> Seals {
        let [p, d, t] = self.seeds(env);
        let b = self.bound();
        Seals {
            price: seal(env, b, self.limits.0, PRICE_STEPS, &p).unwrap(),
            deposit: seal(env, b, self.limits.1, DEPOSIT_STEPS, &d).unwrap(),
            days: seal(env, b, self.limits.2, DAY_STEPS, &t).unwrap(),
        }
    }

    /// The best slips this party can make. Past a limit the owner has nothing
    /// better than the seed itself, so that is what a cheat would send.
    pub fn slips(&self, env: &Env, v: Values) -> Slips {
        let [p, d, t] = self.seeds(env);
        let b = self.bound();
        let best = |limit, value, max, seed: BytesN<32>| {
            slip(env, b, limit, value, max, &seed).unwrap_or(seed)
        };
        Slips {
            price: best(self.limits.0, v.0, PRICE_STEPS, p),
            deposit: best(self.limits.1, v.1, DEPOSIT_STEPS, d),
            days: best(self.limits.2, v.2, DAY_STEPS, t),
        }
    }
}

pub struct World {
    pub env: Env,
    pub id: Address,
    pub token: Address,
    pub arbiter: Address,
    pub buyer: Party,
    pub seller: Party,
}

impl World {
    /// A buyer who will go to 1,500 steps, 40% and 30 days, facing a seller who
    /// needs at least 1,200 steps, 20% and 10 days. One step is one dollar.
    pub fn new() -> Self {
        let env = Env::default();
        env.cost_estimate().budget().reset_unlimited();
        env.mock_all_auths();
        env.ledger().set_timestamp(T0);
        // Testnet's own numbers: new entries last 7 days and none can pass 180.
        env.ledger().set_min_persistent_entry_ttl(120_960);
        env.ledger().set_max_entry_ttl(3_110_400);
        let id = env.register(Handpenny, ());
        let issuer = Address::generate(&env);
        let token = env.register_stellar_asset_contract_v2(issuer).address();
        let party = |side, limits, seed| Party {
            owner: Address::generate(&env),
            agent: Address::generate(&env),
            side,
            limits,
            seed,
        };
        let buyer = party(Side::Buy, (1_500, 40, 30), 10);
        let seller = party(Side::Sell, (1_200, 20, 10), 20);
        let arbiter = Address::generate(&env);
        let w = World {
            env,
            id,
            token,
            arbiter,
            buyer,
            seller,
        };
        w.fund(&w.buyer.owner, 10_000 * ONE);
        w
    }

    pub fn c(&self) -> HandpennyClient<'_> {
        HandpennyClient::new(&self.env, &self.id)
    }

    pub fn money(&self) -> TokenClient<'_> {
        TokenClient::new(&self.env, &self.token)
    }

    pub fn balance(&self, who: &Address) -> i128 {
        self.money().balance(who)
    }

    /// Mint to `who` and let the contract draw all of it.
    pub fn fund(&self, who: &Address, amount: i128) {
        StellarAssetClient::new(&self.env, &self.token).mint(who, &amount);
        self.allow(who, amount);
    }

    pub fn allow(&self, who: &Address, amount: i128) {
        let until = self.env.ledger().sequence() + 100_000;
        self.money().approve(who, &self.id, &amount, &until);
    }

    pub fn table(&self) -> Table {
        Table {
            brief: BytesN::from_array(&self.env, &[1; 32]),
            token: self.token.clone(),
            step: ONE,
            inspect_secs: 3 * DAY,
            arbiter: Some(self.arbiter.clone()),
        }
    }

    pub fn open_at(&self, p: &Party, table: &Table) -> u32 {
        self.c().open(
            &p.owner,
            &p.agent,
            &p.side,
            table,
            &p.seals(&self.env),
            &None,
            &(T0 + 7 * DAY),
        )
    }

    /// Open both mandates at the usual table.
    pub fn open_both(&self) -> (u32, u32) {
        let t = self.table();
        (
            self.open_at(&self.buyer, &t),
            self.open_at(&self.seller, &t),
        )
    }

    pub fn terms(&self, (buy, sell): (u32, u32), v: Values) -> Terms {
        Terms {
            buy,
            sell,
            price: v.0,
            deposit: v.1,
            days: v.2,
        }
    }

    /// Open both mandates and strike at 1,400 steps, 30% and 21 days.
    pub fn struck(&self) -> u32 {
        self.struck_at((1_400, 30, 21))
    }

    pub fn struck_at(&self, v: Values) -> u32 {
        let ids = self.open_both();
        self.c().strike(
            &self.terms(ids, v),
            &self.buyer.slips(&self.env, v),
            &self.seller.slips(&self.env, v),
        )
    }

    pub fn hash(&self, n: u8) -> BytesN<32> {
        BytesN::from_array(&self.env, &[n; 32])
    }

    pub fn wait(&self, secs: u64) {
        let now = self.env.ledger().timestamp();
        self.env.ledger().set_timestamp(now + secs);
    }
}
