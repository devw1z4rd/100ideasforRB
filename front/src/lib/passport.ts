import { inGeometry, type PolygonGeometry } from "./geo"
import { addDays } from "./airStats"
import { AQI_SCALE, aqiCategory } from "./aqi"

export function districtSlug(name: string) {
  if (name === "Гомельский") return "gomel"
  if (name === "г. Гомель") return "gomel-city"
  return name.toLowerCase()
}

export type AirDay = { day: string; aqi?: number; pm?: number }

export function airSummary(rows: AirDay[], end: string) {
  const start = addDays(end, -29)
  const previous = addDays(start, -30)
  const first = addDays(end, -364)
  const valid = rows.filter((r) => r.day <= end && r.day >= first)
  const counts = new Map(AQI_SCALE.map((c) => [c.level, 0]))
  let days = 0
  for (const row of valid) {
    const category = aqiCategory(row.aqi)
    if (!category) continue
    counts.set(category.level, (counts.get(category.level) ?? 0) + 1)
    days++
  }
  const mean = (from: string, to: string) => {
    const values = valid.flatMap((r) =>
      r.day >= from && r.day <= to && r.pm != null && Number.isFinite(r.pm) && r.pm >= 0 ? [r.pm] : [],
    )
    return values.length === 30 ? values.reduce((a, b) => a + b, 0) / 30 : null
  }
  return {
    days,
    counts,
    good: counts.get("good") ?? 0,
    current: mean(start, end),
    previous: mean(previous, addDays(start, -1)),
  }
}

// Include reserves that cross a boundary even when their label falls in another district.
export function intersects(a: PolygonGeometry, b: PolygonGeometry) {
  const rings = (g: PolygonGeometry) => (g.type === "Polygon" ? g.coordinates : g.coordinates.flat())
  const left = rings(a),
    right = rings(b)
  const side = (p: number[], q: number[], r: number[]) =>
    (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
  if (left.some((r) => inGeometry(r[0][0], r[0][1], b)) || right.some((r) => inGeometry(r[0][0], r[0][1], a)))
    return true
  for (const x of left)
    for (const y of right) {
      for (let i = 1; i < x.length; i++)
        for (let j = 1; j < y.length; j++) {
          const p = x[i - 1],
            q = x[i],
            r = y[j - 1],
            s = y[j]
          if (side(p, q, r) * side(p, q, s) < 0 && side(r, s, p) * side(r, s, q) < 0) return true
        }
    }
  return false
}
