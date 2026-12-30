# bb-fmc

bb plugin `fmc` (package `bb-plugin-fmc`, not on npm). Agents draw FMC block diagrams, Petri nets and E/R diagrams in chat; the plugin lays them out with Graphviz and checks them against the FMC visualization guidelines. The `draw` call is made for DoubbleVision, which paints the diagrams natively: a change to what `draw` takes or returns (`contract.ts`, `lib/shapes.ts`) must be announced to the DoubbleVision coordinator before it merges.

GitHub: https://github.com/ai-ecoverse/bb-fmc. Install: `bb plugin install git:github.com/ai-ecoverse/bb-fmc`. Needs bb 0.52 or newer.

`lib/dot.js` and `lib/fmc.js` are copied from adobe/helix-opspile and changed here; each says how at its top. Everything from a diagram goes into the page through `esc` or a list of known kinds in `lib/fmc.js`: agents quote text they didn't write, so keep it so.

Checks: `npm run typecheck`, `npm test`. `npm run build` is `bb plugin build .` and needs the bb CLI, so CI does not run it. `dist/` is never committed; bb builds on install.

`@get-bb/plugin-sdk` is pinned to exactly the SDK the latest stable bb ships (0.6.343 for bb 0.52.1). Renovate holds it and hono 5 through `github>ai-ecoverse/.github:bb-plugins`; bump the SDK by hand when a stable bb ships a newer one, and keep `engines.bbPluginSdk` in step.

Release: tag `vX.Y.Z` on a commit that is on `origin/main` and whose `package.json` has that version. Never move or delete a tag; ship a new version. Use `/opt/homebrew/bin/gh` for writes (the `gh` on PATH is a bot variant). There is no marketplace entry; never list the plugin or tag a release without asking the owner.
