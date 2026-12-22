import { Flame, ZoomIn, ZoomOut } from "lucide-react"
import { Link } from "react-router"
import FireArchive, { type ArchiveProps } from "./FireArchive"
import type { Detection, FireHistory } from "@/api/firms"
import type { WindSite } from "@/api/mapLayers"
import type { MapTown } from "@/components/map/types"
import { districtLabel, townName } from "@/content/placeNames"
import { firmsSource } from "@/content/map"
import { nearest, windows, type Hours } from "@/lib/firms"
import { formatNumber } from "@/lib/format"
import { intlLocale, t } from "@/lib/locale"

export type FireLayer = {
  grid?: FireHistory["grid"]
  sites: Detection[]
  selected?: Detection
  onSelect: (id: string) => void
  closeUp: boolean
  setCloseUp: (value: boolean) => void
  wind?: WindSite[]
}

const confidence = {
  low: t("низкая", "нізкая"),
  nominal: t("номинальная", "намінальная"),
  high: t("высокая", "высокая"),
}
const time = new Intl.DateTimeFormat(intlLocale, {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "Europe/Minsk",
  hourCycle: "h23",
})
const stamp = (value: string) => time.format(new Date(value))
const satellite = (p: Detection) => (p.satellite === "N20" ? "NOAA-20" : "NOAA-21")

type Props = ArchiveProps & {
  layer: FireLayer
  hours: Hours
  onHours: (h: Hours) => void
  districts: Map<string, string>
  towns: MapTown[]
  fetchedAt?: string
  now: number
  error: boolean
  retry: () => void
  withWind: boolean
  toggleWind: () => void
  wind?: { period: string; sites: WindSite[] }
  windFailed: boolean
}

