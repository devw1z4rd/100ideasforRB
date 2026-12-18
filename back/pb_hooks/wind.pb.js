/// <reference path="../pb_data/types.d.ts" />

cronAdd("wind_fetch", "2,17,32,47 * * * *", () => {
  const result = require(__hooks + "/lib/mapLayers.js").fetchWind($app)
  $app.logger().info("wind_fetch", "period", result.period, "points", result.points)
})

$app.rootCmd.addCommand(new Command({
  use: "wind-fetch",
  short: "Обновить модельное поле ветра Open-Meteo",
  run: () => console.log(JSON.stringify(require(__hooks + "/lib/mapLayers.js").fetchWind($app))),
}))
