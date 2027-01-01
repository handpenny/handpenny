The first release of the Handpenny contract.

Two owners each lock a walk-away price, deposit and delivery time into the
contract as a hash. Their agents agree terms and sign them, and the contract
pays only if the terms sit inside both locks. It never learns where either lock
was.

- [SPEC.md](https://github.com/handpenny/handpenny-contracts/blob/main/SPEC.md) describes the scheme, every function and every error.
- [deployments/testnet.json](https://github.com/handpenny/handpenny-contracts/blob/main/deployments/testnet.json) has the address and the deployment transaction.
- `seal.json` has test vectors for anyone writing a client in another language.

The contract has not been audited. It is on testnet only.
