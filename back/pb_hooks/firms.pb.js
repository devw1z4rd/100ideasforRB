/// <reference path="../pb_data/types.d.ts" />

$app.rootCmd.addCommand(new Command({
  use: "firms-archive",
  short: "Импортировать годовые файлы VIIRS NOAA-20 для Беларуси с 2020 года",
  run: () => require(__hooks + "/lib/firms.js").backfill($app),
}))

cronAdd("firms_fetch", "8,38 * * * *", () => {
  const result = require(__hooks + "/lib/firms.js").refreshFirms($app)
  $app.logger().info("firms_fetch", "detections", result.detections)
})

$app.rootCmd.addCommand(new Command({
  use: "firms-fetch",
  short: "Обновить спутниковые наблюдения NASA FIRMS",
  run: () => console.log(JSON.stringify(require(__hooks + "/lib/firms.js").refreshFirms($app))),
}))

routerAdd("GET", "/api/eco/firms/history", e => require(__hooks + "/lib/fireHistory.js").handle(e))

routerAdd("GET", "/api/eco/firms", e => {
  try {
    const snapshot = require(__hooks + "/lib/firms.js").readSnapshot(e.app)
    e.response.header().set("Cache-Control", "public, max-age=60")
    return e.json(200, snapshot)
  } catch {
    return e.json(503, { error: "firms_unavailable" })
  }
})
