//! Events. Each one carries the id of the mandate or bargain it is about.

use soroban_sdk::{contractevent, Address, BytesN};

use crate::types::{Side, Terms};

#[contractevent]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Opened {
    #[topic]
    pub id: u32,
    #[topic]
    pub owner: Address,
    pub side: Side,
    pub brief: BytesN<32>,
    pub expires_at: u64,
}

#[contractevent]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Revoked {
    #[topic]
    pub id: u32,
}

#[contractevent]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Struck {
    #[topic]
    pub id: u32,
    #[topic]
    pub buyer: Address,
    #[topic]
    pub seller: Address,
    pub terms: Terms,
    pub price: i128,
    pub deposit: i128,
    pub held: i128,
    pub due_at: u64,
}

#[contractevent]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Delivered {
    #[topic]
    pub id: u32,
    pub evidence: BytesN<32>,
    pub object_before: u64,
}

#[contractevent]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Objected {
    #[topic]
    pub id: u32,
    pub reason: BytesN<32>,
}

/// A bargain closed and the held balance left the contract.
#[contractevent]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Closed {
    #[topic]
    pub id: u32,
    pub to_seller: i128,
    pub to_buyer: i128,
}
