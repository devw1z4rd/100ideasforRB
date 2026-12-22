import test from "node:test"
import assert from "node:assert/strict"
import { snapshot } from "../pb_hooks/lib/sourceStatus.js"

test("distinguishes stale observations, missing feeds and an empty but current fire snapshot", () => {
  const app = { findRecordsByFilter(name, filter) {
    if (name === "air_readings") assert.equal(filter, "is_forecast = false")
    if (name === "river_levels") throw new Error("internal")
    if (name === "radiation_latest") return []
    return [{ getString: () => "2026-12-22 12:00:00.000Z" }]
  }}
  const report = snapshot(app, () => ({ fetchedAt: "2026-12-22T14:00:00Z", sites: [] }), Date.parse("2026-12-22T15:00Z"))
  const feeds = Object.fromEntries(report.feeds.map(x => [x.id, x]))
  assert.equal(feeds.wind.ok, false)
  assert.ok(feeds.wind.at)
  assert.equal(feeds.air.ok, true)
  assert.equal(feeds.rivers.at, null)
  assert.equal(feeds.radiation.at, null)
  assert.equal(feeds.fires.ok, true)
  assert.ok(!JSON.stringify(report).includes("internal"))
})
