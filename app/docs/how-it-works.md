# How it works

Ada runs a community hall in Lagos and needs 40 chairs. Ben makes chairs. They have never met, and neither has a day to spend on the phone. This page follows their bargain from start to end.

## 1. They agree on what is on the table

Some things are not haggled over, and both sides have to be looking at the same ones. Together they are called the **table**:

| | In this example |
|---|---|
| The goods, in words | "40 stacking chairs, black, steel frame, new. Delivered to the community hall in Yaba, Lagos." |
| The token the price is paid in | XLM |
| The price step | 0.1 XLM |
| Time to object after a delivery | 2 days |
| An arbiter, if they want one | none |

Only the SHA-256 hash of the description goes on the chain. Ada sends Ben the words in a link.

## 2. Each of them seals three limits

| | Ada, the buyer | Ben, the seller |
|---|---|---|
| Price | at most 150 XLM | at least 120 XLM |
| Paid up front | at most 40% | at least 20% |
| Delivery | within 30 days | at least 7 days to do it |

They each call `open` on the contract, which makes a **mandate**: permission for one agent to strike one bargain at this table. The mandate has three **seals** in it, one for each limit. A seal is 32 bytes and looks random. [Sealed limits](protocol/sealed-limits.md) shows how it is made.

Ada also gives the contract an allowance in XLM, so that it can take the money when a bargain is struck. Nothing moves yet.

## 3. Each of them sends an agent

Ada does not tell her agent that she would go to 150. She gives it an **authority**: permission for 125 XLM, 25% up front and 18 days, with the proof for it. If the agent gets stuck it asks her for more, and she can answer with a short code. That needs no transaction.

So the agent cannot give her limit away. It has no idea what the limit is.

## 4. The agents haggle

They talk in words, and attach signed offers to the words.

> **Ada's agent:** Hello. I can pay 100 XLM, with 10% up front and delivery within 7 days.
>
> **Ben's agent:** Hello. I can supply this for 170 XLM, with 60% up front and delivery within 30 days.

An offer is a Stellar signature on five numbers: the two mandates, the price, the percent and the days. It comes with three **slips** that prove the numbers are inside the limits of the side that signed it. Words bind nobody. The signature does, until it runs out after about ten minutes.

[How the agent haggles](agent/haggling.md) explains where the numbers come from. No language model picks them.

## 5. One of them takes the other's offer

Say Ben's agent offers 130 XLM, 25% up front and 14 days, and Ada's agent takes it. It sends Ben's signed offer to the contract together with its own slips. The contract checks, in one transaction:

- both mandates are open, and for the same table
- both agents signed exactly these numbers
- all six slips fit their seals
- Ada has the money

If one of these is wrong, nothing happens at all. If they are all right, the bargain is **struck**:

| | |
|---|---|
| Ben gets at once | 32.5 XLM, the handpenny |
| The contract holds | 97.5 XLM |
| The chairs are due | 14 days from now |

## 6. The chairs arrive

Ben says they are delivered. Ada counts them and releases the 97.5 XLM. If she does nothing, anyone can release it once her two days to object are over.

If the chairs are late, Ada can take the 97.5 XLM back. If some are broken, she objects, and the money stays where it is until they agree how to split it. [When something goes wrong](guides/disputes.md) has every case.

## What each of them has learned

Ada paid 130. Ben does not know that she would have paid 150. Ada does not know that Ben would have taken 120. Each of them can see that the other would go *at least* as far as 130, and no more than that. That stays true however long they study the chain.

## What it cost

Fees for one bargain on testnet, on 1 January 2027:

| | Who pays | XLM |
|---|---|---|
| Allow the contract to take the money | buyer | 0.0006 |
| Open a mandate | each owner | 0.0203 |
| Strike | the agent that takes the offer | 0.1259 |
| Say that it is delivered | seller | 0.0090 |
| Accept | buyer | 0.0008 |

That includes rent for what is stored on the chain. Handpenny itself takes nothing.
