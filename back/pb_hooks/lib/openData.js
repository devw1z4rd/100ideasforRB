// Static SQL and bound filters deliberately isolate v1 from PocketBase's generic record API.
const DAY = 86400000;
const MINSK = 3 * 3600000;
const LIMIT = 10000;
const iso = (ms) => new Date(ms).toISOString();
const day = (ms) => iso(ms).slice(0, 10);
const stamp = (ms) => iso(ms).replace("T", " ");
const airURL = "https://open-meteo.com/en/docs/air-quality-api";
const metrics = ["pm2_5", "pm10", "no2", "so2", "o3", "co"];
const avg = ["aqi_max", ...metrics.map((m) => m + "_avg")];
const hourly = ["us_aqi", ...metrics];
const codes = {
  Брагин: "bragin",
  "Буда-Кошелёво": "buda-koshelevo",
  Ветка: "vetka",
  Гомель: "gomel",
  Добруш: "dobrush",
  Ельск: "elsk",
  Житковичи: "zhitkovichi",
  Жлобин: "zhlobin",
  Калинковичи: "kalinkovichi",
  Корма: "korma",
  Лельчицы: "lelchitsy",
  Лоев: "loev",
  Мозырь: "mozyr",
  Наровля: "narovlya",
  Октябрьский: "oktyabrsky",
  Петриков: "petrikov",
  Речица: "rechitsa",
  Рогачёв: "rogachev",
  Светлогорск: "svetlogorsk",
  Хойники: "khoiniki",
  Чечерск: "chechersk",
};

function query(app, sql, params) {
  const rows = arrayOf(new DynamicModel({ data: "" }));
  app
    .db()
    .newQuery(sql)
    .bind(params || {})
    .all(rows);
  return rows.map((row) => JSON.parse(row.data));
}

function cities(app) {
  return query(
    app,
    "SELECT json_object('name',name,'lat',lat,'lon',lon) data FROM air_points WHERE active=1 ORDER BY name",
  ).map((row) => ({ ...row, city: codes[row.name] || row.name }));
}

function catalog(app) {
  const air = cities(app).map(({ city, name }) => ({ key: city, label: name }));
  const posts = query(
    app,
    "SELECT json_object('key',CAST(code AS TEXT),'label',river||' · '||name,'river',river) data FROM river_posts ORDER BY river,name",
  );
  const distinct = (table, field) =>
    query(
      app,
      "SELECT DISTINCT json_object('key'," +
        field +
        ",'label'," +
        field +
        ") data FROM " +
        table +
        " ORDER BY " +
        field,
    );
  const bounds = (table, field, where = "1") =>
    query(
      app,
      "SELECT json_object('from',min(" +
        field +
        "),'to',max(" +
        field +
        ")) data FROM " +
        table +
        " WHERE " +
        where,
    )[0];
  // Two independent index lookups avoid scanning the full hourly archive.
  const hours = query(
    app,
    "SELECT json_object('from',(SELECT min(ts) FROM air_readings WHERE is_forecast=0),'to',(SELECT max(ts) FROM air_readings WHERE is_forecast=0)) data",
  )[0];
  const minsk = (s) => s && day(Date.parse(s.replace(" ", "T")) + MINSK);
  const dates = (table) => {
    const b = bounds(table, "date");
    return {
      from: b.from && b.from.slice(0, 10),
      to: b.to && b.to.slice(0, 10),
    };
  };
  return [
    {
      id: "daily",
      path: "air/history",
      filter: "city",
      options: air,
      fields: avg,
      ...dates("air_daily"),
    },
    {
      id: "hourly",
      path: "air/history",
      filter: "city",
      options: air,
      fields: hourly,
      from: minsk(hours.from),
      to: minsk(hours.to),
    },
    {
      id: "levels",
      path: "rivers/levels",
      filter: "post",
      options: posts,
      fields: [],
      ...dates("river_levels"),
    },
    {
      id: "quality",
      path: "water/quality",
      filter: "river",
      options: distinct("water_readings", "river"),
      fields: [],
      indicators: distinct("water_readings", "indicator"),
      ...bounds("water_readings", "quarter", "quarter != ''"),
    },
    {
      id: "emissions",
      path: "emissions",
      filter: "territory",
      options: distinct("emission_stats", "territory"),
      fields: [],
      indicators: distinct("emission_stats", "indicator"),
      ...bounds("emission_stats", "CAST(year AS TEXT)"),
    },
  ];
}

function invalid(message) {
  const err = new Error(message);
  err.badRequest = true;
  throw err;
}

function list(value, options, name) {
  if (!value) return [];
  const values = value.split(",").map((s) => s.trim());
  if (values.length > 50 || values.some((v) => !v || !options.includes(v)))
    invalid("Invalid " + name);
  return [...new Set(values)];
}

function dateValid(value) {
  return (
    /^\d{4}-\d\d-\d\d$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    day(Date.parse(value)) === value
  );
}

