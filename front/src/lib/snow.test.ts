import { expect, it } from "vitest"
import { snowSeason } from "./snow"

it.each([
  ["2026-11-30T20:59:59Z", false],
  ["2026-11-30T21:00:00Z", true],
  ["2027-01-31T20:59:59Z", true],
  ["2027-01-31T21:00:00Z", false],
] as const)("uses the Minsk winter calendar at %s", (instant, expected) => {
  expect(snowSeason(new Date(instant))).toBe(expected)
})
