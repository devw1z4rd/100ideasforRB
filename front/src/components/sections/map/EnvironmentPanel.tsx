import { ArrowUp, ExternalLink, ZoomIn, ZoomOut, Pause, Play } from "lucide-react"
import type { OverlayData } from "@/api/mapLayers"
import { siteLabel } from "@/lib/mapLayers"
import { map, layerSources } from "@/content/map"
import { intlLocale, t } from "@/lib/locale"
import { formatNumber } from "@/lib/format"
import { useMediaQuery } from "@/lib/useMediaQuery"
import { Tooltip } from "@/components/ui/tooltip"
import { useNow } from "@/lib/useNow"

export type EnvironmentLayer = {
  data: OverlayData
  selected: string
  onSelect: (id: string) => void
  closeUp: boolean
  setCloseUp: (value: boolean) => void
  paused: boolean
  setPaused: (value: boolean) => void
}

const stamp = new Intl.DateTimeFormat([intlLocale, "ru-RU"], {
  dateStyle: "short",
  timeStyle: "short",
  hourCycle: "h23",
  timeZone: "Europe/Minsk",
})
export function EnvironmentPanel({
  layer,
  loading,
  error,
  retry,
}: {
  layer?: EnvironmentLayer
  loading: boolean
  error: boolean
  retry: () => void
}) {
  const now = useNow()
  const reduced = useMediaQuery("(prefers-reduced-motion: reduce)")
  const zoomLabel = layer?.closeUp
    ? t("Показать весь слой", "Паказаць увесь слой")
    : t("Приблизить выбранное место", "Наблізіць выбранае месца")
  const data = layer?.data
  const site = data?.sites.find((s) => s.id === layer?.selected)
  const src = data && layerSources[data.layer]
  return (
    <section className="shrink-0 overflow-auto border-border bg-background/95 p-4 max-lg:max-h-[42svh] max-lg:border-t max-lg:pb-[calc(1rem+env(safe-area-inset-bottom))] lg:absolute lg:top-4 lg:right-4 lg:max-h-[calc(100%-5rem)] lg:w-[320px] lg:rounded-xl lg:border lg:p-5">
      {layer && data && site && src && (
        <>
          <h2 className="text-sm font-semibold">{src.label}</h2>
          <div className="mt-2 flex gap-1">
            <select
              aria-label={t("Место на карте", "Месца на карце")}
              className="h-10 min-w-0 flex-1 rounded-lg border border-border bg-background px-2 text-sm"
              value={site.id}
              onChange={(e) => layer.onSelect(e.target.value)}
            >
              {data.sites.map((s) => (
                <option value={s.id} key={s.id}>
                  {siteLabel(s)}
                </option>
              ))}
            </select>
            <Tooltip content={zoomLabel}>
              <button
                type="button"
                aria-label={zoomLabel}
                onClick={() => layer.setCloseUp(!layer.closeUp)}
                className="grid size-10 cursor-pointer place-items-center rounded-lg border border-border hover:bg-muted"
              >
                {layer.closeUp ? <ZoomOut className="size-4" /> : <ZoomIn className="size-4" />}
              </button>
            </Tooltip>
          </div>
          <div aria-live="polite" className="mt-2 text-sm">
            {"speed" in site ? (
              <>
                <div className="flex items-center justify-between gap-2">
                  <strong className="text-xl tabular-nums">{formatNumber(site.speed, 1)} м/с</strong>
                  {site.speed > 0 && (
                    <span className="flex items-center gap-1">
                      {t("Азимут ветра", "Азімут ветру")} {site.direction}°{" "}
                      <ArrowUp
                        className="size-5"
                        style={{ transform: "rotate(" + (site.direction + 180) + "deg)" }}
                        aria-hidden
                      />
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {t("Модель", "Мадэль")} · {stamp.format(new Date(data.period))}
                  {now.getTime() - Date.parse(data.period) > 3600000 &&
                    t(" · данные устарели", " · даныя састарэлі")}
                </p>
                <p className="mt-2 text-xs">
                  {t(
                    "Азимут показывает, откуда дует ветер, стрелки — куда.",
                    "Азімут паказвае, адкуль дзьме вецер, стрэлкі — куды.",
                  )}
                </p>
                {!reduced && (
                  <button
                    className="mt-2 flex cursor-pointer items-center gap-1.5 rounded-lg bg-muted px-3 py-2 text-xs font-medium"
                    type="button"
                    onClick={() => layer.setPaused(!layer.paused)}
                  >
                    {layer.paused ? (
                      <>
                        <Play className="size-3" />
                        {t("Запустить потоки", "Запусціць патокі")}
                      </>
                    ) : (
                      <>
                        <Pause className="size-3" />
                        {t("Остановить потоки", "Спыніць патокі")}
                      </>
                    )}
                  </button>
                )}
              </>
            ) : "mean" in site ? (
              <>
                <div className="flex items-center justify-between gap-1">
                  <strong className="text-xl">{site.mean} кБк/м²</strong>
                  <span>
                    {site.min}–{site.max} кБк/м²
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">
                  {t("Среднее и диапазон", "Сярэдняе і дыяпазон")} · {t("число проб", "колькасць проб")}{" "}
                  {site.samples}
                </p>
                <p className="mt-2 text-xs">
                  {t("Архив", "Архіў")} · {data.period} ·{" "}
                  {t(
                    "Брагинский район. Метки указывают населённые пункты. Размер круга отражает среднее по пробам почвы подворий.",
                    "Брагінскі раён. Пазнакі паказваюць населеныя пункты. Памер круга адлюстроўвае сярэдняе па пробах глебы падворкаў.",
                  )}
                </p>
              </>
            ) : (
              <>
                <strong className="block leading-snug">{siteLabel(site)}</strong>
                <p className="mt-1 text-xs text-muted-foreground">
                  {t(
                    "Выборка территорий в границах области. Контуры ориентировочные",
                    "Выбарка тэрыторый у межах вобласці. Контуры прыблізныя",
                  )}{" "}
                  · {data.period}
                </p>
              </>
            )}
          </div>
          <a
            href={"geometry" in site ? "https://www.openstreetmap.org/relation/" + site.id : src.url}
            target="_blank"
            rel="noreferrer"
            className="mt-2 inline-flex items-center gap-1 text-xs text-link hover:underline"
          >
            {src.publisher}
            <ExternalLink aria-hidden className="size-3" />
          </a>
        </>
      )}
      {(error || !data) && (
        <p role="status" className="text-sm">
          {loading
            ? t("Загрузка…", "Загрузка…")
            : data
              ? t("Не удалось обновить данные.", "Не ўдалося абнавіць даныя.")
              : t("Данные слоя недоступны.", "Даныя слоя недаступныя.")}
          {!loading && (
            <button type="button" className="ml-2 text-link underline" onClick={retry}>
              {t("Повторить", "Паўтарыць")}
            </button>
          )}
        </p>
      )}
      <span className="mt-1 block text-[10px] leading-tight text-muted-foreground lg:hidden">
        {map.baseAttribution}
      </span>
    </section>
  )
}
