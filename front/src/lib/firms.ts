import type { Detection, FireSummary } from "@/api/firms"
import { minskDayStart } from "./airHourly"
import { addDays, type Range } from "./airStats"
import { parsePbDate } from "@/api/dates"

export function coverageDays(coverage: FireSummary["coverage"], range: Range, now = Date.now()) {
  const start = minskDayStart(range.from).getTime()
  const end = Math.min(now, minskDayStart(addDays(range.to, 1)).getTime())
  let cursor = start,
    covered = 0
  for (const span of coverage) {
    const from = parsePbDate(span.from)?.getTime()
    const to = parsePbDate(span.to)?.getTime()
    if (from == null || to == null) continue
    covered += Math.max(0, Math.min(end, to) - Math.max(cursor, from))
    cursor = Math.max(cursor, to)
  }
  return { days: Math.floor(covered / 86400000), partial: covered < end - start }
}

export function annualCounts(months: { key: string; count: number }[]) {
  const years = new Map<string, number>()
  for (const m of months) {
    const y = m.key.slice(0, 4)
    years.set(y, (years.get(y) ?? 0) + m.count)
  }
  return Array.from(years, ([key, count]) => ({ key, count }))
}

export const windows = [24, 48, 72, 168] as const
export type Hours = (typeof windows)[number]

export function detections(sites: Detection[], hours: Hours, now: number) {
  return sites.filter((p) => {
    const age = now - Date.parse(p.at)
    return age >= 0 && age <= hours * 3600000
  })
}

type Location = { lon: number; lat: number }

export function nearest<T extends Location>(site: Location, towns: readonly T[]) {
  const rad = Math.PI / 180
  let best: { town: T; km: number } | undefined
  for (const town of towns) {
    const a =
      Math.sin(((site.lat - town.lat) * rad) / 2) ** 2 +
      Math.cos(site.lat * rad) * Math.cos(town.lat * rad) * Math.sin(((site.lon - town.lon) * rad) / 2) ** 2
    const km = 12742 * Math.asin(Math.sqrt(a))
    if (!best || km < best.km) best = { town, km }
  }
  return best
}
