import { Radiation } from "lucide-react"
import type { RadiationPost } from "@/api/radiation"
import { parsePbDate } from "@/api/dates"
import { townName } from "@/content/placeNames"
import { map, radiationSource } from "@/content/map"
import { formatNumber } from "@/lib/format"
import { intlLocale, t } from "@/lib/locale"

export type RadiationLayer = {
  posts: readonly RadiationPost[]
  selected?: RadiationPost
  onSelect: (station: string) => void
}

const stamp = new Intl.DateTimeFormat([intlLocale, "ru-RU"], {
  hourCycle: "h23",
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "Europe/Minsk",
})

export function MapMode({ active, onChange }: { active: boolean; onChange: (value: boolean) => void }) {
  const button =
    "flex h-9 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-sm font-medium hover:bg-muted aria-pressed:bg-primary aria-pressed:text-primary-foreground"
  return (
    <div
      role="group"
      aria-label={t("Слой карты", "Слой карты")}
      className="absolute top-3 left-1/2 flex -translate-x-1/2 rounded-xl border border-border bg-background p-1 shadow-sm lg:top-2 lg:-ml-8"
    >
      <button type="button" className={button} aria-pressed={!active} onClick={() => onChange(false)}>
        {t("Обзор", "Агляд")}
      </button>
      <button type="button" className={button} aria-pressed={active} onClick={() => onChange(true)}>
        <Radiation className="size-4" aria-hidden />
        {t("Радиация", "Радыяцыя")}
      </button>
    </div>
  )
}

export function RadiationPanel({
  layer,
  loading,
  error,
  retry,
}: {
  layer: RadiationLayer
  loading: boolean
  error: boolean
  retry: () => void
}) {
  const { posts, selected, onSelect } = layer
  const date = parsePbDate(selected?.observed_at)
  return (
    <section className="shrink-0 border-border bg-background/95 p-4 max-lg:border-t max-lg:pb-[calc(1rem+env(safe-area-inset-bottom))] lg:absolute lg:top-4 lg:right-4 lg:max-h-[calc(100%-5rem)] lg:w-[320px] lg:overflow-auto lg:rounded-xl lg:border lg:p-5">
      <h2 className="text-sm font-medium text-foreground">
        {t("Мощность дозы гамма-излучения", "Магутнасць дозы гама-выпраменьвання")}
      </h2>
      {selected && date && (
        <>
          <div className="mt-2 flex items-center justify-between gap-2">
            <select
              className="min-w-0 rounded-lg border border-border bg-background p-2 text-sm font-medium lg:hidden"
              aria-label={t("Пост наблюдения", "Пост назірання")}
              value={selected.station}
              onChange={(e) => onSelect(e.target.value)}
            >
              {posts.map((p) => (
                <option key={p.station} value={p.station}>
                  {townName(p.station)}
                </option>
              ))}
            </select>
            <span className="hidden font-medium lg:block">{townName(selected.station)}</span>
            <strong className="text-xl font-semibold tabular-nums">
              {formatNumber(selected.dose_rate, 2)} {map.radiationUnit}
            </strong>
          </div>
          <div aria-live="polite" className="mt-1 text-xs text-muted-foreground">
            <time dateTime={date.toISOString()}>{stamp.format(date)}</time>
            {selected.stale && (
              <span className="font-medium"> · {t("Данные устарели", "Даныя састарэлі")}</span>
            )}
          </div>
          <div className="mt-4 hidden border-t border-border pt-2 lg:block">
            {posts.map((p) => (
              <button
                type="button"
                key={p.station}
                aria-pressed={p.station === selected.station}
                className="flex w-full cursor-pointer justify-between rounded-lg px-3 py-2 text-sm tabular-nums hover:bg-muted aria-pressed:bg-muted aria-pressed:font-semibold"
                onClick={() => onSelect(p.station)}
              >
                <span>{townName(p.station)}</span>
                <span>
                  {p.stale && (
                    <span className="mr-2 text-xs text-muted-foreground">{t("Устарело", "Састарэла")}</span>
                  )}
                  {formatNumber(p.dose_rate, 2)}
                </span>
              </button>
            ))}
          </div>
        </>
      )}
      {(error || !selected) && (
        <p role="status" className="mt-2 text-sm">
          {loading
            ? t("Загрузка…", "Загрузка…")
            : error
              ? t("Не удалось обновить данные.", "Не ўдалося абнавіць даныя.")
              : t("Пока нет измерений.", "Пакуль няма вымярэнняў.")}
          {!loading && (
            <button type="button" className="ml-2 cursor-pointer text-link underline" onClick={retry}>
              {t("Повторить", "Паўтарыць")}
            </button>
          )}
        </p>
      )}
      <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
        <a href={radiationSource.url} target="_blank" rel="noreferrer" className="text-link hover:underline">
          {radiationSource.publisher}
        </a>
        {" · "}
        {t("Данные постов наблюдения", "Даныя пастоў назірання")}
        <span className="mt-1 block text-[10px] leading-tight lg:hidden">{map.baseAttribution}</span>
      </p>
    </section>
  )
}
