# Handpenny contract specification

Version 0.1. This file is the source of truth. Change it first, in its own commit, then change the code.

Status: testnet only, not audited.

## 1. What the contract does

Two people each send an AI agent to haggle over a purchase. Each person has a limit the agent must not cross: the most the buyer will pay, the least the seller will take. The contract makes three guarantees.

1. **The limit holds.** No signature, bug or hacked agent can strike a bargain outside an owner's limit.
2. **The limit stays secret.** Nobody can read it on-chain, before or after the bargain. The agent does not know it either.
3. **An offer is firm.** A signed offer can be accepted by the other side without asking again, until it expires.

When a bargain is struck the deposit goes straight to the seller. In Sweden that payment is still called *handpenning*, a hand penny. The balance is held by the contract until the goods arrive.

There is no admin, no upgrade function and no fee. Nobody, including the authors, can move held money outside the rules below.

## 2. Words used here

| Word | Meaning |
|---|---|
| Owner | The person who buys or sells. Holds the money and the secret limits. |
| Agent | The address allowed to sign offers for an owner. |
| Table | The public facts both sides must agree on before haggling: goods, token, price step, inspection time, arbiter. |
| Mandate | An owner's on-chain permission for one agent to strike one bargain at one table. |
| Seal | A 32-byte commitment to a secret limit. |
| Slip | A 32-byte value that proves a number is inside the sealed limit. |
| Terms | What is haggled over: price, deposit and delivery days. |
| Bargain | A struck deal, with the balance held until it closes. |

## 3. Sealed limits

A limit is sealed with a hash chain. `H` is SHA-256 over 32 bytes and `H^n` means applying it `n` times.

Every haggled value is a whole number from 0 to `MAX`.

| Value | Unit | `MAX` |
|---|---|---|
| `price` | price steps, each worth `table.step` token units, for the whole order | 10000 |
| `deposit` | percent of the price paid at the handshake | 100 |
| `days` | days from the handshake to the delivery deadline | 365 |

The buyer is held to *at most* and the seller to *at least*, for all three values. To treat both the same way, measure how many steps a value `v` is from the end that costs the owner nothing:

```
steps(v) = v          for the buyer
steps(v) = MAX - v    for the seller
```

**Sealing.** The owner picks a random 32-byte `seed` and a secret `limit`, and publishes

```
seal = H^steps(limit)(seed)
```

**Proving.** To show `v` is inside the limit, reveal

```
slip(v) = H^(steps(limit) - steps(v))(seed)
```

**Checking.** The contract accepts `v` when

```
H^steps(v)(slip) == seal
```

Why this works:

- A value past the limit would need a slip *before* the seed in the chain. Finding one means inverting SHA-256.
- A slip looks random. It shows the limit is at least this far, and nothing about how much further it goes.
- Anyone holding `slip(v)` can hash forward to get the slip for any value that is easier on the owner. They cannot go the other way.

**Authority.** The last point gives owners a dial. An owner first hands the agent the slip for a modest value, and the agent can prove anything up to it. To allow more, the owner sends one more 32-byte slip. That needs no transaction and no signature, because the slip checks against the seal by itself. An agent only ever knows its current authority, so it cannot reveal the real limit.

Each of the three values uses its own seed.

**Cost.** Checking both prices always takes `price + (10000 - price) = 10000` hashes, whatever the price is. Deposit adds 100 and days adds 365. A whole `strike` measures 80,958,005 instructions in the compiled contract, a fifth of the 400 million one transaction may use.

## 4. Types

```rust
enum Side { Buy, Sell }

struct Table {
    brief: BytesN<32>,          // SHA-256 of the written description of the goods
    token: Address,             // SEP-41 token, for example USDC
    step: i128,                 // token units per price step
    inspect_secs: u64,          // how long the buyer has to object after delivery
    arbiter: Option<Address>,   // decides the split if the buyer objects
}

struct Seals { price: BytesN<32>, deposit: BytesN<32>, days: BytesN<32> }
struct Slips { price: BytesN<32>, deposit: BytesN<32>, days: BytesN<32> }

struct Mandate {
    owner: Address,
    agent: Address,
    side: Side,
    table: Table,
    seals: Seals,
    only_with: Option<Address>, // if set, only this owner may be on the other side
    expires_at: u64,            // unix seconds
    state: MandateState,
}
enum MandateState { Open, Struck(u32), Revoked }

struct Terms { buy: u32, sell: u32, price: u32, deposit: u32, days: u32 }

struct Bargain {
    terms: Terms,
    buyer: Address,
    seller: Address,
    token: Address,
    arbiter: Option<Address>,
    price: i128,                // token units
    deposit: i128,              // already paid to the seller
    held: i128,                 // held by the contract until the bargain closes
    struck_at: u64,
    due_at: u64,
    inspect_secs: u64,
    evidence: Option<BytesN<32>>,
    objection: Option<BytesN<32>>,
    state: BargainState,
}
enum BargainState { Struck, Delivered(u64), Objected, Paid, Refunded, Split(i128) }

struct Counts { mandates: u32, bargains: u32 }
```

