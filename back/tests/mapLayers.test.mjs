import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { parseWind } from "../pb_hooks/lib/mapLayers.js"
import { inGeometry } from "../pb_hooks/lib/geo.js"

const read = file => JSON.parse(readFileSync(new URL("../seed/" + file, import.meta.url), "utf8"))
const row = { current: { time: 1797555600, wind_speed_10m: 0, wind_direction_10m: 0 },
  current_units: { wind_speed_10m: "m/s", wind_direction_10m: "°" } }

test("wind keeps calm sites and rejects partial, mixed-time and wrong-unit snapshots", () => {
  const points = [{id:"a"}, {id:"b"}]
  const {data} = parseWind(points, [row,row])
  assert.equal(data[1].speed,0)
  assert.equal(data[1].id,"b")
  assert.throws(() => parseWind(points,[row]))
  assert.throws(() => parseWind(points,[row,{...row,current:{...row.current,time:1}}]))
  assert.throws(() => parseWind(points,[row,{...row,current_units:{wind_speed_10m:"km/h"}}]))
  assert.throws(() => parseWind(points,[row,{...row,current:{...row.current,wind_speed_10m:null}}]))
})

test("protected area labels fall inside the extracted polygons", () => {
  for (const area of read("protected.json")) {
    assert.ok(inGeometry(area.lon, area.lat, area.geometry), area.name)
    assert.match(area.id,/^\d+$/)
  }
})

test("Cs-137 samples use Bragin district locations and consistent summary statistics", () => {
  const district = read("districts.geojson").features.find(f => f.properties.name === "Брагинский")
  for (const site of read("cesium.json")) {
    const {samples:n,min,max,mean} = site
    assert.ok(inGeometry(site.lon, site.lat, district.geometry), site.name)
    assert.ok(n > 1 && min <= mean && mean <= max)
    assert.ok((n-1)*min+max <= n*(mean+1) && (n-1)*max+min >= n*(mean-1))
  }
})
