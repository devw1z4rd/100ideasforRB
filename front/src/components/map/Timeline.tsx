import { useEffect, useMemo, useState } from "react"
import { createPortal } from "react-dom"
import { Marker, useMap } from "react-map-gl/maplibre"
import {
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  CalendarDays,
  ChevronDown,
  Info,
  ChartNoAxesCombined,
} from "lucide-react"
import { useTimeline } from "@/api/timeline"
import { minskDay } from "@/api/dates"
import { Tooltip } from "@/components/ui/tooltip"
import { pollutants } from "@/content/air"
import { townName } from "@/content/placeNames"
import { addDays, minskToday, type Range } from "@/lib/airStats"
import { formatDate, formatNumber } from "@/lib/format"
import { intlLocale, t } from "@/lib/locale"
import { framesFor, metrics, validPeriod, type Metric } from "@/lib/timeline"
import { useNow } from "@/lib/useNow"
import { cn } from "@/lib/utils"
import type { MapTown } from "./types"

const compactDate = new Intl.DateTimeFormat(intlLocale, { day: "numeric", month: "short", timeZone: "UTC" })
const small = (day: string) => compactDate.format(new Date(day)).replace(/\.$/, "")
const field = "h-9 min-w-0 rounded-lg border border-input bg-background px-2 text-sm"
const action =
  "grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg hover:bg-muted disabled:opacity-40"
const empty = t("Нет данных", "Няма даных")
const clock = t("По дням", "Па днях")
const period = (to: string, length: number) => ({ from: addDays(to, 1 - length), to })
const major = new Set(["Гомель", "Жлобин", "Мозырь", "Брагин", "Житковичи"].map(townName))