Ids start at 1 and go up by one. Any client can list everything by reading ids `1..=counts`.

## 5. Functions

### Before the handshake

#### `open(owner, agent, side, table, seals, only_with, expires_at) -> u32`

Records a mandate and returns its id.

- **Auth:** `owner`.
- **Checks:** `table.step > 0` and `step * 10000` fits in `i128` (`BadStep`); `inspect_secs` is 60 seconds to 30 days (`BadInspection`); `expires_at` is in the future and at most 90 days away (`BadExpiry`); the owner is neither the arbiter nor `only_with` (`SameParty`).
- **Event:** `Opened`.

A buyer must also give the contract a token allowance through the token's own `approve`. The money stays in the buyer's wallet until a bargain is struck. Setting that allowance to zero stops every mandate at once, even if this contract had a bug.

#### `revoke(id)`

Closes an open mandate. Offers already signed under it stop working.

- **Auth:** the mandate's owner.
- **Checks:** the mandate is open (`MandateClosed`).
- **Event:** `Revoked`.

### The handshake

#### `strike(terms, buy_slips, sell_slips) -> u32`

Strikes the bargain and returns its id.

- **Auth:** both agents, each with `require_auth_for_args((terms,))`. An agent signs the terms and nothing else, so one side can sign an offer before the other side's slips exist. That signed authorization entry *is* the offer. Stellar gives it an expiry ledger and a one-time nonce.
- **Checks, in order:**
  1. Both mandates exist and are on the right sides (`NoSuchMandate`, `WrongSide`).
  2. Both are open and not expired (`MandateClosed`, `MandateExpired`).
  3. Both name the same table, field for field (`DifferentTables`).
  4. The owners differ and the agents differ (`SameParty`).
  5. `only_with` is respected on both sides (`NotInvited`).
  6. `1 <= price <= 10000`, `deposit <= 100`, `days <= 365` (`OutOfRange`).
  7. Both agents signed these exact terms.
  8. All six slips check against their seals (`BuyerPrice`, `BuyerDeposit`, `BuyerDays`, `SellerPrice`, `SellerDeposit`, `SellerDays`).
  9. The buyer has the balance and the allowance (`NotFunded`).
- **Money:** `total = price * step`; `deposit = total * percent / 100`, rounded down. The deposit moves from buyer to seller. The rest moves from buyer to the contract.
- **Event:** `Struck`.

A mandate strikes once. If the deposit is 100%, nothing is held and the bargain is `Paid` at once.

### After the handshake

| Function | Who may call | When | Effect |
|---|---|---|---|
| `deliver(id, evidence)` | seller | `Struck` | Records the hash of a delivery document and starts the inspection window |
| `accept(id)` | buyer | `Struck`, `Delivered` or `Objected` | Pays the held balance to the seller. `Paid` |
| `object(id, reason)` | buyer | `Delivered`, window still open | Stops the clock. `Objected` |
| `claim(id)` | anyone | `Delivered`, window over | Pays the held balance to the seller. `Paid` |
| `reclaim(id)` | buyer | `Struck`, past `due_at` | Returns the held balance to the buyer. `Refunded` |
| `settle(id, to_seller)` | buyer and seller together | any open state | Splits the held balance as agreed. `Split` |
| `arbitrate(id, to_seller)` | arbiter | `Objected` | Splits the held balance as the arbiter decides. `Split` |

`claim` needs no signature because the money can only go to the seller.

### Reading

`mandate(id) -> Mandate`, `bargain(id) -> Bargain`, `counts() -> Counts`.

## 6. Life of a bargain

```
                     accept
        +-----------------------------------> Paid
        |                                      ^
strike  |   deliver            window over     |
-----> Struck ------> Delivered ---------------+  claim
        |                 |                    |
        | past due        | object             | accept
        | reclaim         v                    |
        v              Objected ---------------+
     Refunded             |
                          | settle or arbitrate
                          v
                        Split
```

`settle` also works from `Struck` and `Delivered`.

