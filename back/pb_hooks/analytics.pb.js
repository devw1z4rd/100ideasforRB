/// <reference path="../pb_data/types.d.ts" />

routerAdd("GET", "/api/eco/analytics", (e) => {
  e.response.header().set("Cache-Control", "private, no-store");
  if (e.auth.getString("role") !== "admin") return e.json(403, { error: "forbidden" });
  const period = e.request.url.query().get("days") || "7";
  if (!["1", "7", "30"].includes(period)) return e.json(400, { error: "period" });

  const host = $os.getenv("UMAMI_URL").replace(/\/+$/, "");
  const site = $os.getenv("UMAMI_WEBSITE_ID");
  const key = $os.getenv("UMAMI_API_KEY");
  if (!host || !site || !key) return e.json(503, { error: "not_configured" });

  const end = Date.now();
  const day = 86400000;
  const offset = 3 * 3600000;
  const start = (Math.floor((end + offset) / day) - Number(period) + 1) * day - offset;
  const unit = period === "1" ? "hour" : "day";
  const range = `startAt=${start}&endAt=${end}&unit=${unit}&timezone=Europe%2FMinsk`;
  const get = (path) => {
    const response = $http.send({
      url: `${host}/api/websites/${site}/${path}`,
      method: "GET",
      headers: { Authorization: "Bearer " + key },
      timeout: 5,
    });
    if (response.statusCode !== 200 || !response.json) throw new Error("Umami unavailable");
    return response.json;
  };
  try {
    const stats = get("stats?" + range);
    const trend = get("pageviews?" + range);
    const active = get("active");
    const metrics = (type, limit = 8) =>
      get(`metrics?type=${type}&limit=${limit}&${range}`).map(({ x, y }) => ({ x: x || "", y }));
    return e.json(200, {
      start, end, unit,
      visitors: stats.visitors, visits: stats.visits, views: stats.pageviews,
      seconds: stats.totaltime, bounces: stats.bounces, active: active.visitors,
      viewsByTime: trend.pageviews, visitorsByTime: trend.sessions,
      pages: metrics("path"), devices: metrics("device"), countries: metrics("country"),
      referrers: metrics("referrer"), events: metrics("event", 100),
    });
  } catch {
    return e.json(502, { error: "upstream" });
  }
}, $apis.requireAuth("users"));
