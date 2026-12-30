import { readdirSync, readFileSync } from "node:fs";
import { instance, type Viz } from "@viz-js/viz";
import { beforeAll, describe, expect, it } from "vitest";
import { draw } from "@/lib/draw";
import { bridgesOf } from "@/lib/fmc.js";
import { fontsOf, PLAIN } from "@/lib/look";
import { standalone } from "@/lib/styles";
import { crossings } from "@/lib/review";

let viz: Viz;
beforeAll(async () => { viz = await instance(); });
const count = (svg: string, what: RegExp) => (svg.match(what) ?? []).length;
const node = (name: string, drawn: ReturnType<typeof draw>) => drawn.graph.nodes.find((n) => n.name === name)!;

describe("the examples", () => {
  const skill = readFileSync("skills/fmc/SKILL.md", "utf8");
  const samples = [
    ...[...skill.matchAll(/^```fmc\n([\s\S]*?)^```/gm)].map((m, i) => [`skill ${i + 1}`, m[1]!] as const),
    ...readdirSync("examples").filter((f) => f.endsWith(".fmc.dot")).map((f) => [f, readFileSync(`examples/${f}`, "utf8")] as const),
  ];
  it("are all there", () => expect(samples).toHaveLength(7));
  for (const [name, dot] of samples) {
    for (const way of ["TB", "LR"]) {
      it(`${name} is fine, ${way}`, () => {
        const drawn = draw(viz, dot.replace("{", `{ rankdir=${way};`));
        expect(drawn.problems).toEqual([]);
        for (const { points } of drawn.routes) {
          points.slice(1).forEach(([x, y], i) => expect(Math.min(Math.abs(x - points[i]![0]), Math.abs(y - points[i]![1]))).toBeLessThan(0.01));
        }
      });
    }
  }
});

describe("the notation", () => {
  it("draws a modifying access to a storage as two arcs, and a channel as one line", () => {
    const { svg } = draw(viz, "digraph { a -> s [dir=both]; s [fmc=storage]; a -> c -> b [dir=none]; c [fmc=channel] }");
    expect(count(svg, /class="fmc-edge"/g)).toBe(4);
    expect(count(svg, /class="fmc-arrow"/g)).toBe(2);
  });
  it("points a 1:n relation at the side there is one of, wherever that is", () => {
    const tip = (one: string) => /<path class="fmc-edge" d="M[\d.]+,([\d.]+) L[\d.]+,([\d.]+)"\/><path class="fmc-arrow"/.exec(draw(viz, `graph { node [fmc=entity]; a -- r -- b; r [fmc=relation, one=${one}] }`).svg)!.slice(1).map(Number);
    const [up, down] = [tip("a"), tip("b")];
    expect(up[1]).toBeLessThan(up[0]!);
    expect(down[1]).toBeGreaterThan(down[0]!);
  });
  it("gives the arcs of an E/R diagram no arrowheads", () => {
    expect(draw(viz, "digraph { node [fmc=entity]; a -> r -> b; r [fmc=relation] }").svg).not.toContain("fmc-arrow\"");
  });
  it("draws tokens, capacities, conditions and cardinalities", () => {
    const { svg } = draw(viz, 'digraph { node [fmc=place]; p [token=true]; q [capacity=5]; i [capacity=inf]; t [fmc=transition]; p -> t [condition="seat free"]; t -> q [tokens=2]; t -> i; }');
    expect(svg).toContain("fmc-dot");
    expect(svg).toContain("≤5");
    expect(svg).toContain(">seat free<");
    expect(svg).toMatch(/fmc-elabel[^>]*><tspan[^>]*>2</);
  });
  it("puts swimlanes side by side with a line between them", () => {
    const drawn = draw(viz, readFileSync("examples/petri.fmc.dot", "utf8"));
    expect(count(drawn.svg, /fmc-divider/g)).toBe(1);
    const [customer, agency] = drawn.graph.clusters.map((c) => c.members.map((n) => n.x));
    expect(Math.max(...customer!)).toBeLessThan(Math.min(...agency!));
    expect(node("order", drawn).y).toBeLessThan(node("check", drawn).y);
  });
  it("keeps the two arcs of a loop apart", () => {
    const drawn = draw(viz, 'digraph { node [fmc=place]; m; t [fmc=transition]; m -> t; t -> m; }');
    expect(crossings(drawn)).toBe(0);
    expect(new Set(drawn.routes.map(({ points }) => Math.round(points[0]![0]))).size).toBe(2);
  });
});

