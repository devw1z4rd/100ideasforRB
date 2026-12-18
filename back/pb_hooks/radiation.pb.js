/// <reference path="../pb_data/types.d.ts" />

cronAdd("radiation_fetch", "15 * * * *", () => {
  const result = require(__hooks + "/lib/radiation.js").fetchReadings($app)
  $app.logger().info("radiation_fetch", "posts", result.posts, "saved", result.saved)
})

$app.rootCmd.addCommand(new Command({
  use: "radiation-fetch",
  short: "Загрузить измерения мощности дозы гамма-излучения с rad.org.by",
  run: () => console.log(JSON.stringify(require(__hooks + "/lib/radiation.js").fetchReadings($app))),
}))
