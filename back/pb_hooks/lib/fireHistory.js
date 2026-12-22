function query(app, sql, params) {
  const rows = arrayOf(new DynamicModel({ data: "" }))
  app.db().newQuery(sql).bind(params).all(rows)
  return rows.map((row) => JSON.parse(row.data))
}

const day = 86400000
const minsk = 3 * 3600000
const iso = (ms) => new Date(ms).toISOString().replace("T", " ")
function range(from, to, now) {
  const valid = (s) =>
    /^\d{4}-\d\d-\d\d$/.test(s) && Number.isFinite(Date.parse(s)) && iso(Date.parse(s)).slice(0, 10) === s
  if (!valid(from) || !valid(to) || from < "2020-01-01" || from > to || to > iso(now + minsk).slice(0, 10))
    return null
  return {
    start: iso(Date.parse(from) - minsk),
    end: iso(Math.min(now, Date.parse(to) + day - minsk)),
  }
}

const point = `json_object('id',id,'at',replace(observed_at,' ','T'),'satellite',satellite,
  'lat',lat,'lon',lon,'district',district,'confidence',confidence,'frp',CASE WHEN has_frp THEN frp END)`
const order = " ORDER BY observed_at DESC,id DESC"
function history(app, interval, district, summaryOnly, daily) {
  const params = district ? { ...interval, district } : interval
  const filter = district ? " AND district={:district}" : ""
  const where = " FROM fire_detections WHERE observed_at>={:start} AND observed_at<{:end}" + filter
  const data = (sql) => query(app, sql, params)
  const [last] = query(
    app,
    "SELECT " + point + " data FROM fire_detections WHERE 1=1" + filter + order + " LIMIT 1",
    district ? { district } : {},
  )
  const [total] = data("SELECT json_object('count',count(*)) data" + where)
  const coverage = query(
    app,
    `SELECT json_object('from',since,'to',until,'feed',feed) data
    FROM fire_coverage WHERE since<{:end} AND until>{:start} ORDER BY since`,
    interval,
  )
  const summary = { last: last || null, total: total.count, coverage }
  if (daily) {
    return { ...summary, days: data(`SELECT json_object('day', date(observed_at,'+3 hours'),
      'district',district,'count',count(*)) data${where}
      GROUP BY date(observed_at,'+3 hours'),district ORDER BY 1`) }
  }
  if (district || summaryOnly) return summary
  const group = (key) =>
    data(
      "SELECT json_object('key'," +
        key +
        ",'count',count(*)) data" +
        where +
        " GROUP BY " +
        key +
        " ORDER BY " +
        key,
    )
  return {
    ...summary,
    sites: data("SELECT " + point + " data" + where + order + " LIMIT 300"),
    months: group("strftime('%Y-%m', observed_at,'+3 hours')"),
    districts: group("district").sort((a, b) => b.count - a.count),
    grid: data(`SELECT json_object('lat',avg(lat),'lon',avg(lon),'count',count(*)) data${where}
      GROUP BY round(lat*20),round(lon*20)`),
  }
}

function handle(e) {
  const q = e.request.url.query()
  const interval = range(q.get("from"), q.get("to"), Date.now())
  const district = q.get("district")
  if (!interval || (district && !/^[a-z0-9]{15}$/.test(district)))
    return e.json(400, { error: "invalid_range_or_district" })
  const daily = q.get("daily") === "1"
  if (daily && (district || Date.parse(q.get("to")) - Date.parse(q.get("from")) >= 90 * day))
    return e.json(400, { error: "invalid_daily_range" })
  e.response.header().set("Cache-Control", "public, max-age=300")
  return e.json(200, history(e.app, interval, district, q.get("summary") === "1", daily))
}

module.exports = { range, handle }
