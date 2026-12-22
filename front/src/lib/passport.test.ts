import { describe, expect, it } from "vitest"
import { airSummary, districtSlug, intersects } from "./passport"
import { addDays } from "./airStats"
import type { PolygonGeometry } from "./geo"

describe("district passports", () => {
  it("keeps the city and the surrounding district separate", () => {
    expect(districtSlug("г. Гомель")).not.toBe(districtSlug("Гомельский"))
  })
  it("excludes missing, future and out-of-period AQI values", () => {
    const end = "2026-01-02"
    const summary = airSummary(
      [50, 51, undefined, -1, 0]
        .map((aqi, i) => ({ day: addDays(end, -i), aqi }))
        .concat([
          { day: addDays(end, -365), aqi: 1 },
          { day: addDays(end, 1), aqi: 3 },
        ]),
      end,
    )
    expect(summary.days).toBe(3)
    expect(summary.good).toBe(2)
  })
  it("compares only complete adjacent windows across New Year", () => {
    const end = "2026-01-14"
    const rows = Array.from({ length: 60 }, (_, i) => ({ day: addDays(end, -i), pm: i < 30 ? 11 : 7 }))
    expect(airSummary(rows, end)).toMatchObject({ current: 11, previous: 7 })
    expect(airSummary(rows.slice(1), end)).toMatchObject({ current: null, previous: 7 })
  })
  it("includes crossing and enclosed reserves but respects enclaves", () => {
    const ring = (x: number, y: number, w: number, h: number) => [
      [x, y],
      [x + w, y],
      [x + w, y + h],
      [x, y + h],
      [x, y],
    ]
    const district: PolygonGeometry = { type: "Polygon", coordinates: [ring(0, 0, 10, 10), ring(3, 3, 4, 4)] }
    const check = (r: number[][]) => intersects(district, { type: "Polygon", coordinates: [r] })
    expect(check(ring(4, 4, 1, 1))).toBe(false)
    expect(check(ring(-2, 1, 15, 1))).toBe(true)
    expect(check(ring(1, 1, 1, 1))).toBe(true)
    expect(check(ring(20, 20, 1, 1))).toBe(false)
  })
})
