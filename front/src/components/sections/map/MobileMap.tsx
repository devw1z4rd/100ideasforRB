import { ChevronRight, Info, MessageSquarePlus } from "lucide-react"
import { useState, type ComponentProps } from "react"
import { Link } from "react-router"
import { parsePbDate } from "@/api/dates"
import { track } from "@/api/track"
import { Button } from "@/components/ui/button"
import { Sheet, SheetTrigger } from "@/components/ui/sheet"
import { map as text } from "@/content/map"
import { cta } from "@/content/nav"
import { aqiCategory } from "@/lib/aqi"
import { formatNumber } from "@/lib/format"
import { air } from "@/content/air"
import { intlLocale, t } from "@/lib/locale"
import { AirOverview, MapLegend, TownCard } from "./MapOverlays"
import { MapDetails } from "./MapDetails"

const clock = new Intl.DateTimeFormat(intlLocale, {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Minsk",
})

const readingDate = new Intl.DateTimeFormat(intlLocale, {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "Europe/Minsk",
})

export function MobileMapActions() {
  const [open, setOpen] = useState(false)
  return (
    <div className="@container flex flex-wrap items-center justify-between gap-2 px-4 py-2">
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger asChild>
          <Button
            aria-label={text.legendTitle}
            onClick={() => track("legend")}
            size="icon"
            className="h-11 w-auto touch-manipulation gap-1.5 rounded-full border-border bg-background px-3 text-foreground shadow-md transition-none active:bg-muted"
          >
            <Info className="size-4" />
            <span className="hidden text-xs @min-[320px]:inline">{t("Легенда", "Легенда")}</span>
          </Button>
        </SheetTrigger>
        <MapDetails title={text.legendTitle} onOpenChange={setOpen}>
          <MapLegend className="border-0 p-4" />
          <p className="px-4 pb-3 text-xs leading-relaxed">
            {t(
              "Сравниваем AQI города со средним по городам области за тот же час. Чем ниже индекс, тем чище воздух. Данные модели CAMS.",
              "Параўноўваем AQI горада з сярэднім па гарадах вобласці за тую ж гадзіну. Чым ніжэйшы індэкс, тым чысцейшае паветра. Даныя мадэлі CAMS.",
            )}
          </p>
          <p className="px-4 pb-5 text-xs leading-relaxed text-muted-foreground">{text.attribution}</p>
        </MapDetails>
      </Sheet>
      <Button asChild size="lg" className="h-11 min-w-0 gap-2 rounded-full px-3 shadow-md">
        <Link to={cta.to}>
          <MessageSquarePlus aria-hidden="true" className="size-4" />
          {cta.label}
        </Link>
      </Button>
      <p className="w-full text-[10px] leading-tight text-muted-foreground">{text.attribution}</p>
    </div>
  )
}

type Props = {
  showReading: boolean
  townCard: ComponentProps<typeof TownCard> | undefined
  overview: ComponentProps<typeof AirOverview>
}

export function MobileMapSummary({ townCard, overview, showReading }: Props) {
  const [open, setOpen] = useState<"town" | "region" | null>(null)
  const category = aqiCategory(townCard?.town.aqi)
  const reading = showReading ? townCard?.reading : undefined
  const time = townCard?.reading && parsePbDate(townCard.reading.ts)
  const measured = overview.towns.filter((town) => town.aqi != null)
  const good = measured.filter((town) => aqiCategory(town.aqi)?.level === "good").length

  return (
    <div className="shrink-0 px-4">
      {townCard ? (
        <Sheet open={open === "town"} onOpenChange={(value) => setOpen(value ? "town" : null)}>
          <SheetTrigger asChild>
            <button
              type="button"
              onClick={() => track("town-details")}
              className="flex min-h-[72px] w-full touch-manipulation items-center gap-3 py-1 text-left active:bg-muted"
            >
              {category && townCard.town.aqi != null && (
                <span
                  data-aqi-surface={category.level}
                  className="grid size-12 shrink-0 place-content-center rounded-xl bg-(--surface) text-center leading-none text-(--ink)"
                >
                  <span className="font-heading text-xl leading-none font-semibold tabular-nums">
                    {Math.round(townCard.town.aqi)}
                  </span>
                  <span className="mt-1 text-[10px] font-medium">AQI</span>
                </span>
              )}
              <span className="min-w-0 flex-1" aria-live="polite" aria-atomic="true">
                <span key={townCard.town.id} className="town-summary block">
                  <span className="block font-heading text-xl leading-tight font-semibold">
                    {townCard.town.name}
                  </span>
                  <span className="block text-[13px] leading-snug text-muted-foreground first-letter:uppercase">
                    {category ? t("Воздух", "Паветра") + " · " + category.label : text.card.noData}
                    {time && <time dateTime={time.toISOString()}> · {clock.format(time)}</time>}
                  </span>
                  {reading?.pm2_5 != null && reading.pm10 != null && (
                    <span className="block text-xs leading-4 tabular-nums">
                      PM2.5 {formatNumber(reading.pm2_5, 1)} · PM10 {formatNumber(reading.pm10, 1)}{" "}
                      {air.chart.unit}
                    </span>
                  )}
                </span>
              </span>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </button>
          </SheetTrigger>
          <MapDetails title={text.overview.title} onOpenChange={(value) => setOpen(value ? "town" : null)}>
            {time && (
              <p className="px-4 pt-3 text-xs text-muted-foreground">
                {t("Модель CAMS", "Мадэль CAMS")} · Open-Meteo ·{" "}
                <time dateTime={time.toISOString()}>{readingDate.format(time)}</time>
              </p>
            )}
            <TownCard {...townCard} onMore={() => setOpen(null)} className="p-4 shadow-none" />
          </MapDetails>
        </Sheet>
      ) : (
        <div className="flex min-h-[72px] items-center text-sm text-muted-foreground">
          {text.overview.title}
        </div>
      )}
      <Sheet open={open === "region"} onOpenChange={(value) => setOpen(value ? "region" : null)}>
        <SheetTrigger asChild>
          <button
            type="button"
            onClick={() => track("region-details")}
            className="flex min-h-11 w-full touch-manipulation items-center gap-3 border-(--rule) text-left text-[13px] active:bg-muted border-t"
          >
            <span className="flex-1">{measured.length ? text.regionAir : text.overview.title}</span>
            <span className="font-medium tabular-nums">
              {measured.length ? text.overview.good(good, measured.length) : text.card.noData}
            </span>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          </button>
        </SheetTrigger>
        <MapDetails
          title={t("По области", "Па вобласці")}
          onOpenChange={(value) => setOpen(value ? "region" : null)}
        >
          <p className="px-4 pt-3 text-xs text-muted-foreground">
            {t("Модель CAMS", "Мадэль CAMS")} · Open-Meteo
          </p>
          <AirOverview
            {...overview}
            animated={false}
            className="border-0 p-4"
            onSelect={(id) => {
              setOpen(null)
              overview.onSelect(id)
            }}
          />
        </MapDetails>
      </Sheet>
    </div>
  )
}
