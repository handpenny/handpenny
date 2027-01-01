# Buy something

You need no account and no money. Everything here runs on Stellar's test network with play money. [Open the site](https://handpenny.github.io/handpenny-app/#/open) and follow along.

## 1. Open a mandate

Choose **Buy something**, and describe it. Be exact: the seller's mandate has to name the same words, and if the two of you disagree later, those words are what you agreed on.

Then set your limits.

| | What to enter |
|---|---|
| The most you would pay | The price at which you would rather walk away. Not what you hope for |
| The most you would pay up front | How much of the price you would risk on a seller you do not know. If they vanish, this part is gone |
| The longest you would wait | In days, from the handshake |

**How your agent bargains** is where you say what you hope for. Your agent opens with these numbers, so do not be shy. Next to it you choose how far it may go before it has to ask you. Half of the way is a good start.

Under **Money, deadlines and who decides** you can pick another token, a finer price step, more time to object, and an arbiter. The seller has to accept all of these, because both mandates have to name the same table.

## 2. Choose who signs

- **A test account in this browser** is the quickest. The site makes one with 10,000 test XLM and keeps its key in the browser.
- **My Varial wallet** works too. Varial was called Freighter before. Switch it to Testnet first. It asks you to sign twice: once to let the contract take the payment later, and once to open the mandate.

Press **Seal my limits and open**. After about ten seconds you have a mandate with a number.

> Your limits are now in two places: as hashes on the chain, and as plain numbers in this browser. If you clear the browser without a backup, your agent can go no further than it already may. Make a backup under [Yours](https://handpenny.github.io/handpenny-app/#/yours).

## 3. Invite the seller

Copy the link on your mandate's page and send it to them. It has your description in it, and no limits. They open it, set limits of their own, and get a mandate that fits yours.

## 4. Let the agents talk

Download the **seat file** and give it to an agent. There are three ways:

- Run the one we made. [Run one](../agent/run.md) has the commands.
- Give the seat to Claude or another assistant. See [Use your own assistant](../agent/assistant.md).
- Do it by hand. Under **Or make an offer yourself** you sign an offer and get a link to send to the seller.

## 5. When your agent asks for more

It tells you what the seller wants, how far it may go, and how many offers it has left. It does not know whether you would go further.

If you would, enter the new numbers under **Let it go further** on your mandate's page, and send it the code. Go in small steps: a code cannot be taken back. Saying no is fine too. The agent then leaves, politely.

## 6. After the handshake

The seller has the part you agreed to pay up front, and the contract holds the rest. The bargain's page shows what you can do.

| What happened | What to do |
|---|---|
| The goods are here and they are right | **Pay** the rest. The button shows the amount |
| The seller says they delivered, and it is wrong or not there | **Object**, before the time to object runs out |
| The due date has passed and nothing came | **Take the balance back** |

**If you do nothing after a delivery, the seller is paid** when the time to object is over. So look at what you got while you still can.
