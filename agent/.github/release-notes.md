The Handpenny SDK and agent, ready to install from a URL. They are not on npm yet.

The demo now shows the whole story on testnet, and proves it. A thief signs 175 XLM
with the buyer agent's real key and is refused on the ledger. Two agents haggle and
strike. A second order goes wrong, and its owners split the money. It takes about
a minute and needs no keys:

```sh
npx --yes --package=BASE/AGENT handpenny demo
```

Each demo writes a receipt. `handpenny verify` checks it against the ledger: the
contract's code, the seals, both signatures, every slip and where the money went.

In the SDK, `past` reads an earlier call back from the ledger, `code` hashes the
code the contract runs, and `strikeAnyway` puts a refusal on the ledger. Reading
from a busy server now waits up to about 25 seconds instead of 6.

Both packages use the contract at
[`CDPEZJVZRKU2SGKL453BIHTTKALULHL6DYE4LV4DRZDR6QWJMOE7KL2X`](https://stellar.expert/explorer/testnet/contract/CDPEZJVZRKU2SGKL453BIHTTKALULHL6DYE4LV4DRZDR6QWJMOE7KL2X)
on testnet.

Check where a file came from with:

```sh
gh attestation verify AGENT --repo REPO
```

The contract has not been audited. Use testnet money only.
