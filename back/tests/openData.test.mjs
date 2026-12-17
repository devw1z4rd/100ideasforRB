// Run against a local PocketBase with seeded public records and air history.
import { test } from "node:test";
import assert from "node:assert/strict";

const root = (process.env.PB_URL ?? "http://127.0.0.1:8090") + "/api/v1/";
async function get(path, status = 200) {
  const response = await fetch(root + path);
  assert.equal(response.status, status, path);
  return response.json();
}

test("catalog, city codes and stable public column names", async () => {
  const catalog = await get("datasets");
  assert.deepEqual(
    catalog.datasets.map((set) => set.id),
    ["daily", "hourly", "levels", "quality", "emissions"],
  );
  const cities = await get("cities");
  assert.ok(
    cities.data.some((row) => row.city === "gomel" && row.name === "Гомель"),
  );
  for (const row of cities.data)
    assert.deepEqual(Object.keys(row).sort(), ["city", "lat", "lon", "name"]);
  assert.equal(
    new Set(cities.data.map((row) => row.city)).size,
    cities.data.length,
  );
});

test("daily selection is inclusive, matches CSV and preserves model attribution", async () => {
  const { to } = (await get("datasets")).datasets.find((d) => d.id === "daily");
  const path =
    "air/history?city=gomel&fields=pm10_avg&from=" + to + "&to=" + to;
  const { meta, data } = await get(path);
  assert.equal(data.length, 1);
  assert.equal(data[0].date, to);
  assert.equal(data[0].kind, "model");
  assert.equal(meta.units.pm10_avg, "µg/m³");
  assert.deepEqual(meta.columns, [
    "date",
    "city",
    "name",
    "pm10_avg",
    "source",
    "kind",
  ]);
  assert.deepEqual(Object.keys(data[0]).sort(), [...meta.columns].sort());
  const response = await fetch(root + path + "&format=csv");
  assert.match(response.headers.get("content-type"), /text\/csv/);
  assert.match(response.headers.get("content-disposition"), /attachment/);
  const [header, row] = (await response.text()).trim().split("\r\n");
  assert.equal(header, meta.columns.join(","));
  assert.deepEqual(
    row.split(",").map((x) => x.replaceAll('"', "")),
    meta.columns.map((k) => String(data[0][k])),
  );
});

test("hourly timestamps use UTC within the requested Minsk day and omit forecasts", async () => {
  const { from } = (await get("datasets")).datasets.find(
    (d) => d.id === "hourly",
  );
  const result = await get(
    "air/history?interval=hour&city=gomel&from=" + from + "&to=" + from,
  );
  assert.ok(result.data.length > 0);
  for (const row of result.data) {
    assert.equal(
      new Date(Date.parse(row.ts) + 10800000).toISOString().slice(0, 10),
      from,
    );
    assert.ok(Date.parse(row.ts) <= Date.now());
  }
  const latest = await get("air/current?city=gomel");
  assert.equal(latest.data.length, 1);
  assert.ok(Date.parse(latest.data[0].ts) <= Date.now());
});

test("hydrological notes, level datum and territorial statistics", async () => {
  const water = await get("water/quality?indicator=hydrology");
  assert.ok(water.data.length);
  assert.ok(
    water.data.every(
      (r) => r.value === null && r.note && r.norm === null && r.source,
    ),
  );
  const levels = await get("rivers/levels?river=" + encodeURIComponent("Сож"));
  assert.ok(
    levels.data.length &&
      levels.data.every(
        (r) => r.river === "Сож" && typeof r.level_cm === "number",
      ),
  );
  const emissions = await get(
    "emissions?territory=" + encodeURIComponent("Гомельская область"),
  );
  assert.ok(
    emissions.data.length &&
      emissions.data.every(
        (r) => r.territory === "Гомельская область" && r.unit && r.source,
      ),
  );
});

test("invalid queries are rejected and missing data stays empty", async () => {
  for (const bad of [
    "city=invalid",
    "city=gomel&city=mozyr",
    "from=2026-02-30",
    "from=2026-02-01&to=2026-01-01",
    "fields=password",
    "format=xlsx",
    "expand=users",
    "interval=week",
    "from=2020-01-01&to=2026-01-01",
  ]) {
    const err = await get("air/history?" + bad, 400);
    assert.ok(err.error);
  }
  assert.deepEqual(
    (await get("air/history?from=1990-01-01&to=1990-01-01")).data,
    [],
  );
  const set = (await get("datasets")).datasets.find((d) => d.id === "hourly");
  if (Date.parse(set.to) - Date.parse(set.from) > 30 * 86400000) {
    const end = new Date(Date.parse(set.from) + 30 * 86400000)
      .toISOString()
      .slice(0, 10);
    await get("air/history?interval=hour&from=" + set.from + "&to=" + end, 422);
  }
});
