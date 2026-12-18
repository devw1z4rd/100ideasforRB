import { test } from "node:test"
import assert from "node:assert/strict"
import { parsePosts } from "../pb_hooks/lib/radiation.js"

const now = Date.parse("2026-12-18T01:00:00Z")
const row = { name: " Пост ", lat: "52.4", lon: "30.9", units: "мкЗв/ч", date: "2026-12-18 03:00", value: 0.1 }
const page = rows => '<script>var posts = ' + JSON.stringify(rows) + '; var legends = {};</script>'

test("reads only the posts literal and converts local time to UTC", () => {
  assert.deepEqual(parsePosts(page([row]), now), [{
    station: "Пост", lat: 52.4, lon: 30.9, observed_at: "2026-12-18 00:00:00.000Z", dose_rate: 0.1,
  }])
  assert.deepEqual(parsePosts(page([]), now), [])
  assert.throws(() => parsePosts("<html></html>", now), /missing posts/)
  assert.throws(() => parsePosts("var posts = [invalid];", now), SyntaxError)
})

test("skips missing values, invalid coordinates, unexpected units and invalid or future times", () => {
  const invalid = [{ value: null }, { value: -1 }, { value: "" }, { lat: null }, { lon: "bad" },
    { units: "нЗв/ч" }, { date: "2026-02-30 03:00" }, { date: "2026-12-18 05:00" }]
  const posts = parsePosts(page([...invalid.map(change => ({ ...row, ...change })), { ...row, value: 0 }]), now)
  assert.deepEqual(posts.map(p => p.dose_rate), [0])
})
