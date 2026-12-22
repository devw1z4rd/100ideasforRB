/// <reference path="../pb_data/types.d.ts" />

// Keep failures and other users' reads visible without logging every bot reconciliation.
routerUse((e) => {
  if (e.request.method === "GET" && e.request.url.path === "/api/collections/report_events/records" &&
      e.auth && e.auth.collection().name === "users" && e.auth.id === $os.getenv("TELEGRAM_BOT_USER_ID")) {
    return $apis.skipSuccessActivityLog().func(e)
  }
  return e.next()
})

// Restarting PocketBase invalidates outstanding challenges.
cronAdd("expire_telegram_links", "*/5 * * * *", () => {
  const store = $app.store()
  for (const key of store.keys()) {
    if (!key.startsWith("telegram:")) continue
    const raw = store.get(key)
    if (raw && JSON.parse(raw).expires <= Date.now()) store.remove(key)
  }
  $app.logger().info("expire_telegram_links")
})

routerAdd("POST", "/api/eco/reports/{id}/telegram", (e) => {
  e.response.header().set("Cache-Control", "private, no-store")
  const guest = require(`${__hooks}/lib/guestTelegram.js`)
  const id = e.request.pathValue("id")
  const secret = e.request.header.get("X-Report-Key")
  const report = e.app.findRecordById("reports", id)
  if (!secret || report.getString("author") || report.getString("access_key") !== secret) {
    throw new NotFoundError()
  }
  if (guest.state(e.app, report) !== "available") return e.json(409, { error: "unavailable" })
  return e.json(200, { url: guest.issue(e.app, report) })
})

