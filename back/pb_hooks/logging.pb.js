/// <reference path="../pb_data/types.d.ts" />

// Bound serialized log details without changing the saved settings or deleting history.
onBootstrap((e) => {
  e.next()
  const logs = e.app.settings().logs
  if (!logs.maxDataSize || logs.maxDataSize > 4096) logs.maxDataSize = 4096
})

// Keep failures, mutations and user-specific traffic. These successful public reads
// otherwise write to SQLite on every health check and background refresh.
routerUse((e) => {
  const path = e.request.url.path
  if (e.request.method === "GET" && !e.auth && (
    path === "/api/health" || path === "/api/eco/health" ||
    path === "/api/eco/sources/status" || path === "/api/eco/home" ||
    /^\/api\/collections\/(air_readings|air_daily|air_points|map_layers|radiation_latest|river_levels)\/records$/.test(path)
  )) {
    return $apis.skipSuccessActivityLog().func(e)
  }
  return e.next()
})
