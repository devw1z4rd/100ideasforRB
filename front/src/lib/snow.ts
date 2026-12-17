import { useSyncExternalStore } from "react"
import { useMediaQuery } from "./useMediaQuery"
import { useNow } from "./useNow"

const key = "eco-map-snow"
const month = new Intl.DateTimeFormat("en", { month: "numeric", timeZone: "Europe/Minsk" })

export function snowSeason(now: Date) {
  const m = Number(month.format(now))
  return m === 12 || m === 1
}

function read() {
  try {
    return localStorage.getItem(key) !== "off"
  } catch {
    return true
  }
}

let enabled = read()
const listeners = new Set<() => void>()
function update(value: boolean) {
  enabled = value
  listeners.forEach((notify) => notify())
}

function sync(event: StorageEvent) {
  if (event.key === key || event.key === null) update(read())
}

function subscribe(notify: () => void) {
  listeners.add(notify)
  if (listeners.size === 1) window.addEventListener("storage", sync)
  return () => {
    listeners.delete(notify)
    if (!listeners.size) window.removeEventListener("storage", sync)
  }
}

export function toggleSnow() {
  update(!enabled)
  try {
    localStorage.setItem(key, enabled ? "on" : "off")
  } catch {
    // Keep the in-memory preference when storage is disabled.
  }
}

export function useSnow() {
  const now = useNow()
  const reduced = useMediaQuery("(prefers-reduced-motion: reduce)")
  const on = useSyncExternalStore(subscribe, () => enabled)
  return { available: !reduced && snowSeason(now), on }
}
