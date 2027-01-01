# Evidence

Recorded runs of the demo, so that you can check one without running your own.

| | |
|---|---|
| [`demo.txt`](demo.txt) | What `npm run demo` printed on 1 January 2027, 08:54 UTC |
| [`receipt.json`](receipt.json) | The receipt of that run: its transactions, and the limits and secret seeds behind the seals |
| [`with-a-model.txt`](with-a-model.txt) | The same demo on GitHub, with `qwen2.5:7b` doing the talking for both agents |
| [`with-a-model.json`](with-a-model.json) | The receipt of that one |

To check one of them against the ledger:

```sh
npm run verify evidence/receipt.json
npm run verify evidence/with-a-model.json
```

The seeds are in there on purpose. With them anyone can work out the seals again and see that they are the ones on the chain. Both orders are closed, so the seeds open nothing any more.

Stellar resets its test network now and then, which deletes everything on it. If `verify` finds no transactions at all, that is the likely reason. Run the demo again to get new ones.
