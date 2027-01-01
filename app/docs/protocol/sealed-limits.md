# Sealed limits

The contract has to answer one question: *is this price inside that limit?* And it has to do so without anybody learning the limit. Handpenny does it with a chain of hashes.

![A buyer's sealed limit as a chain of hashes](../assets/walk.svg)

In the picture one dot is 10 XLM. In the contract one step is the table's price step, for example 0.1 XLM.

## The buyer

`H` is SHA-256 over 32 bytes. `H` applied `n` times is written `Hⁿ`.

**Seal.** The owner picks a random 32-byte seed, and hashes it once for every step of the limit. The result goes on the chain.

```
seal = H^limit (seed)
```

**Slip.** To prove that `v` is inside the limit, show the value that is `v` hashes away from the seal.

```
slip(v) = H^(limit − v) (seed)
```

**Check.** The contract hashes the slip `v` times and compares.

```
H^v (slip) == seal
```

With Ada's limit of 150 XLM and an offer of 130, in steps of 0.1:

| | | Hashes |
|---|---|---|
| Seal | `H¹⁵⁰⁰(seed)` | 1,500, once, on Ada's own machine |
| Slip for 130 XLM | `H²⁰⁰(seed)` | 200, on Ada's own machine |
| Check | `H¹³⁰⁰(slip) == seal` | 1,300, in the contract |

## Why it works

**Nobody can go past the limit.** A slip for 150.1 XLM would be a value that hashes *into* the seed. Finding one means running SHA-256 backwards. Ada's agent cannot do it, a thief cannot, and neither can Ada.

**Nobody can read the limit.** The slip for 130 looks as random as any other 32 bytes. It could be the seed itself, or a thousand steps after it. Everything that could tell the difference is on the side you cannot walk to.

**A slip also covers everything cheaper.** Hash it once more and you have the slip for 129.9. So one slip lets an agent prove any price up to 130, and none above.

## The seller

A seller has a limit from below: *at least* 120 XLM. So the walk starts from the other end of the scale. Count the steps down from 10,000, which is the highest price there is.

| | Steps of a value `v` |
|---|---|
| Buyer | `v` |
| Seller | `10,000 − v` |

Everything else is the same. Ben's limit of 120 XLM is 8,800 steps. The offer at 130 XLM is 8,700 steps, so his slip is 100 hashes from his seed and the contract hashes it 8,700 times.

The two checks of a price always take 10,000 hashes together, whatever the price is: 1,300 for the buyer and 8,700 for the seller.

## Three limits

Price, percent up front and days are sealed on their own, each with its own seed.

| | One step is | Highest value |
|---|---|---|
| Price | the table's price step | 10,000 |
| Percent up front | 1% | 100 |
| Days to deliver | 1 day | 365 |

Checking all six slips of a bargain takes 10,465 hashes. A whole `strike` uses 81 million instructions, a fifth of what Stellar allows in one transaction.

## Raising an agent's authority

Because a slip covers everything cheaper, an owner can hand out their limit bit by bit.

1. Ada gives her agent the slip for 125 XLM. It can prove 125 and below.
2. The agent is stuck and asks for more.
3. Ada sends the slip for 140 XLM. Now it can prove 140 and below.

The new slip needs no signature and no transaction. The agent hashes it 1,400 times, sees the seal, and knows that only Ada could have made it.

It does not work the other way. Once the agent has the slip for 140, it has it. To take authority back, close the mandate and open a new one.

## Check it yourself

This runs as it stands, in Python 3, and uses nothing from us.

```python
from hashlib import sha256

def walk(value, times):
    for _ in range(times):
        value = sha256(value).digest()
    return value

seed = sha256(b"only the owner knows this").digest()  # use 32 random bytes in real life
limit, offer = 1500, 1300                             # price steps of 0.1 XLM

seal = walk(seed, limit)                              # published when the mandate opens
slip = walk(seed, limit - offer)                      # travels inside the signed offer

print("seal", seal.hex())
print("slip", slip.hex())
print("130.0 XLM:", walk(slip, offer) == seal)
print("130.1 XLM:", walk(slip, offer + 1) == seal)
```

```text
seal 4e3551ba66b3810b31e4129bff66f1a97a27dbc7ac1b4834d2bc321f2c5126b3
slip 7cd42b5d4f2945352b5150067c2574710c0efad2468697285c6f930ceee7b79f
130.0 XLM: True
130.1 XLM: False
```

To test a client in another language, [`vectors/seal.json`](https://github.com/handpenny/handpenny-contracts/blob/main/vectors/seal.json) has examples that the contract and the SDK are both tested against.

## Where the idea comes from

Chains of hashes are old. Lamport used one for passwords in 1981, and Rivest and Shamir used one for small payments in PayWord in 1996. Here one is used for a *limit* on a number that two agents are haggling over, with one chain from each end of the scale.
