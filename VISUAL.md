# Balança dashboard regression checks

The structural reference is `b51fb87113ed13d7b7dcb60736928090258f3d67`. The parent of this UI change is `a27bfd65ff3f1668b15723a62025df51f92421d0`. Both comparison trees remain unchanged. Only the parent supplies the application logic. The dashboard shares the original responsive grid, card styles and theme variables with the isolated simulation.

## Reproduction

Run from the checkout using Node 24, Python with Playwright, NumPy and Pillow, and a Chromium binary in `CHROME`. Use the same browser version and fonts for each tree. The reference contains synthetic data and must only be used in the capture environment. The screenshot test blocks network traffic and uses no wallet. It records the network-unavailable state of the market monitor.

```sh
npm ci --prefix vault --ignore-scripts
node vault/bundle-reader.cjs
node --test *.test.cjs
node worker/local-check.cjs
python live.browser.py
out=$(mktemp -d)
git worktree add --detach "$out/reference" b51fb87113ed13d7b7dcb60736928090258f3d67
git worktree add --detach "$out/parent" a27bfd65ff3f1668b15723a62025df51f92421d0
python visual_regression.py "$out/reference" "$out/ref"
python visual_regression.py "$out/parent" "$out/before"
python visual_regression.py . "$out/after"
python visual_regression.py . "$out/mainnet" mainnet
python visual_regression.py --compare "$out/ref" "$out/before" "$out/after" "$out/mainnet"
```

## What is compared

Each version includes six tabs at 1440 × 1000 and 390 × 844. Dark, Light and System are exercised with both OS preferences for System. Extra images cover the mobile swap and the new settings dialog. Geometry, typography, padding, gaps, colors and radii are checked against the original. The tolerance for component coordinates and size is one CSS pixel. On live networks, the former global panel must be absent and the header gear must be present.

The report in `after/comparison.json` records whole-viewport differences as well as pixel comparisons for stable regions. The pixel gate compares the pair heading, balance grid, market monitor, common visible order book area, hedge decision heading and activity heading. It allows up to 1% changed pixels per region, counting RGB channel differences above eight levels. Whole-screen percentages are descriptive. The original charts and events contain sample money, the new settings gear is intentional, and the order book now opens with its heading in view. Empty states preserve the layout without displaying a synthetic balance.

The original Elysium Testnet limit book has no Mainnet counterpart. The test checks the real PropAMM review and hedge controls there. The independent browser test checks all six supported protocol networks, rejection of invalid manifests, tab visibility and restoration of Simulation. See [the operational checks](POSITION-TESTNET.md) for separate local contract exercises. Use isolated Anvil instances for the time-dependent scenarios.
