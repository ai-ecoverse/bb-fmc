import { readdirSync, readFileSync } from "node:fs";
import { instance, type Viz } from "@viz-js/viz";
import { beforeAll, describe, expect, it } from "vitest";
import { draw } from "@/lib/draw";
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
  it("are all there", () => expect(samples).toHaveLength(6));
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
