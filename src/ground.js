// Height queries that match the drawn terrain triangles exactly. x = metres east, z = metres south of the square's south-west corner (so z <= 0).
export const CELL = 32, N = 33, PACK = 1024;

export function terrainAt(ter, x, z) {
  const u = Math.min(Math.max(x / CELL, 0), N - 1.0001), v = Math.min(Math.max(-z / CELL, 0), N - 1.0001);
  const i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * N + i;
  const h00 = ter[k], h10 = ter[k + 1], h01 = ter[k + N], h11 = ter[k + N + 1];
  return (a >= b ? h00 + a * (h10 - h00) + b * (h11 - h10) : h00 + b * (h01 - h00) + a * (h11 - h01)) / 10;
}
