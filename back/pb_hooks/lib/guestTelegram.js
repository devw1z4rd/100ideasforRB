const collection = "report_subscriptions"
const key = (id) => "telegram:report:" + id

function subscription(app, id) {
  return app.findRecordsByFilter(collection, "report = {:id}", "", 1, 0, { id })[0]
}

function username() {
  const name = $os.getenv("TELEGRAM_BOT_USERNAME")
  return $os.getenv("TELEGRAM_BOT_USER_ID") && /^[a-zA-Z0-9_]{5,32}$/.test(name) ? name : ""
}

function state(app, report) {
  if (report.getString("author") || !report.getString("access_key")) return "off"
  if (subscription(app, report.id)) return "subscribed"
  return username() && !["resolved", "rejected"].includes(report.getString("status")) ? "available" : "off"
}

function issue(app, report) {
  const token = "g_" + report.id + "_" + $security.randomString(32)
  app.store().set(key(report.id), JSON.stringify({
    token, expires: Date.now() + 300000, hash: $security.sha256(report.getString("access_key")),
  }))
  return "https://t.me/" + username() + "?start=" + token
}

function subscribe(app, token, chat) {
  if (typeof token !== "string" || !/^g_[a-z0-9]{15}_[A-Za-z0-9]{32}$/.test(token)) return null
  const id = token.slice(2, 17)
  const store = app.store()
  let result = null
  app.runInTransaction((tx) => {
    const raw = store.get(key(id))
    if (!raw) return
    const challenge = JSON.parse(raw)
    if (challenge.token !== token || challenge.expires <= Date.now()) return
    const report = tx.findRecordsByFilter("reports", "id = {:id}", "", 1, 0, { id })[0]
    if (!report || state(tx, report) !== "available" ||
        challenge.hash !== $security.sha256(report.getString("access_key"))) return
    const record = new Record(tx.findCollectionByNameOrId(collection))
    record.set("report", id)
    record.set("chat", chat)
    tx.save(record)
    store.remove(key(id))
    result = { report: id, status: report.getString("status"), category: report.getString("category") }
  })
  return result
}

function stop(app, chat, id) {
  const filter = id ? "chat = {:chat} && report = {:id}" : "chat = {:chat}"
  for (const record of app.findRecordsByFilter(collection, filter, "", 0, 0, { chat, id: id || "" })) {
    app.delete(record)
  }
}

module.exports = { subscription, state, issue, subscribe, stop }