export default function Timeline({
  panel,
  onSelect,
  towns,
  districtTown,
}: {
  onSelect: () => void
  panel: HTMLDivElement
  towns: readonly MapTown[]
  districtTown: ReadonlyMap<string, string>
}) {
  const end = addDays(minskToday(useNow()), -1)
  const [range, setRange] = useState(() => period(end, 30))
  const [metric, setMetric] = useState<Metric>("aqi")
  const [index, setIndex] = useState(0)
  const [playing, play] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [picked, pick] = useState("")
  const [calendar, setCalendar] = useState(false)
  const [info, setInfo] = useState(false)
  const [invalid, setInvalid] = useState(false)
  const { air, levels, posts, fire, loading, error, retry } = useTimeline(metric, range)
  const water = metric === "water",
    fires = metric === "fires"
  const pollutant = pollutants.find((p) => p.key === metric)
  const unit = water ? "см" : fires ? t("отм.", "адзн.") : pollutant ? "мкг/м³" : "AQI"
  const print = (v: number) => formatNumber(v, pollutant ? 1 : 0)
  const places = useMemo(
    () => (water ? (posts ?? []).map((p) => ({ ...p, name: p.river + " · " + townName(p.name) })) : towns),
    [water, posts, towns],
  )
  const target =
    places.find((p) => p.id === picked) ??
    places.find((p) => p.name.endsWith(townName("Гомель"))) ??
    places[0]
  const { current: map } = useMap()
  const [zoom, setZoom] = useState(map?.getZoom() ?? 0)
  useEffect(() => {
    if (!map) return
    const update = () => setZoom(map.getZoom())
    update()
    map.on("zoomend", update)
    return () => {
      map.off("zoomend", update)
    }
  }, [map])
  // Collapse labels in crowded areas until the user zooms in.
  const crowded = useMemo(() => {
    const pixels = (512 * 2 ** zoom) / 360
    const size = pollutant ? 46 : water ? 38 : 32
    return new Set(
      places
        .filter((p) =>
          places.some(
            (q) =>
              q.id !== p.id &&
              Math.hypot(
                ((q.lon - p.lon) * pixels) / size,
                ((q.lat - p.lat) * pixels) / (Math.cos((p.lat * Math.PI) / 180) * 28),
              ) < 1,
          ),
        )
        .map((p) => p.id),
    )
  }, [places, zoom, pollutant, water])
  const frames = useMemo(
    () => framesFor(range, metric, air, levels, fire, districtTown, posts),
    [range, metric, air, levels, fire, districtTown, posts],
  )
  const last = frames.length - 1
  const frame = frames[index]
  const current = target && frame.values.get(target.id)
  const series = frames.map((f) => target && f.values.get(target.id))
  const base = water ? Math.min(0, ...series.map((v) => v?.value ?? 0)) : 0
  const peak = Math.max(1, ...series.map((v) => (v?.value ?? base) - base))
  const available = frames.some((f) => f.values.size)
  const jump = (n: number) => {
    play(false)
    setIndex(n)
  }
  const change = (next: Range) => {
    play(false)
    if (!validPeriod(next, end)) {
      setInvalid(true)
      return
    }
    setCalendar(false)
    setInvalid(false)
    setRange(next)
    setIndex(0)
  }
  useEffect(() => {
    if (!playing) return
    if (error || loading || index >= last) {
      play(false)
      return
    }
    const timer = window.setTimeout(() => setIndex(index + 1), 1000 / speed)
    return () => window.clearTimeout(timer)
  }, [playing, index, last, speed, error, loading])
  useEffect(() => {
    const stop = () => {
      if (document.hidden) play(false)
    }
    document.addEventListener("visibilitychange", stop)
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) play(false)
    })
    observer.observe(panel)
    return () => {
      document.removeEventListener("visibilitychange", stop)
      observer.disconnect()
    }
  }, [panel])
  const latest = fire?.last && minskDay(fire.last.at)
  const source = water
    ? t(
        "Белгидромет · 08:00 · см над нулём каждого поста",
        "Белгідрамет · 08:00 · см над нулём кожнага паста",
      )
    : fires
      ? t(
          "NASA FIRMS · отметки по районам, Гомель вместе с районом. Пожар требует подтверждения.",
          "NASA FIRMS · адзнакі па раёнах, Гомель разам з раёнам. Пажар патрабуе пацвярджэння.",
        )
      : t("Модель CAMS / Open-Meteo · центры городов", "Мадэль CAMS / Open-Meteo · цэнтры гарадоў")
  const legend = water
    ? t(
        "Цвет по порогам поста · зелёный — без превышений, жёлтый — низкий, оранжевый — пойма, красный — опасный",
        "Колер па парогах паста · зялёны — без перавышэнняў, жоўты — нізкі, аранжавы — пойма, чырвоны — небяспечны",
      )
    : fires
      ? t("Жёлтый · 1–9, красный · 10 и более", "Жоўты · 1–9, чырвоны · 10 і больш")
      : pollutant
        ? t("ВОЗ 2021 · ориентир за сутки", "СААЗ 2021 · арыенцір за суткі") +
          " " +
          pollutant.norm +
          " " +
          unit +
          t(" · жёлтый выше, красный выше вдвое", " · жоўты вышэй, чырвоны вышэй удвая")
        : t(
            "US AQI · зелёный до 50, жёлтый до 100, оранжевый до 150, красный от 151",
            "US AQI · зялёны да 50, жоўты да 100, аранжавы да 150, чырвоны ад 151",
          )
  const label = playing ? t("Пауза", "Паўза") : t("Воспроизвести", "Прайграць")
  const percent = last ? (index / last) * 100 : 0
  return (
    <>
      {!loading &&
        !error &&
        places.map((p) => {
          const value = frame.values.get(p.id),
            selected = p.id === target?.id
          const text = value ? print(value.value) : "—"
          const dot = crowded.has(p.id) && !selected
          const hint = p.name + " · " + (value ? text + " " + unit : empty)
          return (
            <Marker
              key={p.id}
              longitude={p.lon}
              latitude={p.lat}
              style={{ zIndex: selected ? 3 : value ? 2 : 1 }}
            >
              <Tooltip content={hint} side="top">
                <button
                  type="button"
                  aria-label={hint}
                  aria-pressed={selected}
                  onClick={(e) => {
                    e.stopPropagation()
                    onSelect()
                    pick(p.id)
                  }}
                  className={cn(
                    "relative grid h-6 min-w-6 cursor-pointer place-items-center rounded-full border border-background bg-muted px-1 text-[11px] font-semibold tabular-nums shadow-sm lg:h-8 lg:min-w-8 lg:px-2 lg:text-sm",
                    dot && "size-3.5 min-w-0 p-0 lg:size-4 lg:min-w-0 lg:p-0",
                    selected && "ring-2 ring-foreground ring-offset-1 ring-offset-background",
                  )}
                  style={
                    value
                      ? {
                          backgroundColor: "var(--aqi-" + value.tone + "-surface)",
                          color: "var(--aqi-" + value.tone + "-ink)",
                        }
                      : undefined
                  }
                >
                  {!dot && text}
                  {!dot && (selected || major.has(p.name)) && (
                    <span
                      aria-hidden
                      className={cn(
                        "pointer-events-none absolute top-full mt-1 rounded bg-background/90 px-1 text-xs whitespace-nowrap text-foreground",
                        !selected && "hidden lg:block",
                      )}
                    >
                      {p.name}
                    </span>
                  )}
                </button>
              </Tooltip>
            </Marker>
          )
        })}
      {createPortal(
        <section
          aria-label={clock}
          className="dark space-y-2 px-4 py-2 text-foreground lg:space-y-5 lg:rounded-3xl lg:border lg:border-foreground/10 lg:bg-background/90 lg:p-5 lg:backdrop-blur-xl"
        >
          <div className="hidden items-center gap-2 lg:flex">
            <ChartNoAxesCombined className="size-5 text-aqi-good" />
            <h2 className="font-semibold">{clock}</h2>
            <button
              type="button"
              aria-label={t("Как читать карту", "Як чытаць карту")}
              aria-expanded={info}
              className="ml-auto cursor-pointer text-muted-foreground hover:text-foreground"
              onClick={() => setInfo(!info)}
            >
              <Info className="size-4" />
            </button>
          </div>
          <div className="flex items-center gap-2">
            <label className="relative min-w-0 flex-1">
              <select
                aria-label={t("Показатель", "Паказчык")}
                className="h-9 w-full cursor-pointer appearance-none rounded-xl bg-muted pr-6 pl-3 text-xs font-medium"
                value={metric}
                onChange={(e) => {
                  play(false)
                  setMetric(e.target.value as Metric)
                }}
              >
                {metrics.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute top-3 right-2 size-3.5" />
            </label>
            <button
              type="button"
              aria-label={t("Период", "Перыяд")}
              aria-expanded={calendar}
              className="flex h-9 cursor-pointer items-center gap-1.5 rounded-xl bg-muted px-2.5 text-xs font-medium hover:bg-foreground/15"
              onClick={() => {
                play(false)
                setCalendar(!calendar)
                setInvalid(false)
              }}
            >
              <CalendarDays className="size-3.5" />
              {[7, 30, 90]
                .find((n) => range.from === period(end, n).from && range.to === end)
                ?.toString()
                .concat(t(" дн.", " дз.")) ?? t("Даты", "Даты")}
            </button>
            <button
              type="button"
              className="cursor-pointer lg:hidden"
              aria-label={t("Как читать карту", "Як чытаць карту")}
              aria-expanded={info}
              onClick={() => setInfo(!info)}
            >
              <Info className="size-4" />
            </button>
          </div>
          {calendar && (
            <form
              className="space-y-2 rounded-xl bg-muted/60 p-2"
              onSubmit={(e) => {
                e.preventDefault()
                const d = new FormData(e.currentTarget)
                change({ from: String(d.get("from")), to: String(d.get("to")) })
              }}
            >
              <div className="flex gap-1">
                {[7, 30, 90].map((n) => (
                  <button
                    type="button"
                    key={n}
                    className="h-8 flex-1 cursor-pointer rounded-lg bg-background text-xs hover:text-aqi-good"
                    onClick={() => change(period(end, n))}
                  >
                    {n}
                    {t(" дн.", " дз.")}
                  </button>
                ))}
              </div>
              <div className="flex gap-1">
                {(["from", "to"] as const).map((k) => (
                  <input
                    key={k}
                    className={cn(field, "w-0 flex-1 px-1 text-xs")}
                    type="date"
                    name={k}
                    aria-label={k === "from" ? t("Начало", "Пачатак") : t("Конец", "Канец")}
                    required
                    min="2020-01-01"
                    max={end}
                    defaultValue={range[k]}
                  />
                ))}
              </div>
              {invalid && (
                <p role="alert" className="text-xs">
                  {t("Выберите от 1 до 90 дней по порядку.", "Выберыце ад 1 да 90 дзён па парадку.")}
                </p>
              )}
              <button className="h-8 w-full cursor-pointer rounded-lg bg-primary text-xs font-semibold text-primary-foreground">
                {t("Применить", "Ужыць")}
              </button>
            </form>
          )}
          <div>
            <div className="mb-1 flex items-baseline justify-between lg:mb-4">
              <h3 className="text-base font-semibold tracking-tight tabular-nums lg:text-xl">
                {formatDate(frame.day)}
              </h3>
              <span className="text-xs text-muted-foreground tabular-nums">
                {index + 1} / {frames.length}
              </span>
            </div>
            <div className="relative mx-2 h-8 lg:h-16">
              <div
                aria-hidden
                className="pointer-events-none absolute inset-x-0 top-0 bottom-2 flex items-end justify-between"
              >
                {series.map((v, i) => (
                  <span
                    key={frames[i].day}
                    className="rounded-t-sm bg-muted"
                    style={{
                      width: Math.min(5, 72 / frames.length) + "%",
                      height: v ? Math.max(9, ((v.value - base) / peak) * 100) + "%" : "2px",
                      background: v ? "var(--aqi-" + v.tone + ")" : undefined,
                      opacity: i <= index ? 1 : 0.45,
                    }}
                  />
                ))}
              </div>
              <div aria-hidden className="absolute inset-x-0 bottom-1 h-0.5 bg-foreground/20">
                <div className="h-full bg-foreground" style={{ width: percent + "%" }} />
              </div>
              <input
                aria-label={t("День на шкале", "Дзень на шкале")}
                type="range"
                min="0"
                max={last}
                disabled={!last}
                value={index}
                aria-valuetext={formatDate(frame.day)}
                onChange={(e) => jump(Number(e.target.value))}
                className="absolute -inset-x-2 -bottom-[11px] h-8 w-[calc(100%+1rem)] cursor-pointer appearance-none bg-transparent accent-primary [&::-webkit-slider-thumb]:size-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-background [&::-webkit-slider-thumb]:bg-foreground"
              />
            </div>
            <div className="mt-1 hidden justify-between text-xs text-muted-foreground lg:flex">
              <span>{small(range.from)}</span>
              <span>{small(range.to)}</span>
            </div>
          </div>
          <div className="relative flex items-center justify-center gap-2">
            <button
              type="button"
              disabled={!index}
              aria-label={t("Предыдущий день", "Папярэдні дзень")}
              className={action}
              onClick={() => jump(index - 1)}
            >
              <ChevronLeft className="size-5" />
            </button>
            <button
              type="button"
              disabled={loading || error || !last || !available}
              aria-label={label}
              onClick={() => {
                if (index === last) setIndex(0)
                play(!playing)
              }}
              className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-full bg-(--aqi-good-surface) text-(--aqi-good-ink) hover:brightness-110 disabled:opacity-40 lg:size-12"
            >
              {playing ? (
                <Pause className="size-4" fill="currentColor" />
              ) : (
                <Play className="ml-0.5 size-4" fill="currentColor" />
              )}
            </button>
            <button
              type="button"
              disabled={index === last}
              aria-label={t("Следующий день", "Наступны дзень")}
              className={action}
              onClick={() => jump(index + 1)}
            >
              <ChevronRight className="size-5" />
            </button>
            <select
              aria-label={t("Скорость", "Хуткасць")}
              className="absolute right-0 h-8 cursor-pointer appearance-none rounded-lg bg-muted px-2 text-center text-xs tabular-nums"
              value={speed}
              onChange={(e) => setSpeed(Number(e.target.value))}
            >
              {[0.5, 1, 2, 4].map((v) => (
                <option key={v} value={v}>
                  {v}×
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-2 border-t border-border pt-2 lg:pt-4">
            <span
              className="size-2 shrink-0 rounded-full bg-muted-foreground"
              style={current ? { backgroundColor: "var(--aqi-" + current.tone + ")" } : undefined}
            />
            {target && (
              <label className="relative min-w-0 flex-1">
                <select
                  aria-label={t("Место на карте", "Месца на карце")}
                  className="w-full cursor-pointer appearance-none truncate bg-background/0 pr-5 text-sm font-medium [&>option]:bg-background"
                  value={target.id}
                  onChange={(e) => pick(e.target.value)}
                >
                  {places.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute top-1.5 right-1 size-3.5 text-muted-foreground" />
              </label>
            )}
            <strong className="shrink-0 text-sm tabular-nums">
              {loading ? (
                t("Загрузка…", "Загрузка…")
              ) : error ? (
                <button className="cursor-pointer underline" onClick={retry}>
                  {t("Ошибка · повторить", "Памылка · паўтарыць")}
                </button>
              ) : current ? (
                print(current.value) +
                " " +
                unit +
                (current.change != null ? " (" + (current.change > 0 ? "+" : "") + current.change + ")" : "")
              ) : (
                empty
              )}
            </strong>
          </div>
          {fires && frame.partial && <p className="text-xs">{t("Неполные данные", "Няпоўныя даныя")}</p>}
          {fires && latest && latest < range.from && (
            <button
              type="button"
              className="cursor-pointer text-xs underline"
              onClick={() => change(period(latest, 30))}
            >
              {t("К последней отметке", "Да апошняй адзнакі")} · {formatDate(latest)}
            </button>
          )}
          <p className="text-[11px] leading-4 text-muted-foreground">{source}</p>
          {info && (
            <p className="text-xs text-muted-foreground">
              {legend}.{" "}
              {t(
                "График показывает выбранное место. Прочерк означает пропуск.",
                "Графік паказвае выбранае месца. Працяжнік азначае пропуск.",
              )}
            </p>
          )}
        </section>,
        panel,
      )}
    </>
  )
}
