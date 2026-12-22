const SOURCE = "NASA FIRMS: VIIRS NOAA-20 и NOAA-21"
const WEEK = 7 * 86400000
const feeds = [
  ["N20", "viirs-noaa20/csv/J1_VIIRS_C2_Europe_7d.csv"],
  ["N21", "viirs-noaa21/csv/J2_VIIRS_C2_Europe_7d.csv"],
]

function parseFirms(csv, satellite, now, locate, year) {
  const lines = csv.trim().split(/\r?\n/)
  const fields = lines.shift().split(",")
  const keys = ["latitude", "longitude", "acq_date", "acq_time", "satellite", "confidence", "frp"]
  const indexes = keys.map((key) => fields.indexOf(key))
  if (indexes.includes(-1)) throw new Error("FIRMS: invalid CSV header")
  const points = new Map()
  let latest = 0
  for (const line of lines) {
    if (!line.trim()) continue
    const cells = line.split(",")
    const [y, x, date, time, platform, quality, power] = indexes.map((i) => cells[i])
    const confidence = { l: "low", n: "nominal", h: "high" }[quality] || quality
    const lon = Number(x),
      lat = Number(y)
    if (
      cells.length !== fields.length ||
      platform !== satellite ||
      !x ||
      !y ||
      !(Math.abs(lat) <= 90 && Math.abs(lon) <= 180) ||
      !/^\d{4}-\d\d-\d\d$/.test(date) ||
      !/^\d{4}$/.test(time)
    ) {
      throw new Error("FIRMS: invalid observation")
    }
    const iso = date + "T" + time.slice(0, 2) + ":" + time.slice(2) + ":00.000Z"
    const ms = Date.parse(iso)
    if (!Number.isFinite(ms) || new Date(ms).toISOString() !== iso || ms > now)
      throw new Error("FIRMS: invalid time")
    latest = Math.max(latest, ms)
    if (year && +date.slice(0, 4) !== year) throw new Error("FIRMS: wrong archive year")
    if ((!year && ms < now - WEEK) || lon < 26 || lon > 33 || lat < 50 || lat > 55) continue
    const district = locate(lon, lat)
    if (!district) continue
    if (!["low", "nominal", "high"].includes(confidence)) throw new Error("FIRMS: unknown confidence")
    const id = [satellite, iso, lon, lat].join("/")
    const frp = power && Number.isFinite(+power) && +power >= 0 ? +power : null
    points.set(id, {
      id,
      district,
      lat,
      lon,
      at: iso,
      satellite,
      confidence,
      frp,
    })
  }
  // An empty or obsolete Europe feed cannot establish that the oblast is clear.
  if (!latest || (!year && latest < now - 86400000)) throw new Error("FIRMS: stale Europe feed")
  return [...points.values()]
}

function ensureSource(app, title = SOURCE) {
  const found = app.findRecordsByFilter("sources", "title = {:title}", "", 1, 0, { title })[0]
  if (found) return found.id
  const entries = JSON.parse(toString($os.readFile(__hooks + "/../seed/sources.json")))
  const record = new Record(app.findCollectionByNameOrId("sources"))
  record.load(entries.find((row) => row.title === title))
  app.save(record)
  return record.id
}

function readSnapshot(app) {
  return JSON.parse(toString($os.readFile(app.dataDir() + "/firms.json")))
}

function locator(app) {
  const { inGeometry } = require(__hooks + "/lib/geo.js")
  const districts = app.findAllRecords("districts").map((d) => ({
    id: d.id,
    geometry: JSON.parse(d.getString("geometry") || "null"),
  }))
  if (!districts.length || districts.some((d) => !d.geometry)) throw new Error("FIRMS: missing boundaries")
  for (const d of districts) {
    const g = d.geometry
    const vertices = g.type === "Polygon" ? g.coordinates.flat() : g.coordinates.flat(2)
    const x = vertices.map((p) => p[0]),
      y = vertices.map((p) => p[1])
    d.bounds = [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)]
  }
  return (lon, lat) =>
    districts.find((d) => {
      const b = d.bounds
      return lon >= b[0] && lon <= b[2] && lat >= b[1] && lat <= b[3] && inGeometry(lon, lat, d.geometry)
    })?.id
}

