import type { WindSite } from "@/api/mapLayers"

export type Vector = { x: number; y: number }

// Meteorological degrees describe the origin. Screen y increases southward.
export function windVector({ speed, direction }: Pick<WindSite, "speed" | "direction">): Vector {
  const a = (direction * Math.PI) / 180
  return { x: -speed * Math.sin(a), y: speed * Math.cos(a) }
}

export function interpolateWind(
  points: readonly (Vector & { velocity: Vector })[],
  x: number,
  y: number,
): Vector {
  let total = 0,
    u = 0,
    v = 0
  for (const p of points) {
    const distance = (x - p.x) ** 2 + (y - p.y) ** 2
    if (distance === 0) return p.velocity
    const w = 1 / distance
    total += w
    u += w * p.velocity.x
    v += w * p.velocity.y
  }
  return total ? { x: u / total, y: v / total } : { x: 0, y: 0 }
}
