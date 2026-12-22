import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { runInNewContext } from "node:vm"
import { handle } from "../pb_hooks/lib/fireHistory.js"

const district = "a".repeat(15)
const other = "b".repeat(15)

function request(params, app) {
  return {
    app,
    request: {
      url: { query: () => new URLSearchParams({ from: "2024-02-29", to: "2024-02-29", ...params }) },
    },
    response: { header: () => new Map() },
    json: (status, data) => ({ status, data }),
  }
}

test("daily fire requests reject a district or a 91st inclusive day before querying", () => {
  for (const params of [{ district }, { from: "2024-01-01", to: "2024-03-31" }]) {
    assert.deepEqual(handle(request({ daily: "1", ...params })), {
      status: 400,
      data: { error: "invalid_daily_range" },
    })
  }
})

test("invalid district identifiers are rejected before querying", () => {
  for (const id of ["short", "A".repeat(15), "a".repeat(14) + "-"]) {
    assert.equal(handle(request({ district: id })).status, 400)
  }
})

// Older supported Node releases lack node:sqlite. CI runs all cases on Node 24.
const { DatabaseSync } = await import("node:sqlite").catch((error) => {
  if (error.code !== "ERR_UNKNOWN_BUILTIN_MODULE") throw error
  return {}
})
const source = readFileSync(new URL("../pb_hooks/lib/fireHistory.js", import.meta.url), "utf8")

function historyTest(name, check) {
  test(name, { skip: !DatabaseSync && "Requires node:sqlite" }, (t) => {
    const db = new DatabaseSync(":memory:")
    t.after(() => db.close())
    db.exec(
      "CREATE TABLE fire_detections(id, observed_at, satellite, lat, lon, district, confidence, has_frp, frp);" +
        "CREATE TABLE fire_coverage(since,until,feed)",
    )
    const insert = db.prepare("INSERT INTO fire_detections VALUES(?,?,'N20',52.4,31,?,'nominal',?,0)")
    const add = (id, at, area = district, measured = 0) => insert.run(id, at, area, measured)

    // Adapt PocketBase's binding syntax only. SQLite executes the production queries.
    const app = {
      db: () => ({
        newQuery: (sql) => ({
          bind: (params) => ({
            all(rows) {
              const stmt = db.prepare(sql.replace(/\{:(\w+)\}/g, ":$1"))
              rows.push(...stmt.all(params))
            },
          }),
        }),
      }),
    }
    const module = { exports: {} }
    runInNewContext(source, { module, arrayOf: () => [], DynamicModel: class {}, JSON })
    const get = (params) => {
      const result = module.exports.handle(request(params, app))
      assert.equal(result.status, 200)
      return result.data
    }
    check({ db, add, get })
  })
}

historyTest("a Minsk day includes the start but excludes the next midnight", ({ add, get }) => {
  add("before", "2024-02-28 20:59:59.999Z")
  add("start", "2024-02-28 21:00:00.000Z")
  add("end", "2024-02-29 20:59:59.999Z")
  add("after", "2024-02-29 21:00:00.000Z")
  const data = get({ daily: "1" })
  assert.equal(data.total, 2)
  assert.deepEqual(data.days, [{ day: "2024-02-29", district, count: 2 }])
  assert.equal(data.last.id, "after")
})

historyTest("90-day history groups by local calendar day and district", ({ add, get }) => {
  add("1", "2024-02-29 20:59:59.000Z")
  add("2", "2024-02-29 21:00:00.000Z")
  add("3", "2024-02-29 21:00:00.000Z", other)
  const data = get({ daily: "1", from: "2024-01-01", to: "2024-03-30" })
  assert.deepEqual(data.days, [
    { day: "2024-02-29", district, count: 1 },
    { day: "2024-03-01", district, count: 1 },
    { day: "2024-03-01", district: other, count: 1 },
  ])
})

historyTest("summary scopes both total and last detection to the requested district", ({ add, get }) => {
  add("1", "2024-02-29 01:00:00.000Z")
  add("2", "2024-02-29 02:00:00.000Z", other)
  const data = get({ district })
  assert.equal(data.total, 1)
  assert.equal(data.last.id, "1")
  assert.equal("sites" in data, false)
  assert.equal(get({ summary: "1" }).total, 2)
})

historyTest("missing fire power remains distinct from a measured zero", ({ add, get }) => {
  add("a", "2024-02-29 04:00:00.000Z")
  add("b", "2024-02-29 04:00:00.000Z", district, 1)
  assert.deepEqual(
    get({}).sites.map((p) => [p.id, p.frp]),
    [
      ["b", 0],
      ["a", null],
    ],
  )
})

historyTest("the marker cap never truncates the grid or district and month totals", ({ add, get }) => {
  for (let i = 0; i < 305; i++) add(String(i), "2024-02-28 21:00:00.000Z", i < 5 ? district : other)
  const data = get({})
  assert.equal(data.sites.length, 300)
  assert.equal(data.total, 305)
  assert.equal(data.grid[0].count, 305)
  assert.deepEqual(data.districts, [
    { key: other, count: 300 },
    { key: district, count: 5 },
  ])
  assert.deepEqual(data.months, [{ key: "2024-02", count: 305 }])
})

historyTest("coverage excludes adjacent intervals even with no detections", ({ db, get }) => {
  const insert = db.prepare("INSERT INTO fire_coverage VALUES(?,?,'live')")
  const start = "2024-02-28 21:00:00.000Z",
    end = "2024-02-29 21:00:00.000Z"
  insert.run("2024-02-27 21:00:00.000Z", start)
  insert.run(start, end)
  insert.run(end, "2024-03-01 21:00:00.000Z")
  const data = get({ daily: "1" })
  assert.deepEqual(data.coverage, [{ from: start, to: end, feed: "live" }])
  assert.equal(data.last, null)
  assert.deepEqual(data.days, [])
})
