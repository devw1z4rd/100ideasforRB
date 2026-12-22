import { afterEach, describe, expect, it, vi } from "vitest"
import type { FireDays } from "@/api/timeline"
import type { RiverPost } from "./rivers"
import { framesFor, validPeriod } from "./timeline"

const range = { from: "2024-02-28", to: "2024-03-01" }
const districts = new Map([
  ["city", "gomel"],
  ["suburbs", "gomel"],
  ["other", "mozyr"],
])

describe("daily map", () => {
  it("accepts exactly 90 inclusive days across leap day", () => {
    const end = "2024-04-01"
    expect(validPeriod({ from: "2024-01-01", to: "2024-03-30" }, end)).toBe(true)
    expect(validPeriod({ from: "2024-01-01", to: "2024-03-31" }, end)).toBe(false)
  })

  it("rejects dates before the archive, reversed dates and incomplete future days", () => {
    expect(validPeriod({ ...range, from: "2019-12-31" }, range.to)).toBe(false)
    expect(validPeriod({ from: range.to, to: range.from }, range.to)).toBe(false)
    expect(validPeriod(range, "2024-02-29")).toBe(false)
    expect(validPeriod({ from: range.to, to: range.to }, range.to)).toBe(true)
  })

  const row = {
    point: "gomel",
    day: range.from,
    aqi_max: 151,
    pm2_5_avg: 15,
    pm10_avg: 46,
    no2_avg: 51,
    so2_avg: 0,
  }

  it("keeps missing days empty and excludes out-of-range observations", () => {
    const frames = framesFor(
      range,
      "aqi",
      [{ ...row, day: "2024-02-27" }, row, { ...row, day: range.to, aqi_max: 0 }],
      undefined,
      undefined,
      districts,
    )
    expect(frames.map((f) => f.day)).toEqual([range.from, "2024-02-29", range.to])
    expect(frames[0].values.get("gomel")).toEqual({ value: 151, tone: "unhealthy" })
    expect(frames[1].values.size).toBe(0)
    expect(frames[2].values.get("gomel")).toEqual({ value: 0, tone: "good" })
  })

  it.each([
    ["pm2_5", 15, "good"],
    ["pm10", 46, "moderate"],
    ["no2", 51, "unhealthy"],
    ["so2", 0, "good"],
  ] as const)("uses the %s average and its own threshold", (metric, value, tone) => {
    const [frame] = framesFor(range, metric, [row], undefined, undefined, districts)
    expect(frame.values.get("gomel")).toEqual({ value, tone })
  })

  it("matches river readings by post, preserving negative changes and station-specific thresholds", () => {
    const post: RiverPost = {
      id: "a",
      code: 1,
      river: "Сож",
      name: "Гомель",
      district: "",
      lat: 52,
      lon: 31,
      low_level: 10,
      flood_level: 80,
      danger_level: 100,
    }
    const levels = ["a", "b", "unknown"].map((post) => ({ day: range.from, post, level: 101, change: -3 }))
    const [frame] = framesFor(range, "water", undefined, levels, undefined, districts, [
      post,
      { ...post, id: "b", danger_level: 120 },
    ])
    expect(frame.values.size).toBe(2)
    expect(frame.values.get("a")).toEqual({ value: 101, change: -3, tone: "unhealthy" })
    expect(frame.values.get("b")?.tone).toBe("usg")
  })
})

describe("fire timeline", () => {
  afterEach(() => vi.useRealTimers())
  function fires(days: FireDays["days"], coverage: FireDays["coverage"]) {
    vi.useFakeTimers()
    vi.setSystemTime(new Date("2024-03-02T00:00:00Z"))
    return framesFor(
      range,
      "fires",
      undefined,
      undefined,
      { last: null, total: days.reduce((sum, d) => sum + d.count, 0), coverage, days },
      districts,
    )
  }

  it("distinguishes a complete day without detections from a one-minute coverage gap", () => {
    const [first, leap, last] = fires(
      [],
      [
        { from: "2024-02-27T21:00:00Z", to: "2024-02-28T21:00:00Z", feed: "archive" },
        { from: "2024-02-28T21:01:00Z", to: "2024-03-01T21:00:00Z", feed: "live" },
      ],
    )
    expect(first.values.get("mozyr")).toEqual({ value: 0, tone: "good" })
    expect(leap.partial).toBe(true)
    expect(leap.values.size).toBe(0)
    expect(last.partial).toBe(false)
    expect(last.values.size).toBe(2)
  })

  it("sums city and district counts on one marker without inventing zeros elsewhere", () => {
    const [first, second] = fires(
      [
        { day: range.from, district: "city", count: 6 },
        { day: range.from, district: "suburbs", count: 4 },
        { day: range.from, district: "unknown", count: 25 },
        { day: "2024-02-29", district: "city", count: 1 },
      ],
      [],
    )
    expect(first.partial).toBe(true)
    expect([...first.values]).toEqual([["gomel", { value: 10, tone: "unhealthy" }]])
    expect(second.values.get("gomel")).toEqual({ value: 1, tone: "moderate" })
  })
})
