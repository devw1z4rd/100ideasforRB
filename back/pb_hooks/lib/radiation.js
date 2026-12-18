const URL = "https://rad.org.by/function/rad-map"
const SOURCE = "Белгидромет: мощность дозы гамма-излучения"

function parsePosts(html, now) {
  // Extract only the JSON literal. Never run scripts from the map page.
  const match = html.match(/\bvar\s+posts\s*=\s*(\[[\s\S]*?\])\s*;/)
  if (!match) throw new Error("rad.org.by: missing posts")
  const rows = JSON.parse(match[1])
  const posts = []
  for (const row of rows) {
    if (!row || typeof row.name !== "string" || !row.name.trim() || row.units !== "мкЗв/ч") continue
    const lat = Number(row.lat)
    const lon = Number(row.lon)
    if (!(lat >= 50 && lat <= 55 && lon >= 26 && lon <= 33)) continue
    if (!Number.isFinite(row.value) || row.value < 0 || !/^\d{4}-\d\d-\d\d \d\d:\d\d$/.test(row.date)) continue
    // Belhydromet displays local wall time without a zone.
    const ms = Date.parse(row.date.replace(" ", "T") + ":00+03:00")
    if (!Number.isFinite(ms) || ms > now) continue
    if (new Date(ms + 10800000).toISOString().slice(0, 16).replace("T", " ") !== row.date) continue
    posts.push({ station: row.name.trim(), lat, lon, dose_rate: row.value, observed_at: new Date(ms).toISOString().replace("T", " ") })
  }
  return posts
}

function ensureSource(app) {
  const found = app.findRecordsByFilter("sources", "title = {:title}", "", 1, 0, { title: SOURCE })[0]
  if (found) return found
  // Existing deployments receive seed files without re-running the full seed command.
  const entries = JSON.parse(toString($os.readFile(__hooks + "/../seed/sources.json")))
  const data = entries.find(entry => entry.title === SOURCE)
  if (!data) throw new Error("Missing radiation source in seed/sources.json")
  const record = new Record(app.findCollectionByNameOrId("sources"))
  record.load(data)
  app.save(record)
  return record
}

function fetchReadings(app) {
  const { inGeometry } = require(__hooks + "/lib/geo.js")
  const districts = app.findAllRecords("districts").map(d => JSON.parse(d.getString("geometry") || "null"))
  let posts
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = $http.send({ url: URL, method: "GET", timeout: 20 })
      if (res.statusCode !== 200) throw new Error("rad.org.by: HTTP " + res.statusCode)
      posts = parsePosts(toString(res.body), Date.now()).filter(p => districts.some(g => inGeometry(p.lon, p.lat, g)))
      if (!posts.length) throw new Error("rad.org.by: no regional readings")
      break
    } catch (error) {
      if (attempt === 2) throw error
      sleep(2000 * (attempt + 1))
    }
  }
  let saved = 0
  app.runInTransaction(tx => {
    const source = ensureSource(tx)
    const collection = tx.findCollectionByNameOrId("radiation_readings")
    for (const p of posts) {
      const existing = tx.findRecordsByFilter(collection, "station = {:station} && observed_at = {:observed_at}", "", 1, 0,
        { station: p.station, observed_at: p.observed_at })[0]
      if (existing && existing.getFloat("dose_rate") === p.dose_rate &&
          existing.getFloat("lat") === p.lat && existing.getFloat("lon") === p.lon) continue
      const record = existing || new Record(collection)
      record.load(p)
      record.set("source", source.id)
      tx.save(record)
      saved++
    }
  })
  return { posts: posts.length, saved }
}

module.exports = { fetchReadings, parsePosts }
