// Vectors { x, y, z } and rotations { x, y, z, w }, as Rapier gives them.
export const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
export const cross = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
export const rotate = (q, v) => {
  const t = cross(q, v), u = cross(q, t);
  return { x: v.x + 2 * (q.w * t.x + u.x), y: v.y + 2 * (q.w * t.y + u.y), z: v.z + 2 * (q.w * t.z + u.z) };
};
export const undo = q => ({ x: -q.x, y: -q.y, z: -q.z, w: q.w });
// Where a line enters a box, in metres along it, or null if it misses. e, d: start and direction, one metre long. box: [lowest, highest] for x, y and z.
export function intoBox(e, d, box) {
  let t = 0, out = Infinity;
  for (const [k, [lo, hi]] of Object.entries(box)) {
    if (d[k] === 0) { if (e[k] < lo || e[k] > hi) return null; continue; }
    const a = (lo - e[k]) / d[k], b = (hi - e[k]) / d[k]; t = Math.max(t, Math.min(a, b)); out = Math.min(out, Math.max(a, b));
  }
  return t <= out ? t : null;
}
