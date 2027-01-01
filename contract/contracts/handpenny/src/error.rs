//! Error codes. Append new ones; never renumber. See `SPEC.md` section 12.

use soroban_sdk::contracterror;

#[contracterror]
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    NoSuchMandate = 1,
    NoSuchBargain = 2,
    BadStep = 3,
    BadInspection = 4,
    BadExpiry = 5,
    SameParty = 6,
    WrongSide = 7,
    MandateClosed = 8,
    MandateExpired = 9,
    DifferentTables = 10,
    NotInvited = 11,
    OutOfRange = 12,
    NotFunded = 13,

    // A haggled value is outside an owner's sealed limit.
    BuyerPrice = 20,
    BuyerDeposit = 21,
    BuyerDays = 22,
    SellerPrice = 23,
    SellerDeposit = 24,
    SellerDays = 25,

    // After the handshake.
    BargainClosed = 30,
    NotDelivered = 31,
    WindowOpen = 32,
    WindowOver = 33,
    NotDueYet = 34,
    AlreadyDelivered = 35,
    NotObjected = 36,
    NoArbiter = 37,
    BadSplit = 38,
}