describe("sizes", () => {
  it("are alike within a kind, however long the names", () => {
    const drawn = draw(viz, 'digraph { a [label="A"]; b [label="Reservation desk"]; }');
    expect(node("a", drawn).w).toBe(node("b", drawn).w);
  });
  it("are the author's where one is given", () => {
    const drawn = draw(viz, "digraph { a [width=3]; b; }");
    expect(node("a", drawn).w).toBe(216);
    expect(node("b", drawn).w).toBeLessThan(100);
  });
});

describe("what the guidelines say", () => {
  const says = (dot: string) => draw(viz, dot).problems.join("\n");
  it("names two agents, two storages, two entity sets or two places joined directly", () => {
    expect(says("digraph { Alpha -> Bravo }")).toContain("Put a channel or a storage between them.");
    expect(says("digraph { node [fmc=storage]; Alpha -> Bravo }")).toContain("Put an agent between them.");
    expect(says("graph { node [fmc=entity]; Alpha -- Bravo }")).toContain("Put a relation between them.");
    expect(says("digraph { node [fmc=place]; Alpha -> Bravo }")).toContain("Put a transition between them.");
    expect(says('digraph { node [fmc=transition]; "order it" -> "send it" }')).toBe("");
  });
  it("wants one sort of diagram, labels, conditions in words, and a direction", () => {
    expect(says("digraph { Alpha; p [fmc=place] }")).toContain("mixes a block diagram and a Petri net");
    expect(says("digraph { a1 }")).toContain('The agent "a1" needs a label.');
    expect(says('digraph { node [fmc=place]; p -> "do it" [condition="i>max && x"]; "do it" [fmc=transition] }')).toContain("reads like code");
    expect(says('digraph { node [fmc=transition]; p [fmc=place]; p -> "do it"; p -> "leave it" }')).toContain("Give all but one a condition");
    expect(says("digraph { Alpha -> Store [dir=none]; Store [fmc=storage] }")).toContain("Give it a direction");
    expect(says("graph { node [fmc=entity]; Alpha -- has -- Bravo; has [fmc=relation, one=Charlie] }")).toContain('one="Charlie"');
  });
});

describe("what a diagram may contain", () => {
  const evil = 'x\\"><img src=q onerror=alert(1)>';
  it("is escaped wherever it is drawn", () => {
    for (const dot of [
      `digraph { label="${evil}"; A }`,
      `digraph { A [label="${evil}", note="${evil}", tooltip="${evil}", class="${evil}", part="${evil}", capacity="${evil}"]; p [fmc=place, label="${evil}", capacity="${evil}", class="${evil}"] }`,
      `digraph { A -> B [flow="${evil}", class="${evil}", condition="${evil}", cardinality="${evil}"] }`,
      `digraph { subgraph cluster_a { label="${evil}"; class="${evil}"; layer="${evil}"; A } }`,
      `graph { r [fmc=relation, label="${evil}", one="${evil}", class="${evil}"]; "${evil}" [fmc=entity]; r -- "${evil}" }`,
    ]) expect(draw(viz, dot).svg).not.toMatch(/<img/);
  });
  it("is no kind that isn't one, also when all frames would inherit it", () => {
    expect(() => draw(viz, `digraph { fmc="${evil}"; subgraph cluster_a { A } }`)).toThrow(/line 1: fmc goes on a node/);
    expect(() => draw(viz, "digraph {\n a [fmc=wizard] }")).toThrow(/line 2/);
  });
  it("says where it is wrong", () => expect(() => draw(viz, "digraph {\n a -> }")).toThrow(/^line 2/));
});

describe("placed by hand", () => {
  const dot = readFileSync("examples/placed.fmc.dot", "utf8");
  it("keeps the places and sizes, and runs no line through a node", () => {
    const { graph, routes } = draw(viz, dot);
    expect(graph.nodes.find((n) => n.name === "shop")).toMatchObject({ x: 340, y: 70, w: 120, h: 50 });
    expect(graph.clusters.find((c) => c.name === "cluster_back")).toMatchObject({ x0: 0, y0: 220, x1: 500, y1: 460 });
    for (const { edge, points } of routes) {
      for (const other of graph.nodes.filter((n) => n !== edge.tail && n !== edge.head && n.kind !== "channel")) {
        points.slice(1).forEach(([x, y], i) => {
          const [px, py] = points[i]!;
          const hit = Math.max(x, px) > other.x - other.w / 2 && Math.min(x, px) < other.x + other.w / 2 && Math.max(y, py) > other.y - other.h / 2 && Math.min(y, py) < other.y + other.h / 2;
          expect(hit, `${edge.tail.name} to ${edge.head.name} through ${other.name}`).toBe(false);
        });
      }
    }
  });
  it("draws a frame without a place around what is in it", () => {
    const { graph } = draw(viz, 'digraph { subgraph cluster_a { fmc=agent; a [at="100,100,80,40"]; b [at="300,100,80,40"] } }');
    expect(graph.clusters[0]!.x1 - graph.clusters[0]!.x0).toBe(304);
  });
  it("says what is missing or no place", () => {
    expect(() => draw(viz, 'digraph { a [at="1,2"]; b }')).toThrow("Missing on b");
    expect(() => draw(viz, 'digraph { a [at="here"] }')).toThrow("is no place");
    expect(() => draw(viz, 'digraph { a [at="1,2,1e99,5"] }')).toThrow("is no place");
  });
});