routerAdd("POST", "/api/eco/telegram/{action}", (e) => {
  e.response.header().set("Cache-Control", "private, no-store")
  const action = e.request.pathValue("action")
  const botId = $os.getenv("TELEGRAM_BOT_USER_ID")
  const username = $os.getenv("TELEGRAM_BOT_USERNAME")
  const enabled = !!botId && /^[a-zA-Z0-9_]{5,32}$/.test(username)
  const store = e.app.store()
  const key = (id) => "telegram:" + id
  const pending = (id) => {
    const raw = store.get(key(id))
    if (!raw) return null
    const challenge = JSON.parse(raw)
    return challenge.expires > Date.now() ? challenge : null
  }
  const body = e.requestInfo().body
  const conflict = () => e.json(409, { error: "unavailable" })
  const linked = (user) => !!user.getString("telegram_id")
  const byChat = (app, chat) => app.findRecordsByFilter("users", "telegram_id = {:chat}", "", 1, 0, { chat })[0]
  const disconnect = (app, user) => {
    store.remove(key(user.id))
    // Keep the only sign-in method when a Telegram-only user stops notifications.
    if (user.email()) user.set("telegram_id", "")
    user.set("telegram_linked_at", "")
    app.save(user)
  }

  if (["claim", "stop", "recipient", "subscribe", "unsubscribe", "login"].includes(action)) {
    if (!botId || e.auth.id !== botId || e.auth.getString("role") !== "moderator") {
      return e.json(403, { error: "forbidden" })
    }
    const guest = require(`${__hooks}/lib/guestTelegram.js`)
    if (action === "recipient") {
      const event = e.app.findRecordById("report_events", body.event)
      const report = e.app.findRecordById("reports", event.getString("report"))
      const author = report.getString("author")
      const from = event.getString("from_status")
      if (!from || from === event.getString("to_status")) return e.json(200, {})
      if (!author) {
        const sub = guest.subscription(e.app, report.id)
        if (!sub || !report.getString("access_key") || event.getString("created") <= sub.getString("created")) {
          return e.json(200, {})
        }
        return e.json(200, { chat: sub.getString("chat"), status: event.getString("to_status"),
          report: report.id, category: report.getString("category"), key: report.getString("access_key") })
      }
      const user = e.app.findRecordById("users", author)
      const since = user.getString("telegram_linked_at")
      if (!linked(user) || !since || event.getString("created") <= since) return e.json(200, {})
      return e.json(200, { chat: user.getString("telegram_id"), status: event.getString("to_status"),
        report: report.id, category: report.getString("category") })
    }
    const chat = body.chat
    if (typeof chat !== "string" || !/^[1-9][0-9]{0,15}$/.test(chat)) return conflict()
    if (action === "login") {
      if (!enabled || typeof body.token !== "string" || !/^login_[a-f0-9]{48}$/.test(body.token)) return conflict()
      const loginKey = key(body.token)
      const challenge = pending(body.token)
      if (!challenge || challenge.digest) return conflict()
      const register = challenge.register
      const user = byChat(e.app, chat)
      if (register && user) return e.json(200, { registered: true })
      if (!register && (!user || (!user.getString("telegram_linked_at") && user.email()) || user.id === botId)) {
        return e.json(200, { linked: false })
      }
      const code = $security.randomStringWithAlphabet(6, "0123456789")
      const account = register ? { register: true } : {
        id: user.id, since: user.getString("telegram_linked_at"), version: $security.sha256(user.tokenKey()),
      }
      const digest = $security.sha256(loginKey + code)
      let issued = false
      store.setFunc(loginKey, (raw) => {
        if (!raw) return raw
        const request = JSON.parse(raw)
        if (request.expires <= Date.now() || request.digest) return raw
        issued = true
        return JSON.stringify({ ...account, chat,
          digest, attempts: 5, expires: Date.now() + 300000 })
      })
      return issued ? e.json(200, register ? { register: true, code } : { linked: true, code }) : conflict()
    }
    if (action === "subscribe") {
      const result = guest.subscribe(e.app, body.token, chat)
      return result ? e.json(200, result) : conflict()
    }
    if (action === "unsubscribe") {
      if (typeof body.report !== "string" || !/^[a-z0-9]{15}$/.test(body.report)) return conflict()
      guest.stop(e.app, chat, body.report)
      return e.json(200, {})
    }
    if (action === "stop") {
      let telegramOnly = false
      e.app.runInTransaction((app) => {
        guest.stop(app, chat)
        for (const k of store.keys()) {
          if (k.startsWith("telegram:") && pending(k.slice(9))?.chat === chat) store.remove(k)
        }
        const user = byChat(app, chat)
        if (user) {
          telegramOnly = !user.email()
          disconnect(app, user)
        }
      })
      return e.json(200, { telegramOnly })
    }
    if (!enabled || !/^[a-z0-9]{15}_[A-Za-z0-9]{32}$/.test(body.token || "")) return conflict()
    const id = body.token.slice(0, 15)
    if (byChat(e.app, chat) || !store.has(key(id))) return conflict()
    let claimed = false
    store.setFunc(key(id), (raw) => {
      if (!raw) return raw
      const current = JSON.parse(raw)
      if (current.expires <= Date.now() || current.chat || current.token !== body.token) return raw
      current.chat = chat
      current.name = /^[a-zA-Z0-9_]{1,32}$/.test(body.name || "") ? "@" + body.name : "ID " + chat
      claimed = true
      return JSON.stringify(current)
    })
    return claimed ? e.json(200, {}) : conflict()
  }

  const id = e.auth.id
  const challenge = pending(id)
  if (action === "status") {
    return e.json(200, { enabled, linked: linked(e.auth), telegramOnly: linked(e.auth) && !e.auth.email(),
      notifications: !!e.auth.getString("telegram_linked_at"), name: challenge?.name || "",
      expires: challenge?.expires || 0 })
  }
  if (action === "resume" && enabled && linked(e.auth) && !e.auth.email()) {
    e.auth.set("telegram_linked_at", new Date().toISOString())
    e.app.save(e.auth)
    return e.json(200, {})
  }
  if (action === "disconnect") {
    e.app.runInTransaction((app) => disconnect(app, app.findRecordById("users", id)))
    return e.json(200, {})
  }
  if (!enabled || linked(e.auth)) return conflict()
  if (action === "connect") {
    const token = id + "_" + $security.randomString(32)
    store.set(key(id), JSON.stringify({ token, expires: Date.now() + 300000 }))
    return e.json(200, { url: "https://t.me/" + username + "?start=" + token })
  }
  if (action === "confirm" && challenge?.chat && challenge.name === body.name) {
    let saved = false
    e.app.runInTransaction((app) => {
      const user = app.findRecordById("users", id)
      if (linked(user) || byChat(app, challenge.chat) || pending(id)?.chat !== challenge.chat) return
      user.set("telegram_id", challenge.chat)
      user.set("telegram_linked_at", new Date().toISOString())
      app.save(user)
      store.remove(key(id))
      saved = true
    })
    return saved ? e.json(200, {}) : conflict()
  }
  return conflict()
}, $apis.requireAuth("users"))