## 7. Rules that must always hold

1. Every struck bargain is inside both owners' sealed limits.
2. For each token, the contract's balance equals the sum of `held` over all bargains. `held` drops to zero when a bargain closes.
3. For each bargain, what the buyer paid equals what the seller got, plus what the buyer got back, plus what is still held.
4. A closed bargain never moves money again.
5. A mandate strikes at most one bargain.

## 8. What can be seen

| Public | Secret |
|---|---|
| Who the owners and agents are | Each owner's limits |
| The table: goods hash, token, step, inspection time, arbiter | How far an owner would have gone |
| The struck price, deposit and days | Offers that were not accepted |
| The buyer's allowance and balance | The written brief, unless an owner shares it |

An allowance just above the limit would hint at it. Approve a round number well above what you expect to spend.

## 9. If an agent is hacked

An attacker who takes everything the buyer's agent has gets its key and its current slips. The most they can do is strike one bargain with an accomplice at the current authority. The accomplice pockets the deposit, and the buyer gets the balance back by objecting or by waiting for the deadline. The loss is at most:

```
price authority * deposit authority
```

With authority for 1,500 USDC and a 30% deposit, that is 450 USDC. Setting `only_with` to a known supplier removes the accomplice.

An owner can raise authority quietly but cannot lower it, because a slip cannot be taken back. To lower it, `revoke` and open a new mandate.

## 10. Known limits

- The contract cannot see goods. If a seller calls `deliver` falsely, the buyer must object before the window ends.
- With no arbiter, an objection can only end by `accept` or `settle`. If the two never agree, the balance stays held.
- If a seller takes the deposit and never delivers, the buyer gets back the balance but not the deposit. The deposit percent is how much the buyer is willing to risk on this seller, which is why it is haggled over and sealed.
- Rent can be paid at most 180 days ahead. An entry that runs out of rent is archived, not lost, and is restored by the next transaction that uses it. See section 11.
- Prices have 10,000 steps. Pick a step that fits the order.
- Ids are handed out in order, so two people who call `open` in the same ledger compete for the next one. A Soroban transaction may only touch storage it declared, so the one that gets a later id than it expected fails. Clients should declare the next few storage keys as well, which costs almost nothing. The TypeScript SDK declares eight.
- Every `strike` updates the same counter, so strikes run one after another. At 81 million instructions each, about six fit in a ledger, or roughly 100,000 a day.

## 11. Storage rent

Stellar charges rent for stored entries. Two rules keep it fair.

1. **Users pay only for their own entries, and only for as long as they are needed.** `open` pays for a mandate until it expires. `strike`, `deliver` and `object` pay for a bargain until 30 days after the last possible deadline.
2. **No user ever pays for the contract itself.** Extending the contract's own life costs about 60 XLM for 120 days on testnet, nearly all of it for the code. The contract never does this inside a user's call, because whoever called at the wrong moment would get the bill. Anyone can pay it with a plain Stellar operation, and `scripts/keep-alive.sh` does.

## 12. Errors

| Code | Name | Code | Name |
|---|---|---|---|
| 1 | `NoSuchMandate` | 20 | `BuyerPrice` |
| 2 | `NoSuchBargain` | 21 | `BuyerDeposit` |
| 3 | `BadStep` | 22 | `BuyerDays` |
| 4 | `BadInspection` | 23 | `SellerPrice` |
| 5 | `BadExpiry` | 24 | `SellerDeposit` |
| 6 | `SameParty` | 25 | `SellerDays` |
| 7 | `WrongSide` | 30 | `BargainClosed` |
| 8 | `MandateClosed` | 31 | `NotDelivered` |
| 9 | `MandateExpired` | 32 | `WindowOpen` |
| 10 | `DifferentTables` | 33 | `WindowOver` |
| 11 | `NotInvited` | 34 | `NotDueYet` |
| 12 | `OutOfRange` | 35 | `AlreadyDelivered` |
| 13 | `NotFunded` | 36 | `NotObjected` |
| | | 37 | `NoArbiter` |
| | | 38 | `BadSplit` |

Codes are never renumbered. New errors are added at the end of their group.

## 13. Why a hash chain and not a zk-SNARK

Groth16 would prove the same statement, and Stellar can verify it since Protocol 25. It would also need a trusted setup, a circuit compiler and a proving library in every agent. The statement here is only "this number is below that one", so a hash chain is enough. The whole check is about fifteen lines, any language with SHA-256 can produce a slip, and it does not rely on elliptic curves. The price is the 10,000-step range.