export default function FirePanel({
  layer,
  hours,
  onHours,
  districts,
  towns,
  fetchedAt,
  now,
  error,
  retry,
  withWind,
  toggleWind,
  wind,
  windFailed,
  ...archiveProps
}: Props) {
  const { sites, selected: p, closeUp } = layer
  const near = p && nearest(p, towns)
  const reference = p ?? towns.find((t) => t.name === townName("Гомель")) ?? towns[0]
  const origin = wind && reference && nearest(reference, wind.sites)
  const stale = fetchedAt && now - Date.parse(fetchedAt) > 3600000
  const Zoom = closeUp ? ZoomOut : ZoomIn
  return (
    <section className="shrink-0 space-y-3 overflow-auto border-border bg-background/95 p-4 text-sm max-lg:max-h-[43svh] max-lg:border-t max-lg:pb-[calc(1rem+env(safe-area-inset-bottom))] lg:absolute lg:top-4 lg:right-4 lg:max-h-[calc(100%-5rem)] lg:w-[320px] lg:rounded-xl lg:border lg:p-5">
      <h2 className="flex items-center gap-2 font-semibold">
        <Flame className="size-5 text-aqi-usg" aria-hidden />
        {t("Термические аномалии", "Тэрмічныя анамаліі")}
      </h2>
      <div
        role="group"
        aria-label={t("Период наблюдений", "Перыяд назіранняў")}
        className="flex rounded-lg bg-muted p-1"
      >
        {windows.map((n) => (
          <button
            type="button"
            key={n}
            aria-pressed={!archiveProps.archive && hours === n}
            onClick={() => onHours(n)}
            className="h-9 flex-1 cursor-pointer rounded-md text-xs font-medium aria-pressed:bg-primary aria-pressed:text-primary-foreground"
          >
            {n === 168 ? t("7 дней", "7 дзён") : n + t(" ч", " г")}
          </button>
        ))}
      </div>
      <div role="status" className="space-y-1">
        {error && (
          <p>
            {t("Не удалось получить данные.", "Не ўдалося атрымаць даныя.")}{" "}
            <button type="button" className="cursor-pointer underline" onClick={retry}>
              {t("Повторить", "Паўтарыць")}
            </button>
          </p>
        )}
        {!archiveProps.archive && stale && (
          <p className="font-medium text-aqi-moderate">{t("Данные устарели", "Даныя састарэлі")}</p>
        )}
        {archiveProps.archive ? null : fetchedAt ? (
          <>
            <p className="font-medium">
              {sites.length
                ? t("Отметок в области", "Адзнак у вобласці") + " · " + sites.length
                : stale || error
                  ? t("Нет свежей сводки", "Няма свежай зводкі")
                  : t("За этот период в области нет отметок", "За гэты перыяд у вобласці няма адзнак")}
            </p>
            <p className="text-xs text-muted-foreground">
              {t("Загружено", "Загружана")} {stamp(fetchedAt)} · {t("Минск", "Мінск")}
            </p>
          </>
        ) : (
          !error && t("Получаем данные FIRMS…", "Атрымліваем даныя FIRMS…")
        )}
      </div>
      <FireArchive {...archiveProps} districts={districts} now={now} quiet={!sites.length} />
      {p && (
        <div className="space-y-2 border-y border-border py-3">
          <div className="flex gap-2">
            <select
              aria-label={t("Наблюдение", "Назіранне")}
              className="h-10 min-w-0 flex-1 rounded-lg border border-input bg-background px-2 text-sm"
              value={p.id}
              onChange={(e) => layer.onSelect(e.target.value)}
            >
              {sites.map((site, i) => (
                <option key={site.id} value={site.id}>
                  {i + 1} · {stamp(site.at)} · {satellite(site)}
                </option>
              ))}
            </select>
            <button
              type="button"
              aria-label={
                closeUp ? t("Вся область", "Уся вобласць") : t("Приблизить точку", "Наблізіць пункт")
              }
              className="grid size-10 cursor-pointer place-items-center rounded-lg border border-input"
              onClick={() => layer.setCloseUp(!closeUp)}
            >
              <Zoom className="size-4" />
            </button>
          </div>
          <p className="font-semibold">{districtLabel(districts.get(p.district) ?? "")}</p>
          {near && (
            <p>
              {t("Ближайший райцентр", "Найбліжэйшы райцэнтр")} · {near.town.name} ≈{" "}
              {formatNumber(near.km, 1)} км
            </p>
          )}
          <p className="text-xs tabular-nums">
            {p.lat.toFixed(5)}°, {p.lon.toFixed(5)}°
          </p>
          <p>
            {t("Уверенность", "Упэўненасць")} · {confidence[p.confidence]}
            {p.frp != null && <> · FRP {formatNumber(p.frp, 1)} МВт</>}
          </p>
        </div>
      )}
      <label className="flex cursor-pointer items-center gap-2">
        <input type="checkbox" className="size-4" checked={withWind} onChange={toggleWind} />
        {t("Ветер сейчас · модель", "Вецер цяпер · мадэль")}
      </label>
      {withWind && (
        <p className="text-xs text-muted-foreground">
          {windFailed ? (
            t("Данные о ветре недоступны", "Даныя пра вецер недаступныя")
          ) : wind && origin ? (
            <>
              {townName(origin.town.name)} · {formatNumber(origin.town.speed, 1)} м/с ·{" "}
              {t("направление ветра", "кірунак ветру")} {Math.round(origin.town.direction)}°<br />
              Open-Meteo · {stamp(wind.period)}
              {now - Date.parse(wind.period) > 3600000 && t(" · устарело", " · састарэла")}
            </>
          ) : (
            t("Загрузка…", "Загрузка…")
          )}
        </p>
      )}
      <p className="text-xs leading-relaxed text-muted-foreground">
        {t(
          "Спутник отмечает нагрев, в том числе промышленный. Пожар требует подтверждения. Облачность может скрыть очаг.",
          "Спадарожнік адзначае нагрэў, у тым ліку прамысловы. Пажар патрабуе пацвярджэння. Воблачнасць можа схаваць ачаг.",
        )}
      </p>
      <div className="flex flex-wrap gap-3 text-xs">
        <a className="text-link hover:underline" href={firmsSource.url} target="_blank" rel="noreferrer">
          NASA FIRMS · VIIRS
        </a>
        <Link className="underline" to="/data#data-firms">
          {t("Методика", "Методыка")}
        </Link>
      </div>
    </section>
  )
}
