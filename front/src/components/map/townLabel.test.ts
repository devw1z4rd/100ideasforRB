import { describe, expect, it } from "vitest"
import { placeTownLabel } from "./townLabel"

const bounds = { left: 6, top: 6, right: 369, bottom: 500 }
const size = { width: 60, height: 24 }
const dot = { x: 120, y: 120 }

describe("placeTownLabel", () => {
  it("uses the nearest free side when another town is directly below", () => {
    const neighbor = { left: 116, right: 128, top: 138, bottom: 150 }
    expect(placeTownLabel(dot, size, bounds, [neighbor])).toEqual({ left: 90, top: 78 })
  })

  it("fits a long name near the edge without covering the controls", () => {
    const point = placeTownLabel({ x: 355, y: 492 }, { width: 120, height: 24 }, bounds, [])
    expect(point).not.toBeNull()
    expect(point!.left + 120).toBeLessThanOrEqual(bounds.right)
    expect(point!.top + 24).toBeLessThanOrEqual(bounds.bottom)
  })

  it("hides the label when the town is offscreen or no space is available", () => {
    expect(placeTownLabel({ x: -1, y: 120 }, size, bounds, [])).toBeNull()
    expect(placeTownLabel(dot, size, bounds, [bounds])).toBeNull()
  })
})
