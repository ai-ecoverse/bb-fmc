# FMC diagrams for bb

Agents draw [FMC](https://www.fmc-modeling.org) diagrams in the chat: block
diagrams of who acts, Petri nets of what happens, E/R diagrams of what there is.
They write what is connected; the plugin sets shapes, sizes, line weights and
layout by the [FMC visualization guidelines](https://www.fmc-modeling.org/visualization_guidelines).

- An `fmc` fenced block is drawn in the message when it closes.
- It lies on an endless canvas: drag or pinch to move it, `+`, `-` and `0` to zoom
  and fit. **Expand** fills the window, where the wheel moves it too.
- **Annotate** lets you pick a node, a line, a zone or the whole diagram and write
  a note. **Send to agent** puts all notes into the thread as one message.
- Colors follow bb's light or dark theme.
- A file ending in `.fmc.dot` opens as a diagram.
- `bb fmc check <file>` says what is wrong with one and which guidelines it
  breaks. `bb fmc render <file> --theme light|dark|auto` saves an SVG beside it.

The skill in `skills/fmc` teaches the notation to every agent. `examples/` has
one diagram of each kind. Return and stack places of Petri nets aren't drawn yet.

## Fonts

Name a font in the plugin's settings, or give a font file on bb's machine when not
every device has it. A diagram can ask for its own with `fontname="…"`. Nodes are
measured in that font. A font file goes into saved pictures only when you turn that
on, since not every license allows it.

## Placed by hand

Without places, Graphviz arranges the diagram. For one with a fixed arrangement,
such as a drawing from OmniGraffle, give every node `at="x,y"` or
`at="x,y,width,height"` in px (x and y are the middle). Then only the lines are
automatic: they run around the nodes with few corners and crossings.
See `examples/placed.fmc.dot`.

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
- `lib/placed.ts` runs the lines of diagrams placed by hand. `lib/look.ts` and
  `lib/styles.ts` hold fonts and colors.
- `components/canvas.tsx` is the canvas. It is a frame of its own, because the
  annotation editor, from [mcpcat](https://github.com/ai-ecoverse/mcpcat), works on
  a whole page. `lib/notes.ts` words what it sends.
- `lib/shapes.ts` gives a drawing as shapes and texts with roles instead of colors: the
  `draw` call, for apps that paint it themselves. It reads the finished SVG, so a new
  class in `lib/styles.ts` needs its look there too.
- `app.tsx` and `components/` show it in bb; `server.ts` has the commands.

Everything from a diagram goes into the page through `esc` or a list of known
kinds in `lib/fmc.js`. Keep it so: agents quote text they didn't write.

## Work on it

`npm test`, `npm run typecheck`, `npm run build` (needs the bb CLI).

Apache-2.0, as the files it builds on.
