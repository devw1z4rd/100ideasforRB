import type { FireHistory, FireSummary } from "@/api/firms"
import { minskDay } from "@/api/dates"
import { districtLabel } from "@/content/placeNames"
import { addDays, type Range } from "@/lib/airStats"
import { annualCounts, coverageDays } from "@/lib/firms"
import { intlLocale, t } from "@/lib/locale"

export type ArchiveProps = {
  archive: Range | null
  history?: FireHistory
  latest?: FireSummary
  historyError: boolean
  density: boolean
  onArchive: (range: Range, dense: boolean, id?: string) => void
}

const button =
  "h-9 flex-1 cursor-pointer rounded-md text-xs font-medium aria-pressed:bg-primary aria-pressed:text-primary-foreground"
const row = "flex rounded-lg bg-muted p-1"
const start = "2020-01-01"
const month = new Intl.DateTimeFormat(intlLocale, { month: "long", timeZone: "UTC" })
const partial = t("Данные за период неполные", "Даныя за перыяд няпоўныя")
export default function FireArchive({
  archive,
  history,
  latest,
  historyError,
  density,
  onArchive,
  now,
  quiet,
  districts,
}: ArchiveProps & { now: number; quiet: boolean; districts: Map<string, string> }) {
  const today = minskDay(new Date(now).toISOString())
  const last = latest?.last
  const name = (key: string) => districtLabel(districts.get(key) ?? "")
  const day = last ? minskDay(last.at) : ""
  const presets = [30, 90, 365, 0]
  return (
    <>
      {!archive && quiet && last && (
        <div className="space-y-1 rounded-lg bg-muted p-3">
          <p className="font-semibold">{t("Последняя отметка в архиве", "Апошняя адзнака ў архіве")}</p>
          <p>
            {name(last.district)} ·{" "}
            {new Date(last.at).toLocaleString(intlLocale, {
              dateStyle: "short",
              timeStyle: "short",
              timeZone: "Europe/Minsk",
            })}
          </p>
          {coverageDays(latest.coverage, { from: day, to: today }, now).partial && (
            <p className="text-xs text-muted-foreground">
              {t("После этой даты в архиве есть пропуски.", "Пасля гэтай даты ў архіве ёсць пропускі.")}
            </p>
          )}
          <button
            type="button"
            className="cursor-pointer text-link underline"
            onClick={() => onArchive({ from: day, to: day }, false, last.id)}
          >
            {t("Показать на карте", "Паказаць на карце")}
          </button>
        </div>
      )}
      {!archive && historyError && <p>{t("Архив недоступен", "Архіў недаступны")}</p>}
      <div className={row}>
        {presets.map((n, i) => {
          const from = n ? addDays(today, 1 - n) : start
          return (
            <button
              type="button"
              key={n}
              className={button}
              aria-pressed={archive?.from === from && archive.to === today}
              onClick={() => onArchive({ from, to: today }, true)}
            >
              {[t("30 дней", "30 дзён"), t("90 дней", "90 дзён"), t("Год", "Год"), t("С 2020", "З 2020")][i]}
            </button>
          )
        })}
      </div>
      {archive && (
        <>
          <form
            className="flex flex-wrap gap-1"
            key={archive.from + archive.to}
            onSubmit={(e) => {
              e.preventDefault()
              const data = new FormData(e.currentTarget)
              const from = String(data.get("from")),
                to = String(data.get("to"))
              onArchive(from <= to ? { from, to } : { from: to, to: from }, density)
            }}
          >
            {(["from", "to"] as const).map((k) => (
              <input
                key={k}
                type="date"
                name={k}
                aria-label={k === "from" ? t("Начало", "Пачатак") : t("Конец", "Канец")}
                required
                min={start}
                max={today}
                defaultValue={archive[k]}
                className="h-9 min-w-0 flex-1 rounded-md border border-input bg-background px-1 text-xs"
              />
            ))}
            <button className="cursor-pointer text-xs text-link underline">{t("Применить", "Ужыць")}</button>
          </form>
          {history ? (
            <>
              <div className={row}>
                {[false, true].map((d) => (
                  <button
                    type="button"
                    key={String(d)}
                    className={button}
                    aria-pressed={density === d}
                    onClick={() => onArchive(archive, d)}
                  >
                    {d ? t("Плотность", "Шчыльнасць") : t("Точки", "Пункты")}
                  </button>
                ))}
              </div>
              <div role="status" className="space-y-1">
                <p className="font-medium">
                  {history.coverage.length
                    ? t("Отметок", "Адзнак") + " · " + history.total
                    : t("Нет данных за период", "Няма даных за перыяд")}
                </p>
                {history.coverage.length > 0 && coverageDays(history.coverage, archive, now).partial && (
                  <p className="text-xs">{partial}</p>
                )}
                {history.total > 0 && (
                  <p className="text-xs text-muted-foreground">
                    {density
                      ? t(
                          "Чем темнее красный, тем больше отметок рядом.",
                          "Чым цямнейшы чырвоны, тым больш адзнак побач.",
                        )
                      : history.total > history.sites.length
                        ? t(
                            "На карте последние 300 отметок. Сузьте период для просмотра остальных.",
                            "На карце апошнія 300 адзнак. Звузьце перыяд для прагляду астатніх.",
                          )
                        : ""}
                  </p>
                )}
              </div>
              {history.total > 0 && (
                <details className="space-y-2 text-sm tabular-nums">
                  <summary className="cursor-pointer font-medium">
                    {t("По годам, месяцам и районам", "Па гадах, месяцах і раёнах")}
                  </summary>
                  {annualCounts(history.months).map((y) => (
                    <details key={y.key}>
                      <summary className="cursor-pointer">
                        {y.key} · {y.count}
                      </summary>
                      {history.months
                        .filter((m) => m.key.startsWith(y.key))
                        .map((m) => (
                          <div key={m.key} className="flex justify-between pl-4">
                            {month.format(new Date(m.key + "-01"))}
                            <span>{m.count}</span>
                          </div>
                        ))}
                    </details>
                  ))}
                  <div className="border-t border-border pt-2">
                    {history.districts.map((d) => (
                      <div key={d.key} className="flex justify-between">
                        {name(d.key)}
                        <span>{d.count}</span>
                      </div>
                    ))}
                  </div>
                </details>
              )}
              {history.coverage.length > 0 && (
                <details className="text-xs text-muted-foreground">
                  <summary className="cursor-pointer">
                    {t("Периоды источников · UTC", "Перыяды крыніц · UTC")}
                  </summary>
                  {history.coverage.map((c) => (
                    <p key={c.feed + c.from}>
                      {c.feed === "archive" ? "NOAA-20" : "NOAA-20/21"} · {c.from.slice(0, 10)} –{" "}
                      {new Date(Date.parse(c.to.replace(" ", "T")) - 1).toISOString().slice(0, 10)}
                    </p>
                  ))}
                </details>
              )}
            </>
          ) : (
            !historyError && t("Загружаем архив…", "Загружаем архіў…")
          )}
        </>
      )}
    </>
  )
}
