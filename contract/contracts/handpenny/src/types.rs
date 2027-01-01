//! Everything the contract stores or takes as an argument. See `SPEC.md` section 4.

use soroban_sdk::{contracttype, Address, BytesN};

/// Which side of the table an owner sits on.
#[contracttype]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Side {
    Buy,
    Sell,
}

/// The public facts both sides must agree on before they haggle.
#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Table {
    /// SHA-256 of the written description of the goods.
    pub brief: BytesN<32>,
    /// The SEP-41 token the bargain is paid in.
    pub token: Address,
    /// Token units per price step.
    pub step: i128,
    /// Seconds the buyer has to object after delivery.
    pub inspect_secs: u64,
    /// Who splits the held balance if the buyer objects.
    pub arbiter: Option<Address>,
}

/// An owner's three sealed limits.
#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Seals {
    pub price: BytesN<32>,
    pub deposit: BytesN<32>,
    pub days: BytesN<32>,
}

/// Proof that three haggled values are inside an owner's sealed limits.
#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Slips {
    pub price: BytesN<32>,
    pub deposit: BytesN<32>,
    pub days: BytesN<32>,
}

/// One owner's permission for one agent to strike one bargain.
#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Mandate {
    pub owner: Address,
    pub agent: Address,
    pub side: Side,
    pub table: Table,
    pub seals: Seals,
    /// If set, only this owner may be on the other side.
    pub only_with: Option<Address>,
    /// Unix seconds. The agent cannot strike at or after this time.
    pub expires_at: u64,
    pub state: MandateState,
}

#[contracttype]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum MandateState {
    Open,
    /// Struck the bargain with this id.
    Struck(u32),
    Revoked,
}

/// What the agents haggle over, and exactly what each of them signs.
#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Terms {
    /// The buyer's mandate id.
    pub buy: u32,
    /// The seller's mandate id.
    pub sell: u32,
    /// Price of the whole order, in price steps.
    pub price: u32,
    /// Percent of the price paid at the handshake.
    pub deposit: u32,
    /// Days from the handshake to the delivery deadline.
    pub days: u32,
}

/// A struck bargain.
#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Bargain {
    pub terms: Terms,
    pub buyer: Address,
    pub seller: Address,
    pub token: Address,
    pub arbiter: Option<Address>,
    /// Price of the whole order, in token units.
    pub price: i128,
    /// Already paid to the seller.
    pub deposit: i128,
    /// Held by the contract until the bargain closes.
    pub held: i128,
    pub struck_at: u64,
    pub due_at: u64,
    pub inspect_secs: u64,
    /// Hash of the seller's delivery document.
    pub evidence: Option<BytesN<32>>,
    /// Hash of the buyer's reason for objecting.
    pub objection: Option<BytesN<32>>,
    pub state: BargainState,
}

#[contracttype]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum BargainState {
    Struck,
    /// Delivered at this time, in unix seconds.
    Delivered(u64),
    Objected,
    Paid,
    Refunded,
    /// The held balance was split. This much went to the seller.
    Split(i128),
}

/// How many mandates and bargains exist. Ids run from 1 to these numbers.
#[contracttype]
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Counts {
    pub mandates: u32,
    pub bargains: u32,
}
