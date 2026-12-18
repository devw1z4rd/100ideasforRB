import { expect, it } from "vitest"
import { windVector, interpolateWind } from "./wind"

it("converts wind origins into screen directions", () => {
  expect(windVector({ direction: 0, speed: 4 }).y).toBeCloseTo(4)
  expect(windVector({ direction: 90, speed: 4 }).x).toBeCloseTo(-4)
  expect(windVector({ direction: 180, speed: 4 }).y).toBeCloseTo(-4)
  expect(windVector({ direction: 270, speed: 4 }).x).toBeCloseTo(4)
})

it("interpolates vectors across north and preserves the exact site value", () => {
  const pair = [359, 1].map((direction, x) => ({ x, y: 1, velocity: windVector({ direction, speed: 3 }) }))
  expect(interpolateWind(pair, 0.5, 1).y).toBeCloseTo(3)
  expect(interpolateWind(pair, 0.5, 1).x).toBeCloseTo(0)
  expect(interpolateWind(pair, 0, 1)).toEqual(pair[0].velocity)
})
