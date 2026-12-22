import { it, expect } from "vitest"
import { annualCounts, coverageDays, detections, nearest, windows } from "./firms"
import type { Detection } from "@/api/firms"

it("uses rolling windows including the exact limit, without future data", () => {
  const now = Date.parse("2026-12-22T02:05Z")
  const sites: Detection[] = [-1, 24, 48, 72, 168, 169].map((h) => ({
    id: String(h),
    at: new Date(now - h * 3600000).toISOString(),
    lat: 52,
    lon: 30,
    district: "x",
    frp: null,
    satellite: "N21",
    confidence: "high",
  }))
  expect(windows.map((h) => detections(sites, h, now).length)).toEqual([1, 2, 3, 4])
})

it("compares distances along the earth and tolerates missing towns", () => {
  const site = { lat: 52, lon: 30 }
  expect(nearest(site, [])).toBeUndefined()
  const near = nearest(site, [
    { lat: 53, lon: 30 },
    { lat: 52, lon: 31 },
  ])
  expect(near?.town.lon).toBe(31)
  expect(near?.km).toBeCloseTo(68.46, 1)
})
it("merges overlapping feeds but preserves gaps", () => {
  const range = { from: "2025-01-01", to: "2025-01-03" }
  const a = { from: "2024-12-31 21:00:00Z", to: "2025-01-02 21:00:00Z", feed: "archive" as const }
  const b = { from: "2025-01-01 21:00:00Z", to: "2025-01-03 21:00:00Z", feed: "live" as const }
  expect(coverageDays([a, b], range)).toEqual({ days: 3, partial: false })
  expect(coverageDays([a, { ...b, from: "2025-01-02 22:00:00Z" }], range)).toEqual({ days: 2, partial: true })
  expect(
    annualCounts([
      { key: "2025-01", count: 5 },
      { key: "2025-12", count: 12 },
      { key: "2026-01", count: 1 },
    ]),
  ).toEqual([
    { key: "2025", count: 17 },
    { key: "2026", count: 1 },
  ])
})
