import { pb } from "./pb"

const publicPaths = new Set([
  "/",
  "/reports",
  "/reports/new",
  "/data",
  "/open-data",
  "/about",
  "/developers",
  "/kb",
  "/news",
  "/results",
  "/compare",
])

// Never pass a browser URL to the collector. Report links can contain private access keys.
export function analyticsPath(path: string) {
  if (publicPaths.has(path)) return path
  if (/^\/(news|kb)\/[^/]+$/.test(path)) return "/" + path.split("/")[1] + "/article"
  return null
}

type EventName =
  | "report-start"
  | "report-sent"
  | "legend"
  | "town-details"
  | "region-details"
  | `town:${string}`
  | `section:${string}`

export function track(name?: EventName) {
  const website = import.meta.env.VITE_UMAMI_WEBSITE_ID
  const endpoint = import.meta.env.VITE_UMAMI_ENDPOINT
  if (!website || !endpoint || navigator.doNotTrack === "1") return
  const role = pb.authStore.record?.role
  if (role === "admin" || role === "moderator") return
  const url = analyticsPath(location.pathname)
  if (!url) return
  let referrer: string | undefined
  if (document.referrer && URL.canParse?.(document.referrer)) {
    const source = new URL(document.referrer)
    if (source.origin !== location.origin && /^https?:$/.test(source.protocol)) referrer = source.origin
  }
  const payload = {
    website,
    url,
    name,
    referrer,
    hostname: location.hostname,
    screen: `${screen.width}x${screen.height}`,
    language: navigator.language,
  }
  // Analytics failures must never block navigation or submitting a report.
  void fetch(endpoint, {
    method: "POST",
    credentials: "omit",
    referrerPolicy: "no-referrer",
    keepalive: true,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type: "event", payload }),
  }).catch(() => {})
}