describe("the look", () => {
  const dot = "digraph { subgraph cluster_z { tint=green; label=Z; subgraph cluster_a { fmc=agent; label=A; x } } }";
  it("tints a zone, not the agents in it, and takes known tints only", () => {
    expect(count(draw(viz, dot).svg, /fmc-tint-green/g)).toBe(1);
    expect(() => draw(viz, 'digraph { x [tint="red; }"] }')).toThrow();
  });
  it("saves pictures light, dark, or as the reader's device is", () => {
    const { svg } = draw(viz, dot);
    const paper = (theme: "light" | "dark" | "auto") => standalone(svg, PLAIN, "", theme);
    expect(paper("light")).toContain(".fmc-paper { fill: #ffffff; }");
    expect(paper("light")).not.toContain("@media");
    expect(paper("dark")).not.toContain("#ffffff");
    expect(paper("auto")).toContain("prefers-color-scheme: dark");
    expect(paper("auto")).not.toContain("var(");
  });
  it("takes the diagram's font first, and nothing that is no font name", () => {
    expect(fontsOf({ ...PLAIN, font: "Helvetica, sans-serif" }, "Adobe Clean").text).toEqual(["'Adobe Clean'", "'Helvetica'", "sans-serif"]);
    expect(fontsOf({ ...PLAIN, font: "x'; } body { color: red" }, "").text).toEqual([]);
  });
  it("makes nodes as wide as the font needs", () => {
    const width = (wide: number) => node("Reservations", draw(viz, "digraph { Reservations }", { measure: (text, size) => text.length * size * wide })).w;
    expect(width(1)).toBeGreaterThan(width(0.5));
  });
});

it("doesn't take a part of an agent, or a frame named for a whole chain, for a mistake", () => {
  const { problems } = draw(viz, 'digraph { subgraph cluster_a { fmc=agent; label="A"; desk; idle } clerk -> c -> desk [dir=none, lhead=cluster_a]; c [fmc=channel, label="asks"] }');
  expect(problems).toEqual([]);
});

it("bridges a crossing, but no corner, no end, and nothing beyond the line", () => {
  const level: [number, number][] = [[0, 50], [200, 50]];
  const steep = (x: number, y0 = 0): [number, number][] => [[x, y0], [x, 100]];
  expect(bridgesOf([level, steep(100)])[0]![0]).toEqual([100]);
  expect(bridgesOf([level, steep(300)])[0]![0]).toEqual([]);
  expect(bridgesOf([level, steep(3)])[0]![0]).toEqual([]);
  expect(bridgesOf([level, steep(100, 50)])[0]![0]).toEqual([]);
});
it("curves the two arcs of a modifying access away from each other, side by side too", () => {
  for (const rank of ["", "{ rank=same; a; s }"]) {
    const { svg } = draw(viz, `digraph { a -> s [dir=both]; s [fmc=storage]; ${rank} }`);
    expect(new Set(svg.match(/class="fmc-edge" d="M[^"]* C[^"]*"/g)).size).toBe(2);
  }
});
it("writes the names of zones large, beside them, in one size", () => {
  const { svg, width } = draw(viz, readFileSync("examples/placed.fmc.dot", "utf8"));
  const sizes = [...svg.matchAll(/class="fmc-zone fmc-zone-\w+"[^>]*font-size="([\d.]+)"[^>]*>(\w+)</g)];
  expect(sizes.map((m) => m[2])).toEqual(["SHOP", "STOCK"]);
  expect(new Set(sizes.map((m) => m[1])).size).toBe(1);
  expect(width).toBeGreaterThan(520);
});
