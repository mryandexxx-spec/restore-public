export const ISO_X = 0.72;
export const ISO_Y = 0.36;
export function project(x: number, y: number): { x: number; y: number } {
  return { x: (x - y) * ISO_X, y: (x + y) * ISO_Y };
}
