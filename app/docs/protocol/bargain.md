# The life of a bargain

![The states of a bargain](../assets/life.svg)

## With numbers

Ada and Ben strike at 130 XLM, 25% up front and 14 days. They have 2 days to object after a delivery.

| Day | What happens | Ben has | The contract holds | Ada got back |
|---|---|---|---|---|
| 0 | `strike` | 32.5 | 97.5 | 0 |
| 12 | Ben calls `deliver`. Ada has until day 14 to object | 32.5 | 97.5 | 0 |
| 13 | Ada calls `accept` | 130 | 0 | 0 |

The deposit is rounded down to the smallest unit of the token. What is held is always the price minus the deposit, so nothing is lost in between.

## Who can do what, and when

| Call | Who | When | What happens to the money that is held |
|---|---|---|---|
| `accept` | buyer | any time before it is closed | All of it goes to the seller |
| `deliver` | seller | once, before anything else | Nothing. The time to object starts |
| `object` | buyer | after `deliver`, until the time to object is over | Nothing. The clock stops |
| `claim` | anyone | when the time to object is over, and there was no objection | All of it goes to the seller |
| `reclaim` | buyer | after the due date, if nothing was delivered | All of it goes back to the buyer |
| `settle` | both owners together | any time before it is closed | Split the way both of them signed |
| `arbitrate` | the arbiter, if there is one | after an objection | Split the way the arbiter decides |

**`claim` is open to everyone** because it can only pay the seller. So a seller who has no money for the fee can ask somebody else to send it.

**`deliver` still works after the due date**, as long as the buyer has not taken the money back. A late delivery is often better than none, and the buyer can object to it.

## Every way it can end

The same bargain, 32.5 XLM paid and 97.5 held:

| | Ben ends with | Ada gets back |
|---|---|---|
| The chairs are good | 130 | 0 |
| Ada says nothing for two days after the delivery | 130 | 0 |
| They never come, and she reclaims | 32.5 | 97.5 |
| Twelve are bent, and they agree that Ben gets 60 of the 97.5 | 92.5 | 37.5 |
| Ada objects, and then pays after all | 130 | 0 |
| Ada objects, and they never agree, with no arbiter | 32.5 | 0, and 97.5 stays held |

The last line is the one to think about before you start. [When something goes wrong](../guides/disputes.md) explains how to avoid it.

## If everything is paid up front

With 100% up front there is nothing to hold, so the bargain is `Paid` as soon as it is struck. None of the calls above do anything then.

## Deadlines

All times come from the ledger, not from anyone's computer. A new ledger closes about every five seconds.

| | Shortest | Longest |
|---|---|---|
| A mandate is open for | until the next ledger | 90 days |
| Days to deliver | 0 | 365 |
| Time to object | 60 seconds | 30 days |
