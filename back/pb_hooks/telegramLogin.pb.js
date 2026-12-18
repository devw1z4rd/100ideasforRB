/// <reference path="../pb_data/types.d.ts" />

// The browser keeps the verifier. Only its digest travels through Telegram.
routerAdd("POST", "/api/eco/telegram-login/start", (e) => {
  e.response.header().set("Cache-Control", "private, no-store")
  const username = $os.getenv("TELEGRAM_BOT_USERNAME")
  if (!$os.getenv("TELEGRAM_BOT_USER_ID") || !/^[a-zA-Z0-9_]{5,32}$/.test(username)) {
    return e.json(200, { enabled: false })
  }
  // Bound anonymous allocations. The existing Telegram cleanup job expires these counters.
  const now = Date.now()
  let limited = false
  e.app.store().setFunc("telegram:starts:" + $security.sha256(e.realIP()), (raw) => {
    let counter = raw && JSON.parse(raw)
    if (!counter || counter.expires <= now) counter = { expires: now + 60000, count: 0 }
    limited = ++counter.count > 30
    return JSON.stringify(counter)
  })
  if (limited) return e.json(429, { error: "rate_limit" })
  const verifier = $security.randomString(48)
  const token = "login_" + $security.sha256(verifier).slice(0, 48)
  const register = e.requestInfo().body.register === true
  e.app.store().set("telegram:" + token, JSON.stringify({ register, expires: Date.now() + 300000 }))
  return e.json(200, { enabled: true, url: "https://t.me/" + username + "?start=" + token, verifier })
})

routerAdd("POST", "/api/eco/telegram-login/verify", (e) => {
  e.response.header().set("Cache-Control", "private, no-store")
  const { verifier, code } = e.requestInfo().body
  const invalid = () => e.json(400, { error: "invalid" })
  if (typeof verifier !== "string" || !/^[A-Za-z0-9]{48}$/.test(verifier) ||
      typeof code !== "string" || !/^[0-9]{6}$/.test(code)) return invalid()
  const key = "telegram:login_" + $security.sha256(verifier).slice(0, 48)
  const store = e.app.store()
  if (!store.has(key)) return invalid()
  let approved = null
  store.setFunc(key, (raw) => {
    if (!raw) return raw
    const request = JSON.parse(raw)
    if (!request.digest || request.expires <= Date.now()) return raw
    if ($security.equal(request.digest, $security.sha256(key + code))) approved = request
    if (approved || --request.attempts <= 0) return JSON.stringify({ expires: 0 })
    return JSON.stringify(request)
  })
  if (!approved) return invalid()
  if (approved.register) {
    let created = null
    e.app.runInTransaction((app) => {
      const existing = app.findRecordsByFilter("users", "telegram_id = {:chat}", "", 1, 0, { chat: approved.chat })
      if (existing.length) return
      const user = new Record(app.findCollectionByNameOrId("users"))
      user.setRandomPassword()
      user.set("telegram_id", approved.chat)
      user.set("telegram_linked_at", new Date().toISOString())
      app.save(user)
      created = user
    })
    return created ? $apis.recordAuthResponse(e, created, "telegram") : invalid()
  }
  const user = e.app.findRecordById("users", approved.id)
  if (user.getString("telegram_id") !== approved.chat ||
      user.getString("telegram_linked_at") !== approved.since ||
      $security.sha256(user.tokenKey()) !== approved.version) return invalid()
  return $apis.recordAuthResponse(e, user, "telegram")
})
