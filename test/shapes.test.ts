import { readdirSync, readFileSync } from "node:fs";
import { instance, type Viz } from "@viz-js/viz";
import { beforeAll, expect, it } from "vitest";
import { draw } from "@/lib/draw";
import { measureBySigns, shownOf, shownSchema } from "@/lib/shapes";

let viz: Viz;
beforeAll(async () => { viz = await instance(); });
const shown = (dot: string) => shownOf(draw(viz, dot));
const count = (svg: string, what: RegExp) => (svg.match(what) ?? []).length;

for (const file of readdirSync("examples")) {
  it(`gives all of ${file}, in order, with parts that are there`, () => {
    const drawn = draw(viz, readFileSync(`examples/${file}`, "utf8"));
    const { shapes, parts, box } = shownSchema.parse(shownOf(drawn));
    expect(shapes.filter((s) => s.kind === "text")).toHaveLength(count(drawn.svg, /<text /g));
    expect(shapes.filter((s) => s.kind !== "text")).toHaveLength(count(drawn.svg, /<(rect|circle|path) /g));
    for (const shape of shapes) expect(shape.part === null || parts[shape.part] !== undefined).toBe(true);
    for (const { kind, points, box: [x, y, w, h] } of parts) {
      expect(points !== null).toBe(kind === "line");
      expect(x >= box[0] && y >= box[1] && x + w <= box[0] + box[2] && y + h <= box[1] + box[3]).toBe(true);
    }
  });
}
it("resolves every look, and names parts as notes do", () => {
  const { shapes, parts } = shown(`digraph {
    subgraph cluster_z { tint=green; label="ZONE"; subgraph cluster_g { fmc=group; label="In"; x [label="A \`b\` <c> & \\"d\\""] } }
    subgraph cluster_s { fmc=storage; dashed=true; label="S"; y [fmc=storage] }
    x -> y [style=dashed];
  }`);
  const of = (kind: string, id: string) => shapes.filter((s) => s.part !== null && parts[s.part]!.kind === kind && parts[s.part]!.id === id);
  expect(of("frame", "cluster_z")).toEqual([expect.objectContaining({ kind: "rect", fill: "tint-green", stroke: null }), expect.objectContaining({ kind: "text", weight: 700, fill: "name-green" })]);
  expect(of("frame", "cluster_g")[0]).toMatchObject({ fill: "area2", stroke: null });
  expect(of("frame", "cluster_s")[0]).toMatchObject({ fill: "paper", stroke: "ink", width: 2, dash: [8, 5] });
  const text = of("node", "x").find((s) => s.kind === "text")!;
  expect((text as { lines: { text: string; code: boolean }[][] }).lines.flat().map((run) => run.text).join("|")).toBe('A |b| <c> & "d"');
  expect(shapes.find((s) => s.part !== null && parts[s.part]!.kind === "line")).toMatchObject({ dash: [3, 3], stroke: "ink", fill: null });
  expect(parts.find((p) => p.kind === "line")!.on).toMatch(/^line from “A b <c> & "d"” to “y”$/);
});
it("measures by the signs it is given, and guesses the others", () => {
  const measure = measureBySigns({ text: { a: 1, "👩‍👩‍👧": 2 }, bold: { a: 3 }, code: { a: 0.5 } });
  expect([measure("aa", 10, false, false), measure("a", 10, false, true), measure("a", 10, true, false), measure("👩‍👩‍👧", 10, false, false)]).toEqual([20, 30, 5, 20]);
  expect(measure("m", 10, false, false)).toBeGreaterThan(0);
});
it("gives a bowed line the points and the box of its curve, not of the straight line between its ends", () => {
  for (const rank of ["", "{ rank=same; a; s }"]) {
    const { shapes, parts } = shown(`digraph { a -> s [dir=both]; s [fmc=storage]; ${rank} }`);
    const curves = shapes.filter((s) => s.kind === "path" && s.d.includes("C"));
    expect(curves).toHaveLength(2);
    for (const curve of curves) {
      const [p, c1, c2, q] = [...(curve as { d: string }).d.matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])] as const);
      const { points, box: [x, y, w, h] } = parts[curve.part!]!;
      for (let t = 0; t <= 1; t += 0.05) {
        const [cx, cy] = [0, 1].map((k) => (1 - t) ** 3 * p![k]! + 3 * (1 - t) ** 2 * t * c1![k]! + 3 * (1 - t) * t ** 2 * c2![k]! + t ** 3 * q![k]!) as [number, number];
        const away = Math.min(...points!.slice(1).map(([bx, by], i) => {
          const [ax, ay] = points![i]!;
          const along = Math.max(0, Math.min(1, ((cx - ax) * (bx - ax) + (cy - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)));
          return Math.hypot(cx - ax - along * (bx - ax), cy - ay - along * (by - ay));
        }));
        expect(away).toBeLessThan(0.2);
        expect(cx > x - 0.2 && cx < x + w + 0.2 && cy > y - 0.2 && cy < y + h + 0.2).toBe(true);
      }
    }
  }
});
