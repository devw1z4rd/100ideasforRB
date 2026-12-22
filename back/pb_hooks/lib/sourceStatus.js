// Publication time and the time a job completed are independent signals.
function snapshot(app, readFirms, now = Date.now()) {
  function latest(collection, field, filter = "id != ''") {
    const [row] = app.findRecordsByFilter(collection, filter, "-" + field, 1, 0)
    return row && row.getString(field)
  }
  function check(id, limitHours, read) {
    try {
      const ms = Date.parse((read() || "").replace(" ", "T"))
      if (Number.isFinite(ms) && ms > 0 && ms <= now + 300000)
        return { id, limitHours, at: new Date(ms).toISOString(), ok: now - ms <= limitHours * 3600000 }
    } catch {
      // Never expose internal errors or let one unavailable feed hide the other results.
    }
    return { id, limitHours, at: null, ok: false }
  }
  return {
    checkedAt: new Date(now).toISOString(),
    feeds: [
      check("air", 3, () => latest("air_readings", "ts", "is_forecast = false")),
      check("daily", 52, () => latest("air_daily", "date")),
      check("wind", 1, () => latest("map_layers", "period", "layer = 'wind'")),
      check("rivers", 48, () => latest("river_levels", "date")),
      check("radiation", 24, () => latest("radiation_latest", "observed_at")),
      check("fires", 1, () => readFirms(app).fetchedAt),
      check("news", 168, () => latest("news", "published_at", "is_published = true && source_url ~ 'https://belgidromet.by/'")),
    ],
  }
}

module.exports = { snapshot }
