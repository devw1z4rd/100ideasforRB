routerAdd("GET", "/api/eco/sources/status", e => {
  const { snapshot } = require(__hooks + "/lib/sourceStatus.js")
  const { readSnapshot } = require(__hooks + "/lib/firms.js")
  e.response.header().set("Cache-Control", "public, max-age=60")
  return e.json(200, snapshot(e.app, readSnapshot))
})