function csvCell(value) {
  if (value == null) return "";
  if (typeof value === "number") return String(value);
  let s = String(value);
  if (/^\s*[=+\-@]/.test(s)) s = "'" + s;
  return '"' + s.replace(/"/g, '""') + '"';
}

function send(e, id, format, meta, columns, rows) {
  const header = e.response.header();
  header.set("Cache-Control", "public, max-age=60");
  header.set("X-Content-Type-Options", "nosniff");
  if (format === "csv") {
    header.set(
      "Content-Disposition",
      'attachment; filename="ecogomel-' + id + '.csv"',
    );
    const lines = rows.map((row) =>
      columns.map((col) => csvCell(row[col])).join(","),
    );
    return e.blob(
      200,
      "text/csv; charset=utf-8",
      "\ufeff" + [columns.join(","), ...lines].join("\r\n") + "\r\n",
    );
  }
  // PocketBase's generic JSON responder interprets "fields" as a record projection.
  const result = {
    meta: {
      version: "v1",
      dataset: id,
      generated_at: iso(Date.now()),
      timezone: "Europe/Minsk",
      count: rows.length,
      columns,
      ...meta,
    },
    data: rows,
  };
  return e.blob(200, "application/json; charset=utf-8", JSON.stringify(result));
}

function handle(e) {
  const app = e.app;
  const path = e.request.url.path.slice("/api/v1/".length);
  const q = e.request.url.query();
  const format = q.get("format") || "json";
  const current = path === "air/current";
  const history = path === "air/history";
  const air = current || history;
  const level = path === "rivers/levels";
  const water = path === "water/quality";
  const allowed = ["format"];
  if (history) allowed.push("interval");
  if (air) allowed.push("city", "fields");
  if (level) allowed.push("post", "river");
  if (water) allowed.push("river", "indicator");
  if (path === "emissions") allowed.push("territory", "indicator");
  if (history || level || water || path === "emissions")
    allowed.push("from", "to");
  const seen = new Set();
  for (const part of (e.request.url.rawQuery || "").split("&")) {
    if (!part) continue;
    const key = part.split("=")[0];
    if (!allowed.includes(key) || !q.get(key) || seen.has(key))
      invalid("Unknown, empty or repeated parameter: " + key);
    seen.add(key);
  }
  if (!["json", "csv"].includes(format)) invalid("Expected json or csv");
  if (path === "cities") {
    return send(
      e,
      "cities",
      format,
      {
        source: "GeoNames",
        license: "CC BY 4.0",
        url: "https://www.geonames.org/",
      },
      ["city", "name", "lat", "lon"],
      cities(app),
    );
  }
  if (path === "datasets") {
    if (format !== "json") invalid("Catalog is JSON only");
    e.response.header().set("Cache-Control", "public, max-age=300");
    return e.json(200, {
      version: "v1",
      max_rows: LIMIT,
      datasets: catalog(app),
    });
  }
  const interval = q.get("interval") || "day";
  if (!["day", "hour"].includes(interval)) invalid("Expected day or hour");
  const id = air
    ? current || interval === "hour"
      ? "hourly"
      : "daily"
    : level
      ? "levels"
      : water
        ? "quality"
        : "emissions";
  const dataset = catalog(app).find((d) => d.id === id);
  const params = {};
  const filters = [];
  const include = (col, values, prefix) => {
    if (!values.length) return;
    const placeholders = values.map((v, i) => {
      params[prefix + i] = v;
      return "{:" + prefix + i + "}";
    });
    filters.push(col + " IN (" + placeholders.join(",") + ")");
  };
  const names = dataset.options.map((o) => o.key);
  const selected = list(q.get(dataset.filter), names, dataset.filter);
  const indicators = list(
    q.get("indicator"),
    (dataset.indicators || []).map((o) => o.key),
    "indicator",
  );
  include("r.indicator", indicators, "i");
  let from = q.get("from"),
    to = q.get("to");
  if (!current) {
    to = to || dataset.to;
    if (!from && to && (air || level)) {
      const start =
        dateValid(to) && day(Date.parse(to) - (id === "hourly" ? 0 : 29) * DAY);
      if (start)
        from = !q.get("to") && dataset.from > start ? dataset.from : start;
    }
    from = from || dataset.from;
    if (!from || !to) return e.json(404, { error: "No data available" });
    const valid = (s) =>
      water
        ? /^\d{4}-Q[1-4]$/.test(s)
        : id === "emissions"
          ? /^\d{4}$/.test(s)
          : dateValid(s);
    if (!valid(from) || !valid(to) || from > to) invalid("Invalid date range");
    if (air || level) {
      const days = (Date.parse(to) - Date.parse(from)) / DAY + 1;
      if (days > 366) invalid("Maximum period is 366 days");
      const offset = id === "daily" ? 0 : MINSK;
      const field = id === "hourly" ? "r.ts" : "r.date";
      params.start = stamp(Date.parse(from) - offset);
      params.end = stamp(Date.parse(to) + DAY - offset);
      filters.push(field + " >= {:start} AND " + field + " < {:end}");
    } else {
      const field = water ? "r.quarter" : "r.year";
      params.start = from;
      params.end = to;
      filters.push(field + " BETWEEN {:start} AND {:end}");
    }
  }
  let table, order, columns, method;
  const fields = list(q.get("fields"), dataset.fields, "fields");
  const units = {};
  if (air) {
    const isHour = id === "hourly";
    table =
      (isHour ? "air_readings" : "air_daily") +
      " r JOIN air_points p ON p.id=r.point";
    filters.push("p.active=1");
    if (isHour) filters.push("r.is_forecast=0");
    if (current)
      filters.push(
        "r.id=(SELECT t.id FROM air_readings t WHERE t.point=p.id AND t.is_forecast=0 ORDER BY t.ts DESC LIMIT 1)",
      );
    include(
      "p.name",
      dataset.options
        .filter((o) => selected.includes(o.key))
        .map((o) => o.label),
      "c",
    );
    const time = isHour ? "ts" : "date";
    order = "r." + time + ",p.name,r.id";
    columns = {
      [time]: isHour ? "replace(r.ts,' ','T')" : "substr(r.date,1,10)",
      city: "p.name",
      name: "p.name",
    };
    for (const key of fields.length ? fields : dataset.fields) {
      columns[key] = "r." + key;
      units[key] = key.includes("aqi") ? "US AQI" : "µg/m³";
    }
    columns.source = "'" + airURL + "'";
    columns.kind = "'model'";
    method = isHour
      ? "CAMS / Open-Meteo model, town centre, UTC timestamps, forecasts excluded"
      : "CAMS / Open-Meteo model, Minsk day, >=18 hours, maximum US AQI and mean concentrations";
  } else if (level) {
    table =
      "river_levels r JOIN river_posts p ON p.id=r.post JOIN sources s ON s.id=p.source";
    include("CAST(p.code AS TEXT)", selected, "p");
    include(
      "p.river",
      list(
        q.get("river"),
        dataset.options.map((o) => o.river),
        "river",
      ),
      "r",
    );
    columns = {
      date: "substr(r.date,1,10)",
      post: "p.code",
      name: "p.name",
      river: "p.river",
      level_cm: "r.level",
      source: "s.url",
    };
    order = "r.date,p.code,r.id";
    units.level_cm = "cm";
    method =
      "Belhydromet, 08:00 Minsk, centimetres above each station datum. Attribution required.";
  } else if (water) {
    table = "water_readings r JOIN sources s ON s.id=r.source";
    include("r.river", selected, "r");
    // Narrative hydrology entries use a placeholder zero in PocketBase's numeric field.
    columns = {
      quarter: "r.quarter",
      month: "substr(r.period,1,7)",
      river: "r.river",
      section: "r.section",
      post: "r.post",
      indicator: "r.indicator",
      value:
        "CASE WHEN r.indicator='hydrology' AND r.unit='' THEN NULL ELSE r.value END",
      unit: "NULLIF(r.unit,'')",
      norm: "NULLIF(r.norm,0)",
      norm_type: "NULLIF(r.norm_type,'')",
      note: "r.note",
      source: "s.url",
    };
    order = "r.period,r.river,r.section,r.indicator,r.id";
    method =
      "Belhydromet quarterly reviews: selected deviations and extremes, hydrology notes without measurements have null values";
  } else {
    table = "emission_stats r JOIN sources s ON s.id=r.source";
    include("r.territory", selected, "t");
    columns = {
      year: "r.year",
      territory: "r.territory",
      indicator: "r.indicator",
      pollutant: "NULLIF(r.pollutant,'')",
      value: "r.value",
      unit: "r.unit",
      source: "s.url",
    };
    order = "r.year,r.territory,r.indicator,r.pollutant,r.id";
    method =
      "Belstat annual statistics; territories and indicators as published. Null pollutant denotes total.";
  }
  const keys = Object.keys(columns);
  const projection = keys.map((k) => "'" + k + "'," + columns[k]).join(",");
  const rows = query(
    app,
    "SELECT json_object(" +
      projection +
      ") data FROM " +
      table +
      " WHERE " +
      filters.join(" AND ") +
      " ORDER BY " +
      order +
      " LIMIT " +
      (LIMIT + 1),
    params,
  );
  if (rows.length > LIMIT)
    return e.blob(
      422,
      "application/json",
      JSON.stringify({
        error: "More than 10000 rows. Narrow the period or locations.",
      }),
    );
  if (air) for (const row of rows) row.city = codes[row.name] || row.name;
  return send(
    e,
    current ? "current" : id,
    format,
    {
      from: from || null,
      to: to || null,
      method,
      units,
      ...(air
        ? { license: "CC BY 4.0", attribution: "CAMS / Open-Meteo" }
        : {}),
    },
    keys,
    rows,
  );
}

module.exports = { handle };
