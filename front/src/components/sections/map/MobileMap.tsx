import { ChevronRight, Info, MessageSquarePlus, X } from "lucide-react"
import { useState, type ComponentProps, type ReactNode } from "react"
import { Link } from "react-router"
import { parsePbDate } from "@/api/dates"
import { Button } from "@/components/ui/button"
import { Sheet, SheetClose, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import { map as text } from "@/content/map"
import { cta } from "@/content/nav"
import { aqiCategory } from "@/lib/aqi"
import { intlLocale, t } from "@/lib/locale"
import { AirOverview, MapLegend, TownCard } from "./MapOverlays"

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

function Details({ title, children }: { title: string; children: ReactNode }) {
  return (
    <SheetContent
      side="bottom"
      showCloseButton={false}
      aria-describedby={undefined}
      className="dark max-h-[85dvh] gap-0 overflow-y-auto overscroll-contain rounded-t-2xl bg-background pb-[env(safe-area-inset-bottom)]"
    >
      <div className="sticky top-0 z-20 flex items-center justify-between border-b border-border bg-background py-1 pr-1 pl-4">
        <SheetTitle>{title}</SheetTitle>
        <SheetClose asChild>
          <Button size="icon" variant="ghost" className="size-11" aria-label={t("Закрыть", "Закрыць")}>
            <X className="size-5" />
          </Button>
        </SheetClose>
      </div>
      {children}
    </SheetContent>
  )
}

export function MobileMapActions() {
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex items-center justify-between gap-2 px-3 pb-3">
      <Sheet>
        <SheetTrigger asChild>
          <Button
            aria-label={text.legendTitle}
            size="icon"
            className="pointer-events-auto size-11 rounded-full border-border bg-background text-foreground shadow-md hover:bg-muted"
          >
            <Info className="size-5" />
          </Button>
        </SheetTrigger>
        <Details title={text.legendTitle}>
          <MapLegend className="border-0 p-4" />
          <p className="px-4 pb-5 text-xs leading-relaxed text-muted-foreground">{text.attribution}</p>
        </Details>
      </Sheet>
      <Button asChild size="lg" className="pointer-events-auto h-11 gap-2 rounded-full px-4 shadow-md">
        <Link to={cta.to}>
          <MessageSquarePlus aria-hidden="true" className="size-4" />
          {cta.label}
        </Link>
      </Button>
    </div>
  )
}

type Props = {
  townCard: ComponentProps<typeof TownCard> | undefined
  overview: ComponentProps<typeof AirOverview>
}

export function MobileMapSummary({ townCard, overview }: Props) {
  const [open, setOpen] = useState<"town" | "region" | null>(null)
  const category = aqiCategory(townCard?.town.aqi)
  const time = townCard?.reading && parsePbDate(townCard.reading.ts)
  const measured = overview.towns.filter((town) => town.aqi != null)
  const good = measured.filter((town) => aqiCategory(town.aqi)?.level === "good").length

  return (
    <div className="shrink-0 border-t border-border bg-card px-4 pb-[env(safe-area-inset-bottom)] md:grid md:grid-cols-2 md:items-center md:gap-4">
      {townCard ? (
        <Sheet open={open === "town"} onOpenChange={(value) => setOpen(value ? "town" : null)}>
          <SheetTrigger asChild>
            <button type="button" className="flex min-h-[72px] w-full items-center gap-3 py-3 text-left">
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
                <span className="block font-heading text-xl leading-tight font-semibold">
                  {townCard.town.name}
                </span>
                <span className="block text-[13px] leading-snug text-muted-foreground first-letter:uppercase">
                  {category ? t("Воздух", "Паветра") + " · " + category.label : text.card.noData}
                  {time && <time dateTime={time.toISOString()}> · {clock.format(time)}</time>}
                </span>
              </span>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </button>
          </SheetTrigger>
          <Details title={text.overview.title}>
            {time && (
              <p className="px-4 pt-3 text-xs text-muted-foreground">
                {t("Модель CAMS", "Мадэль CAMS")} · Open-Meteo ·{" "}
                <time dateTime={time.toISOString()}>{readingDate.format(time)}</time>
              </p>
            )}
            <TownCard {...townCard} onMore={() => setOpen(null)} className="p-4 shadow-none" />
          </Details>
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
            className="flex min-h-11 w-full items-center gap-3 border-(--rule) text-left text-[13px] max-md:border-t md:border-l md:pl-4"
          >
            <span className="flex-1">{measured.length ? text.regionAir : text.overview.title}</span>
            <span className="font-medium tabular-nums">
              {measured.length ? text.overview.good(good, measured.length) : text.card.noData}
            </span>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          </button>
        </SheetTrigger>
        <Details title={t("По области", "Па вобласці")}>
          <p className="px-4 pt-3 text-xs text-muted-foreground">
            {t("Модель CAMS", "Мадэль CAMS")} · Open-Meteo
          </p>
          <AirOverview
            {...overview}
            className="border-0 p-4"
            onSelect={(id) => {
              setOpen(null)
              overview.onSelect(id)
            }}
          />
        </Details>
      </Sheet>
    </div>
  )
}
