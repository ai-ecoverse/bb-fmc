---
name: fmc
description: Draw FMC (Fundamental Modeling Concepts) diagrams in the chat - block diagrams of who acts and what they share, Petri nets of what happens, E/R diagrams of what there is. Use when the user asks for an FMC diagram, or for an architecture, a process or a concept map in FMC notation. Write an fmc fenced block, or an .fmc.dot file.
---

# FMC diagrams

Write Graphviz DOT with an `fmc` attribute on each node in a fenced block of the
language `fmc`. bb lays it out and draws it in FMC notation. Leave out colors,
shapes, fonts, sizes and positions: the plugin sets them by the FMC guidelines.

First decide what the diagram is about, and make one diagram of each:

| Question | Diagram | Angular nodes | Rounded nodes |
| --- | --- | --- | --- |
| Who acts, and through what? | block diagram | `agent`, `person` | `storage`, `channel` |
| What happens, in which order? | Petri net | `transition`, `nop`, `bar` | `place` |
| What is there, and how is it related? | E/R diagram | `relation`, `partition` | `entity` |

**An edge always joins an angular node and a rounded one.** Two agents talk
through a channel or share a storage; two entity sets are joined by a relation.
Only the places of a strict sequence of transitions may be left out.

## Check it

Write the diagram to `$BB_THREAD_STORAGE/<name>.fmc.dot` and run

```sh
bb fmc check <name>.fmc.dot     # what is wrong, and what the guidelines say
bb fmc render <name>.fmc.dot    # saves <name>.svg beside it; --theme light, dark or auto
```

`--source workspace` takes a file of the thread's folder. Fix what `check` says,
or keep it for a reason: guidelines are advice. Then put the same text in the
reply as an `fmc` block, or link the file, which opens as a diagram.

## Block diagram

```fmc
// Who acts in a travel agency, and what they share.
digraph {
  label="Travel agency";
  customer [fmc=person, label="Customer"];
  booking [fmc=channel, request=true, label="booking"];
  subgraph cluster_agency {
    fmc=agent; label="Travel agency";
    desk [label="Reservation desk"];
    offers [fmc=storage, label="Offers"];
    reservations [fmc=storage, label="Reservations"];
  }
  customer -> booking -> desk [dir=none];
  desk -> offers [dir=back];
  desk -> reservations [dir=both];
}
```

- `agent` is what a node without `fmc` is. `person` is a human agent.
- Access to a storage: write `desk -> s`, read `desk -> s [dir=back]`, modify
  `desk -> s [dir=both]`. Name the agent first, so that storages are below.
- A channel: `[dir=none]` for both ways, an arrow for one way. `request=true`
  adds the R and its arrow from the asking agent, `request=back` turns it.
- `multi=true` draws one of many; `fmc=dots` is an ellipsis between nodes.
- `note="…"` is a second, smaller line. Backticks set `code`.
- Frames, `subgraph cluster_…`: `fmc=group` (gray area, the default), `agent` or
  `storage` (a node with parts inside), `set` (unrelated nodes accessed alike),
  `ushape`. `dashed=true` on a `storage` frame is structure variance.
- `tint=yellow|green|cyan|blue|pink|gray` on a frame tells zones apart, such as
  edge, pipeline and author. Tint zones, not single nodes, and only when there are
  several. Their names are written large beside them, so keep them to a word or two;
  `labeljust=r` prefers the right side. Dashed or dotted edges (`style=dashed`) are for what happens only sometimes.
- The system of interest goes in the middle, people above it, other systems beside.
- Name agents by their task and storages by their content, with nouns.

## Petri net

```fmc
// What happens when a ticket is bought.
digraph {
  label="Buying a ticket";
  node [fmc=place];
  subgraph cluster_customer { fmc=lane; label="Customer"; start [token=true]; order [fmc=transition, label="order ticket"]; }
  subgraph cluster_agency {
    fmc=lane; label="Travel agency";
    ordered; checked; done;
    check [fmc=transition, label="check seats"];
    issue [fmc=transition, label="issue ticket"];
    refuse [fmc=transition, label="offer another date"];
  }
  start -> order -> ordered -> check -> checked;
  checked -> issue [condition="seat free"];
  checked -> refuse [condition="else"];
  issue -> done; refuse -> done;
}
```

- A transition is labeled with a verb. Places need no label; give one with `label`.
- `token=true` marks a place. `capacity=5` or `capacity=inf` allows more tokens;
  `tokens=2` on an edge moves two.
- After a place with several ways out, give each a `condition` in words, not code.
- `bar` starts and ends what is concurrent and grows over it. `nop` does nothing.
- `fmc=lane` clusters are swimlanes, one per agent. Put every node in one.

## E/R diagram

```fmc
// What there is in a travel agency.
graph {
  label="Tours";
  node [fmc=entity];
  tour [label="Tour"]; vehicle [label="Vehicle"]; seat [label="Seat"]; customer [label="Customer"];
  uses [fmc=relation, label="uses", from=tour, one=vehicle];
  belongs [fmc=relation, label="belongs to", from=seat, one=vehicle];
  reserves [fmc=relation, label="Reservation"];
  customer -- reserves [cardinality="0..n"];
  reserves -- tour; reserves -- seat;
  tour -- uses -- vehicle; seat -- belongs -- vehicle;
}
```

- Entity sets are singular nouns. Attributes go in `note="number, date"`.
- `one=vehicle` on a relation draws the arrow towards the side there is one of;
  `one="a,b"` is 1:1; without it the relation is n:m. Then leave out the
  cardinalities unless they are unusual.
- A verb is read from one side: name that side with `from=tour`. A noun is read
  from none: leave `from` out.
- `cardinality="0..n"` and `role="payer"` go on edges.
- Entity sets inside `subgraph cluster_x { fmc=entity; label="…"; … }` are a
  partition of it. An independent second one goes through a `partition` node:
  `a -- split [ltail=cluster_x]; split -- c; split -- d;`.
- A relation alone inside an entity cluster is a relation that is also an entity
  set; label the relation, not the cluster.
- `fmc=structure` is a dashed entity set that holds a whole structure.
- The most important entity set belongs in the middle: name it early.

## Layout

- `rankdir=LR` for a flow from left to right; top to bottom is the default and
  fits a phone better.
- `{ rank=same; a; b; }` puts nodes side by side; `style=invis` on an edge only
  places its nodes.
- An edge to a whole frame names a node in it and the frame:
  `x -> a [lhead=cluster_x]`, or `ltail` at the start.
- `width` and `height` (in inches) make a node larger because it matters more.
- To keep an arrangement someone made by hand, or one that must not change, give
  every node `at="x,y"` or `at="x,y,width,height"` in px, x and y being the middle.
  Zones and other frames take `at="x,y,width,height"`, or go around their nodes.
  Leave 40 px or more between nodes; the lines find their way. Otherwise leave `at` out.
- `fontname="Adobe Clean"` on the graph asks for a font. Use it only when asked to.
- Keep to about 30 nodes. Split larger ones, and keep the layout alike between levels.
- At most 64 KB and 400 nodes. Return and stack places aren't drawn yet.

## Notes from the reader

The reader can annotate a diagram. Their notes come as a message that names each
part, with its name in the DOT in backticks. Change the diagram accordingly and show
it again, or say why not.
