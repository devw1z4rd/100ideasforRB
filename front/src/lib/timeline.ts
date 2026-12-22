import type { DailyRow, Pollutant, Range } from "./airStats"
import { addDays, daysBetween, normLevel } from "./airStats"
import type { FireDays } from "@/api/timeline"
import { coverageDays } from "./firms"
import { aqiCategory, type AqiLevel } from "./aqi"
import { pollutants } from "@/content/air"
import { riverStatus, type RiverPost } from "./rivers"
import { t } from "./locale"

export type Metric = "aqi" | Pollutant | "water" | "fires"
export const metrics: { id: Metric; label: string }[] = [
  { id: "aqi", label: t("AQI · максимум", "AQI · максімум") },
  ...pollutants.map((p) => ({ id: p.key, label: p.label + t(" · среднее", " · сярэдняе") })),
  { id: "water", label: t("Уровень воды", "Узровень вады") },
  { id: "fires", label: t("Пожары · отметки", "Пажары · адзнакі") },
]
export const MAX_DAYS = 90
export function validPeriod({ from, to }: Range, end: string) {
  return from >= "2020-01-01" && from <= to && to <= end && to < addDays(from, MAX_DAYS)
}
export type Reading = { value: number; tone: AqiLevel; change?: number }
type Frame = { day: string; values: Map<string, Reading>; partial: boolean }
export function framesFor(
  range: Range,
  metric: Metric,
  air: DailyRow[] | undefined,
  levels: { post: string; level: number; change: number; day: string }[] | undefined,
  fire: FireDays | undefined,
  districtTown: ReadonlyMap<string, string>,
  posts: RiverPost[] = [],
) {
  const frames: Frame[] = daysBetween(range.from, range.to).map((day) => ({
    day,
    values: new Map(),
    partial: false,
  }))
  const index = new Map(frames.map((f) => [f.day, f]))
  if (metric === "water") {
    const stations = new Map(posts.map((p) => [p.id, p]))
    for (const row of levels ?? []) {
      const post = stations.get(row.post)
      if (!post) continue
      const tone = ({ low: "moderate", normal: "good", flood: "usg", danger: "unhealthy" } as const)[
        riverStatus(row.level, post)
      ]
      index.get(row.day)?.values.set(row.post, { value: row.level, change: row.change, tone })
    }
  } else if (metric === "fires") {
    if (!fire) return frames
    for (const f of frames) {
      const coverage = coverageDays(fire.coverage, { from: f.day, to: f.day })
      f.partial = coverage.partial
      if (!coverage.partial)
        for (const id of districtTown.values()) f.values.set(id, { value: 0, tone: "good" })
    }
    // Gomel city and its surrounding district use one marker.
    for (const row of fire.days) {
      const f = index.get(row.day),
        id = districtTown.get(row.district)
      if (!f || !id) continue
      const value = (f.values.get(id)?.value ?? 0) + row.count
      f.values.set(id, { value, tone: value >= 10 ? "unhealthy" : "moderate" })
    }
  } else {
    const norm = pollutants.find((p) => p.key === metric)?.norm
    for (const row of air ?? []) {
      const value = metric === "aqi" ? row.aqi_max : row[`${metric}_avg`]
      const tone = norm
        ? ({ ok: "good", elevated: "moderate", high: "unhealthy" } as const)[normLevel(value, norm)]
        : aqiCategory(value)?.level
      if (tone) index.get(row.day)?.values.set(row.point, { value, tone })
    }
  }
  return frames
}
