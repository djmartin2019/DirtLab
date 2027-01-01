// Vectors { x, y, z } and rotations { x, y, z, w }, as Rapier gives them.
export const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
export const cross = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
export const rotate = (q, v) => {
  const t = cross(q, v), u = cross(q, t);
  return { x: v.x + 2 * (q.w * t.x + u.x), y: v.y + 2 * (q.w * t.y + u.y), z: v.z + 2 * (q.w * t.z + u.z) };
};
export const undo = q => ({ x: -q.x, y: -q.y, z: -q.z, w: q.w });
