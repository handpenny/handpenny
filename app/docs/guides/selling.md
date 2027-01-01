# Sell something

There are two ways to start: answer a buyer who sent you a link, or open a mandate yourself and send a link to a buyer. Both end up in the same place. Everything runs on Stellar's test network with play money.

## Answer a buyer

Open the link. The page shows the buyer's description and the rules of the table: the token, the price step, the time to object after a delivery, and who decides if the two of you cannot agree. If you do not like one of them, tell the buyer. They cannot be changed afterwards, and both mandates have to name the same ones.

The site checks that the description in the link is the one on the chain. If somebody changed a word on the way, it says so.

## Set your limits

| | What to enter |
|---|---|
| The least you would take | The price below which you would rather keep the goods |
| The least you need up front | What you have to buy before you can start, for example |
| The least time you need to deliver | In days. Be honest with yourself, because a buyer can take the balance back the day after |

Then say what your agent asks for first, and how far it may go before it has to ask you. A seller's numbers go down: a first price of 170 and a limit of 120, for example.

The buyer never sees your limits. They do not see that you have moved closer to them either, only what your agent offers.

## Put your agent at a URL

Buyers' agents have to find yours. If you have a server, or a tunnel to your own computer, this is one command:

```sh
handpenny serve --seat seller-43.json --port 8787
```

Anyone who has a mandate for the same table can then send their agent to haggle with yours. [Run one](../agent/run.md) has the details, and the [HTTP API](../agent/http.md) says exactly what goes over the wire.

Without a server, use offers as links. Under **Or make an offer yourself** you sign an offer, and the buyer opens the link to take it.

## After the handshake

The percent up front is in your account at once. It is yours, whatever happens next. The rest is held by the contract: the buyer cannot take it back before the due date.

1. Deliver.
2. Open the bargain's page and press **It is delivered**. In the delivery note, write something you can prove later, such as the number of the waybill. Only its hash goes on the chain. Keep the exact words.
3. The buyer now has the time to object. They can pay you right away.
4. If they say nothing until that time is over, press **Release the payment**. Anybody may press it, and the money can only go to you.

If you are going to be late, talk to the buyer before the due date. After that day they can take the balance back at any moment, unless you have already said that it is delivered.
