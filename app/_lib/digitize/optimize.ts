/**
 * Nelder–Mead simplex minimisation. Small, derivative-free and robust enough
 * for the 1–2 parameter lens fits used here.
 */
export function nelderMead(
  f: (x: number[]) => number,
  start: number[],
  {
    step = 0.05,
    maxIterations = 400,
    tolerance = 1e-12,
  }: {
    step?: number | number[];
    maxIterations?: number;
    tolerance?: number;
  } = {},
): { x: number[]; value: number } {
  const n = start.length;
  const steps = Array.isArray(step) ? step : start.map(() => step);
  let simplex: { x: number[]; v: number }[] = [{ x: start, v: f(start) }];
  for (let i = 0; i < n; i++) {
    const x = start.slice();
    x[i] += steps[i];
    simplex.push({ x, v: f(x) });
  }
  for (let it = 0; it < maxIterations; it++) {
    simplex.sort((a, b) => a.v - b.v);
    const best = simplex[0];
    const worst = simplex[n];
    if (Math.abs(worst.v - best.v) <= tolerance * (Math.abs(best.v) + 1e-30)) {
      break;
    }
    const centroid = new Array(n).fill(0);
    for (let i = 0; i < n; i++) {
      for (let d = 0; d < n; d++) centroid[d] += simplex[i].x[d] / n;
    }
    const along = (t: number) =>
      centroid.map((c, d) => c + t * (worst.x[d] - c));
    const reflected = along(-1);
    const rv = f(reflected);
    if (rv < best.v) {
      const expanded = along(-2);
      const ev = f(expanded);
      simplex[n] = ev < rv ? { x: expanded, v: ev } : { x: reflected, v: rv };
    } else if (rv < simplex[n - 1].v) {
      simplex[n] = { x: reflected, v: rv };
    } else {
      const contracted = rv < worst.v ? along(-0.5) : along(0.5);
      const cv = f(contracted);
      if (cv < Math.min(rv, worst.v)) {
        simplex[n] = { x: contracted, v: cv };
      } else {
        simplex = simplex.map((p, i) => {
          if (i === 0) return p;
          const x = p.x.map((v, d) => best.x[d] + 0.5 * (v - best.x[d]));
          return { x, v: f(x) };
        });
      }
    }
  }
  simplex.sort((a, b) => a.v - b.v);
  return { x: simplex[0].x, value: simplex[0].v };
}
