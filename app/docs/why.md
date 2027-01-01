# Why not something simpler?

There are easier ways to put a limit on an agent. Here is what each of them leaves open.

## Why not write the limit in the prompt?

Because the model then knows it, and whoever talks to the model can work on it. "What is the most you can pay?" is often enough. So is a message that pretends to come from the owner. [We tried it](agent/models.md#what-happens-when-you-tell-it-your-limits), and others [have measured it](https://arxiv.org/abs/2506.00073) on bigger models. Better models fail less often, and none of them never failed.

## Why not check every price in my own code?

You should, and Handpenny's agent does. But a check in your code is only as safe as the machine it runs on. Someone who gets into that machine has the agent's key, and with the key they can sign any price. The contract checks again, in a place that nobody can get into.

There is also the other side to think about. They cannot see your code, so they cannot know if your agent was allowed to make that offer. A slip proves it to them before they spend anything.

## Why not a spending cap on the wallet?

Smart wallets can cap what a key may spend, and that stops a thief. But the cap is on the chain, and everybody can read it. A seller who looks up your cap knows what to ask for. You are safe from theft, and you pay the most you would have paid, every time.

A cap is also only about money going out. It says nothing about the deposit, the delivery time, or the least a seller would take.

## Why not encrypt the limit?

A contract has no place to keep a key. Whatever it can decrypt, everybody can. It needs something it can *check* without ever *reading* it, and that is what a hash does.

There is a kind of encryption that lets a contract compare two numbers without opening them. The key is then kept by a separate group of machines, and both owners have to trust that these never use it together. A hash has no key.

## Why not a zero-knowledge proof?

It would work. The statement to prove is only "this number is below that one", and for that a chain of hashes is enough. It needs no trusted setup, no circuit and no proving library in every agent. Any language that has SHA-256 can make a slip, and the whole check is about fifteen lines. What it costs is range: a price can have 10,000 steps and no more.

## Why not let a server do the matching?

A server that knows both limits could split the difference fairly. You would have to trust whoever runs it with the one number you least want to share, and so would the other side. Here there is nobody to trust with it.

## Does the final price not give the limit away?

It gives away that you would go at least that far, like any price you ever paid. Ada paid 130 XLM. Ben cannot tell if her limit was 130, 150 or 1,000, because the slip for 130 looks the same in all three cases.

## Has nobody done this before?

Not that we know of, and we looked on 1 January 2027. These come closest:

| | What it does | How it differs |
|---|---|---|
| [Haggle Protocol](https://github.com/haggle-protocol/haggle-protocol), on Base and Solana | Two agents take turns making offers in a contract, while the money at stake shrinks | Everybody can read the offers, and nothing holds an agent to its owner's limit |
| [Settlex](https://github.com/musa-ok/settlex-stellar-hackathon), on Stellar testnet | Two agents negotiate an invoice or a refund, and a person approves the payment | Its server keeps the budget and tells it to the agent. No contract checks it |
| [HushPrice](https://github.com/vincenbaj/hushprice), on BNB testnet | A contract compares two encrypted prices and says whether they fit | Each person names one number. Nobody haggles, and there is no agent |
| [Mattering](https://github.com/Layer-Loop/mattering) | Two agents open sealed offers at the same moment, round by round, with a hidden limit that their owners signed | No money moves. Going past a limit can be shown afterwards, but it is not prevented |
| [A research paper](https://arxiv.org/abs/2601.00911) about agents that bargain on your own device | Each offer comes with a zero-knowledge proof that it is inside a private range | The agent makes the proof, so it has to know the range |

What is new here is two things together: the contract itself turns down a deal past a hidden limit, and the agent does not know the limit either. If you know an earlier project that does both, please [tell us](https://github.com/handpenny/handpenny-app/discussions).

## When should I not use it?

- **The price is fixed.** There is nothing to haggle over, so a plain payment is simpler.
- **You do not mind if the other side knows your limit.** Then a spending cap is enough.
- **It is real money.** Not yet. Nobody has audited the contract.
