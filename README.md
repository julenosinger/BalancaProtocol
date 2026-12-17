# Balança Protocol

Standalone ETH/USDC market-making simulator. The dashboard compares inventory hedging against holding the same initial inventory and executing identical customer fills without a hedge.

## Local preview

Open index.html with engine.js in the same directory. Run `node --test engine.test.cjs` for the model checks. No dependencies, wallet, network or keys are needed.

## Scope

This pre-event design baseline adapts an existing Balança HTML simulation. Document any future hackathon changes separately. All prices, orders and positions are synthetic. No transactions are sent. This repository has no runtime dependency on Elligentt.

The pool starts with 50 ETH and 150,000 USDC at $3,000 per ETH. An additional $40,000 is reserved for simulated hedge margin. Hedging offsets changes relative to 50 ETH. The initial inventory remains exposed. Net results include this inventory, simulated execution costs and funding. The model uses floating point approximations for illustration only. No liquidation engine, real exchange execution, external prices, contracts or custody are included.

Keep future exchange adapters behind the model boundary. A future Elligentt integration should consume read-only snapshots first, keeping simulated balances out of spendable totals.

## Risk center

- Set the hedge trigger at or below the maximum net exposure. Manual orders and synthetic customer fills share the same limits.
- Stop freezes the simulation, Resume unlocks it, and Play restarts the clock. A loss stop compares strategy P&L with the starting balance and requires Reset. Neither stop liquidates positions.
- Replay reconstructs the current run from seed 147, including successful manual orders, hedge toggles and applied limits. Changing scenario or resetting clears the run and keeps the current limits.
- Margin used assumes 5× leverage. Hedge fills use synthetic depth and separate fee and impact assumptions. During a hedge outage only strictly exposure-reducing trades are accepted.
- Try Flash crash with a $5,000 loss stop and 10× playback. The shock occurs at tick 30. Oracle and hedge outages start at tick 20.
