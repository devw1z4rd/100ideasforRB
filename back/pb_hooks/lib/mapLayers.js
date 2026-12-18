const titles = {
  wind: "Open-Meteo: ветер на высоте 10 м",
  protected: "OpenStreetMap: охраняемые территории Гомельской области",
  cesium: "Нилова и др., 2020: цезий-137 в почве подворий Брагинского района, таблица 2",
  coordinates: "GeoNames: населённые пункты Брагинского района",
}

function read(name) {
  return JSON.parse(toString($os.readFile(__hooks + "/../seed/" + name + ".json")))
}

function source(app, title) {
  const found = app.findRecordsByFilter("sources", "title = {:title}", "", 1, 0, { title })[0]
  if (found) return found
  const record = new Record(app.findCollectionByNameOrId("sources"))
  record.load(read("sources").find(entry => entry.title === title))
  app.save(record)
  return record
}

function saveLayer(app, layer, period, data, replace) {
  const previous = app.findRecordsByFilter("map_layers", "layer = {:layer}", "", 1, 0, { layer })[0]
  if (previous && (!replace || (layer === "wind" && previous.getString("period") >= period))) return
  const record = previous || new Record(app.findCollectionByNameOrId("map_layers"))
  record.set("source", source(app, titles[layer]).id)
  record.set("period", period)
  record.set("layer", layer)
  record.set("payload", data || read(layer))
  app.save(record)
}

function seedLayers(app, replace) {
  source(app, titles.coordinates)
  saveLayer(app, "protected", "2026-12-18", null, replace)
  saveLayer(app, "cesium", "2017–2018", null, replace)
}

function parseWind(points, rows) {
  if (!Array.isArray(rows) || !points.length || rows.length !== points.length) throw new Error("Incomplete wind grid")
  const time = rows[0]?.current?.time
  if (!Number.isInteger(time) || time <= 0) throw new Error("Missing wind timestamp")
  const data = rows.map((row, i) => {
    const current = row?.current
    const speed = current?.wind_speed_10m
    const direction = current?.wind_direction_10m
    if (current?.time !== time || row.current_units?.wind_speed_10m !== "m/s" ||
        row.current_units?.wind_direction_10m !== "°" || !Number.isFinite(speed) || speed < 0 ||
        !Number.isFinite(direction) || direction < 0 || direction > 360) throw new Error("Invalid wind data")
    return { ...points[i], speed, direction }
  })
  return { period: new Date(time * 1000).toISOString(), data }
}

function fetchWind(app) {
  const points = app.findRecordsByFilter("air_points", "active = true", "name", 0, 0).map(p => ({
    id: p.id, name: p.getString("name"), lat: p.getFloat("lat"), lon: p.getFloat("lon"),
  }))
  if (!points.length) throw new Error("Missing air_points")
  const url = "https://api.open-meteo.com/v1/forecast?latitude=" + points.map(p => p.lat).join(",") +
    "&longitude=" + points.map(p => p.lon).join(",") +
    "&current=wind_speed_10m,wind_direction_10m&wind_speed_unit=ms&timeformat=unixtime"
  const res = $http.send({ url, method: "GET", timeout: 20 })
  if (res.statusCode !== 200) throw new Error("Open-Meteo wind: HTTP " + res.statusCode)
  const { period, data } = parseWind(points, res.json)
  app.runInTransaction(tx => saveLayer(tx, "wind", period, data, true))
  return { period, points: data.length }
}

module.exports = { seedLayers, fetchWind, parseWind }