function refreshFirms(app) {
  const source = ensureSource(app)
  const locate = locator(app)
  const sites = []
  for (const [satellite, path] of feeds) {
    const response = $http.send({
      url: "https://firms.modaps.eosdis.nasa.gov/data/active_fire/" + path,
      method: "GET",
      timeout: 25,
    })
    if (response.statusCode !== 200) throw new Error("FIRMS HTTP " + response.statusCode)
    const points = parseFirms(toString(response.body), satellite, Date.now(), locate)
    for (const p of points) sites.push(p)
  }
  sites.sort((a, b) => b.at.localeCompare(a.at))
  const snapshot = { fetchedAt: new Date().toISOString(), sites }
  saveHistory(
    app,
    sites,
    source,
    "live",
    new Date(Date.parse(snapshot.fetchedAt) - WEEK).toISOString(),
    snapshot.fetchedAt,
  )
  // Publish only after both feeds succeeded. A failed refresh leaves the previous snapshot readable.
  const path = app.dataDir() + "/firms.json"
  const tmp = path + "." + $security.randomString(12)
  $os.writeFile(tmp, JSON.stringify(snapshot), 0o600)
  $os.rename(tmp, path)
  return { fetchedAt: snapshot.fetchedAt, detections: sites.length }
}

function saveHistory(app, sites, source, feed, from, to) {
  app.runInTransaction((tx) => {
    const collection = tx.findCollectionByNameOrId("fire_detections")
    for (const p of sites) {
      const key = {
        at: p.at.replace("T", " "),
        sat: p.satellite,
        lat: p.lat,
        lon: p.lon,
      }
      const existing = tx.findRecordsByFilter(
        "fire_detections",
        "observed_at = {:at} && satellite = {:sat} && lat = {:lat} && lon = {:lon}",
        "",
        1,
        0,
        key,
      )[0]
      if (
        existing &&
        existing.getString("confidence") === p.confidence &&
        existing.getBool("has_frp") === (p.frp != null) &&
        existing.getFloat("frp") === (p.frp ?? 0) &&
        existing.getString("district") === p.district &&
        existing.getString("source") === source
      )
        continue
      const row = existing || new Record(collection)
      row.load({
        observed_at: key.at,
        satellite: p.satellite,
        lat: p.lat,
        lon: p.lon,
        confidence: p.confidence,
        district: p.district,
        source,
        frp: p.frp ?? 0,
        has_frp: p.frp != null,
      })
      tx.save(row)
    }
    const since = from.replace("T", " "),
      until = to.replace("T", " ")
    const last = tx.findRecordsByFilter(
      "fire_coverage",
      feed === "archive" ? "feed = 'archive' && since = {:since}" : "feed = 'live' && until >= {:since}",
      "-until",
      1,
      0,
      { since },
    )[0]
    const span = last || new Record(tx.findCollectionByNameOrId("fire_coverage"))
    span.load({
      feed,
      since: last ? last.getString("since") : since,
      until: last && last.getString("until") > until ? last.getString("until") : until,
    })
    tx.save(span)
  })
}

function backfill(app) {
  const source = ensureSource(app, "NASA FIRMS: VIIRS NOAA-20 (Беларусь)")
  const locate = locator(app)
  const root = "https://firms.modaps.eosdis.nasa.gov/data/country/"
  function get(path) {
    const res = $http.send({ method: "GET", url: root + path, timeout: 60 })
    if (res.statusCode !== 200) throw new Error("FIRMS archive HTTP " + res.statusCode)
    return toString(res.body)
  }
  const files = get("yearly_summary_files.txt").split(/\r?\n/)
  for (let year = 2020; year < new Date().getUTCFullYear(); year++) {
    const file = "viirs-jpss1_" + year + "_Belarus.csv"
    const info = files.find((line) => line.startsWith(file + ","))
    if (!info) throw new Error("Missing NASA file: " + file)
    const csv = get("viirs-jpss1/" + year + "/" + file)
    if (csv.length !== Number(info.split(",")[1])) throw new Error("Incomplete NASA file: " + file)
    const sites = parseFirms(csv, "N20", Date.now(), locate, year)
    saveHistory(
      app,
      sites,
      source,
      "archive",
      year + "-01-01T00:00:00.000Z",
      year + 1 + "-01-01T00:00:00.000Z",
    )
    console.log(file, sites.length)
  }
}

module.exports = { parseFirms, refreshFirms, readSnapshot, backfill }
