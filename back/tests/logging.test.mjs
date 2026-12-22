import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import { runInNewContext } from "node:vm"

const source = readFileSync(new URL("../pb_hooks/logging.pb.js", import.meta.url), "utf8")
let bootstrap, route
runInNewContext(source, {
  onBootstrap: fn => { bootstrap = fn },
  routerUse: fn => { route = fn },
  $apis: { skipSuccessActivityLog: () => ({ func: () => "errors only" }) },
})

test("log detail limit respects a stricter existing setting", () => {
  for (const [initial, expected] of [[0, 4096], [8192, 4096], [2048, 2048]]) {
    const logs = { maxDataSize: initial }
    bootstrap({ next() {}, app: { settings: () => ({ logs }) } })
    assert.equal(logs.maxDataSize, expected)
  }
})

test("only routine public reads skip the success log", () => {
  const request = (path, method = "GET", auth = null) =>
    route({ auth, request: { url: { path }, method }, next: () => "all" })
  const records = "/api/collections/air_readings/records"
  assert.equal(request(records), "errors only")
  assert.equal(request("/api/eco/sources/status"), "errors only")
  assert.equal(request(records, "GET", {}), "all")
  assert.equal(request(records, "POST"), "all")
  assert.equal(request("/api/collections/reports/records"), "all")
})
