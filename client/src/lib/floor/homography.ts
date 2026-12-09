/**
 * CSS matrix3d that maps a w x h box (origin top-left, transform-origin 0 0) onto a projected quad: tl, tr, br, bl in
 * page pixels. Used by the v9 floor to lay the HTML side lanes onto the side-wall screens. Pure.
 */
export interface Pt { x: number; y: number }
function solve(A: number[][], b: number[]): number[] | null {
  const n = b.length, M = A.map((r, i) => [...r, b[i]])
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r
    if (Math.abs(M[p][c]) < 1e-12) return null
    ;[M[c], M[p]] = [M[p], M[c]]
    for (let r = 0; r < n; r++) { if (r === c) continue; const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k] }
  }
  return M.map((r, i) => r[n] / r[i])
}
/** The 3x3 homography H (row-major, h33 = 1) with H·(u, v, 1) ~ (x, y, 1) for the box corners onto tl, tr, br, bl. */
export function homography(w: number, h: number, q: [Pt, Pt, Pt, Pt]): number[] | null {
  const src = [[0, 0], [w, 0], [w, h], [0, h]], A: number[][] = [], b: number[] = []
  src.forEach(([u, v], i) => {
    const { x, y } = q[i]
    A.push([u, v, 1, 0, 0, 0, -u * x, -v * x]); b.push(x)
    A.push([0, 0, 0, u, v, 1, -u * y, -v * y]); b.push(y)
  })
  const s = solve(A, b)
  return s ? [...s, 1] : null
}
export function quadMatrix3d(w: number, h: number, q: [Pt, Pt, Pt, Pt]): string | null {
  const H = homography(w, h, q)
  if (!H || H.some((v) => !Number.isFinite(v))) return null
  const [a, b, c, d, e, f, g, k, i] = H
  // column-major 4x4: x' = a u + b v + c, y' = d u + e v + f, w' = g u + k v + i
  const m = [a, d, 0, g, b, e, 0, k, 0, 0, 1, 0, c, f, 0, i]
  return `matrix3d(${m.map((v) => +v.toFixed(9)).join(',')})`
}
