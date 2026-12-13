import { createButtonMonitor, quadSamples, stepButtonMonitor } from "./button-detect";
import { makeGray } from "./gray";

const quadA = [{ x: 20, y: 20 }, { x: 60, y: 20 }, { x: 60, y: 50 }, { x: 20, y: 50 }];
const quadB = [{ x: 100, y: 20 }, { x: 140, y: 20 }, { x: 140, y: 50 }, { x: 100, y: 50 }];

function frame(covered: ("a" | "b")[]) {
  const g = makeGray(200, 100);
  g.data.fill(150);
  for (const c of covered) {
    const q = c === "a" ? quadA : quadB;
    for (let y = q[0].y; y < q[2].y; y++) for (let x = q[0].x; x < q[1].x; x++) g.data[y * 200 + x] = 40;
  }
  return g;
}

function monitor() {
  return createButtonMonitor([
    { id: "a", samples: quadSamples(quadA) },
    { id: "b", samples: quadSamples(quadB) },
  ]);
}

describe("button monitor", () => {
  it("fires once after a 1 s dwell and not before", () => {
    const m = monitor();
    stepButtonMonitor(m, frame([]), 0);
    const fired: string[] = [];
    for (let t = 100; t <= 900; t += 100) fired.push(...stepButtonMonitor(m, frame(["a"]), t).fired);
    expect(fired).toEqual([]);
    for (let t = 1000; t <= 2000; t += 100) fired.push(...stepButtonMonitor(m, frame(["a"]), t).fired);
    expect(fired).toEqual(["a"]);
  });

  it("ignores a brief pass over a button", () => {
    const m = monitor();
    stepButtonMonitor(m, frame([]), 0);
    const fired: string[] = [];
    for (let t = 100; t <= 600; t += 100) fired.push(...stepButtonMonitor(m, frame(["a"]), t).fired);
    for (let t = 700; t <= 3000; t += 100) fired.push(...stepButtonMonitor(m, frame([]), t).fired);
    expect(fired).toEqual([]);
  });

  it("ignores an arm covering two buttons", () => {
    const m = monitor();
    stepButtonMonitor(m, frame([]), 0);
    const fired: string[] = [];
    for (let t = 100; t <= 3000; t += 100) fired.push(...stepButtonMonitor(m, frame(["a", "b"]), t).fired);
    expect(fired).toEqual([]);
  });

  it("re-arms after the hand is removed", () => {
    const m = monitor();
    stepButtonMonitor(m, frame([]), 0);
    const fired: string[] = [];
    let t = 0;
    for (const c of [["a"], [], ["a"]] as ("a" | "b")[][]) {
      for (let i = 0; i < 15; i++) {
        t += 100;
        fired.push(...stepButtonMonitor(m, frame(c), t).fired);
      }
    }
    expect(fired).toEqual(["a", "a"]);
  });
});
