# FMC diagrams for bb

Agents draw [FMC](https://www.fmc-modeling.org) diagrams in the chat: block
diagrams of who acts, Petri nets of what happens, E/R diagrams of what there is.
They write what is connected; the plugin sets shapes, sizes, line weights and
layout by the [FMC visualization guidelines](https://www.fmc-modeling.org/visualization_guidelines).

- An `fmc` fenced block is drawn in the message when it closes.
- A file ending in `.fmc.dot` opens as a diagram.
- `bb fmc check <file>` says what is wrong with one and which guidelines it
  breaks. `bb fmc render <file>` saves an SVG beside it.

The skill in `skills/fmc` teaches the notation to every agent. `examples/` has
one diagram of each kind. Return and stack places of Petri nets aren't drawn yet.

## Install

```sh
npm install
bb plugin install .
```

It needs bb 0.52 or newer.

## Parts

- `lib/dot.js` checks the DOT, `lib/fmc.js` routes the edges and draws. Both are
  copied from [adobe/helix-opspile](https://github.com/adobe/helix-opspile) and
  changed here; each says how at its top. Graphviz (`@viz-js/viz`) places the nodes.
- `lib/draw.ts` finds sizes, runs the layout twice (first to learn what is where)
  and has it drawn. `lib/review.ts` holds the guidelines.
- `app.tsx` and `components/` show it in bb; `server.ts` has the commands.

Everything from a diagram goes into the page through `esc` or a list of known
kinds in `lib/fmc.js`. Keep it so: agents quote text they didn't write.

## Work on it

`npm test`, `npm run typecheck`, `npm run build` (needs the bb CLI).

Apache-2.0, as the files it builds on.
