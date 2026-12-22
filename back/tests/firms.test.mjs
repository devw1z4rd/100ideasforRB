import assert from "node:assert/strict"
import { test } from "node:test"
import { parseFirms } from "../pb_hooks/lib/firms.js"

const header =
  "latitude,longitude,bright_ti4,scan,track,acq_date,acq_time,satellite,confidence,version,bright_ti5,frp,daynight"
const now = Date.parse("2026-12-22T01:00Z")
const row = "52.4,31,332.55,0.4,0.37,2026-12-22,0047,N20,nominal,2.0NRT,275.57,6.54,N"
const parse = (...rows) =>
  parseFirms([header, ...rows].join("\r\n"), "N20", now, (x, y) =>
    x === 31 && y === 52.4 ? "district" : undefined,
  )

test("FIRMS uses UTC minutes, filters to the region and deduplicates per overpass", () => {
  const points = parse(
    row,
    row,
    row.replace("0047", "0050"),
    row.replace("52.4", "52.6"),
    row.replace("52.4", "40"),
  )
  assert.equal(points.length, 2)
  assert.equal(points[0].at, "2026-12-22T00:47:00.000Z")
  assert.equal(points[0].district, "district")
  assert.equal(points[0].frp, 6.54)
  assert.notEqual(points[0].id, points[1].id)
})

test("FIRMS distinguishes zero local detections from missing or stale coverage", () => {
  assert.deepEqual(parse(row.replace("52.4", "40"), row.replace("12-22", "12-14")), [])
  assert.throws(() => parse(), /stale/)
  assert.throws(() => parse(row.replace("12-22", "12-19")), /stale/)
  assert.throws(() => parseFirms("<html>error</html>", "N20", now, () => ""), /header/)
  for (const bad of [
    row.replace("0047", "2413"),
    row.replace("0047", "0101"),
    row.replace("N20", "N21"),
    row.replace("nominal", "unknown"),
    row.replace("52.4", "NaN"),
  ])
    assert.throws(() => parse(bad))
})

import { range } from "../pb_hooks/lib/fireHistory.js"
test("archive accepts standard confidence codes and checks year", () => {
  const csv = header + "\n" + row.replace("2026", "2020").replace("nominal", "n")
  const load = (year) => parseFirms(csv, "N20", now, () => "district", year)
  assert.equal(load(2020)[0].confidence, "nominal")
  assert.throws(() => load(2021), /wrong archive year/)
})
test("history uses inclusive Minsk days and rejects invalid intervals", () => {
  assert.deepEqual(range("2024-02-29", "2024-02-29", now), {
    start: "2024-02-28 21:00:00.000Z",
    end: "2024-02-29 21:00:00.000Z",
  })
  for (const date of ["2024-02-30", "2019-12-31", "2027-01-01", ""])
    assert.equal(range(date, date, now), null)
  assert.equal(range("2023-02-01", "2023-01-01", now), null)
})
