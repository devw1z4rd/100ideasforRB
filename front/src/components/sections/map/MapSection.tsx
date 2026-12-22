import { intlLocale } from "@/lib/locale"
import { useInView, useReducedMotion } from "motion/react"
import * as m from "motion/react-m"
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useAirDaily, useLatestAir } from "@/api/air"
import { useBorders, useOblast, useRivers } from "@/api/geo"
import { parsePbDate } from "@/api/dates"
import { track } from "@/api/track"
import { useMapLayer, type MapMode } from "@/api/mapLayers"
import { useRadiation } from "@/api/radiation"
import { useFirms,useLatestFire,useFireHistory } from "@/api/firms"
import type {Range} from "@/lib/airStats"
import { detections, type Hours } from "@/lib/firms"
import { useNow } from "@/lib/useNow"
import { usePlaces } from "@/api/places"
import { useAirPoints, useDistrictGeometry } from "@/api/reference"
import { useReports, useReportsRealtime } from "@/api/reports"
import { useRiverLevels, useRiverPosts } from "@/api/rivers"
import { useWaterReadings } from "@/api/water"
import { loadMapView } from "@/components/map/loadMapView"
import type { MapPlace, MapReport, MapTown } from "@/components/map/types"
import { Hero } from "@/components/sections/Hero"
import { HomeSectionShell } from "@/components/sections/HomeSectionShell"
import type { HomeSection } from "@/content/home"
import { map as text } from "@/content/map"
import { districtName, townName } from "@/content/placeNames"
import { publicStatuses } from "@/content/reports"
import { daysBetween, minskToday, periodRange, pointDays } from "@/lib/airStats"
import { districtPoints } from "@/lib/compare"
import { summarizePosts } from "@/lib/rivers"
import { useMediaQuery } from "@/lib/useMediaQuery"
import { cn } from "@/lib/utils"
import { useSelectedTown } from "@/lib/useSelectedTown"
import { latestQuarter, quarterLabel, sections as waterSectionsOf } from "@/lib/water"
import { AirOverview, MapLegend, TownCard } from "./MapOverlays"
import { MapDock, MapModes } from "./MapModes"
import { RadiationPanel } from "./RadiationPanel"
import { MapPreview } from "./MapPreview"
import { MobileMapActions, MobileMapSummary } from "./MobileMap"

const MapView = lazy(loadMapView)
const FirePanel = lazy(() => import("./FirePanel"))
const EnvironmentPanel = lazy(() => import("./EnvironmentPanel").then(m => ({ default: m.EnvironmentPanel })))

type Props = Pick<HomeSection, "id" | "eyebrow" | "title" | "titleHidden" | "variant">

const dateFormat = new Intl.DateTimeFormat(intlLocale, { day: "numeric", month: "long" })
const formatCreated = (value: string) => {
  const date = parsePbDate(value)
  return date ? dateFormat.format(date) : ""
}
const PADDING_DESKTOP = { top: 48, right: 380, bottom: 80, left: 320 }
// Data arrived but the map code (~450 KB) didn't within this time: slow network — show the panels and the SVG
// preview right away.
const SLOW_NETWORK_MS = 1500
const PADDING_MOBILE = { top: 64, right: 16, bottom: 24, left: 16 }
const PADDING_LANDSCAPE = { top: 54, right: 16, bottom: 12, left: 16 }

function useMapDetails() {
  const [collapsed, setCollapsed] = useState(false)
  const detailsRef = useRef<HTMLDivElement>(null)
  const revealPanel = useCallback(() => {
    setCollapsed(false)
    if (detailsRef.current) detailsRef.current.scrollTop = 0
  }, [])
  return { collapsed, setCollapsed, detailsRef, revealPanel }
}

export function MapSection(section: Props) {
  const desktop = useMediaQuery("(min-width: 1024px)")
  const landscape = useMediaQuery("(orientation: landscape) and (max-width: 1023px)")
  const points = useAirPoints()
  const latest = useLatestAir()
  const districts = useDistrictGeometry()
  const oblast = useOblast()
  const rivers = useRivers()
  const borders = useBorders()
  const places = usePlaces()
  const reports = useReports({ status: publicStatuses, duplicates: "exclude" })
  useReportsRealtime()

  const { current } = periodRange("30d", minskToday())
  const daily = useAirDaily(current.from, current.to)

  const [selectedId, select] = useSelectedTown(points.data)
  const [picked, setPicked] = useState<string | null>(null)
  const { collapsed, setCollapsed, detailsRef, revealPanel } = useMapDetails()
  const pickTown = useCallback(
    (id: string) => {
      const point = points.data?.find((p) => p.id === id)
      if (point) track(`town:${point.name}`)
      revealPanel()
      setPicked(id)
      select(id)
    },
    [select, points.data, revealPanel],
  )
  const showReading = !desktop && picked !== null && picked === selectedId
  const [mode, setMode] = useState<MapMode>("overview")
  const changeMode = (next: MapMode) => {
    setCollapsed(false)
    setCloseUp(false)
    setMode(next)
  }
  const timeline = mode === "timeline"
  const [timelinePanel, setTimelinePanel] = useState<HTMLDivElement | null>(null)
  const radiationMode = mode === "radiation"
  const fireMode = mode === "fires"
  const [closeUp, setCloseUp] = useState(false)
  const extra = mode !== "overview" && !radiationMode
  const [hours, setHours] = useState<Hours>(24)
  const [fireId, setFireId] = useState("")
  const [archive,setArchive]=useState<Range|null>(null)
  const [density,setDensity]=useState(false)
  const [withWind, setWithWind] = useState(false)
  const now = useNow().getTime()
  const firms = useFirms(fireMode)
  const environment = useMapLayer(fireMode && withWind ? "wind" : mode)
  const wind = fireMode && withWind && environment.data?.layer === "wind" ? environment.data : undefined
  const allYears={from:"2020-01-01",to:minskToday()}
  const history=useFireHistory(archive??allYears,fireMode&&!!archive)
  const latestFire=useLatestFire(allYears,fireMode&&!archive)
  const recent = useMemo(() => detections(firms.data?.sites ?? [], hours, now), [firms.data, hours, now])
  const sites = archive ? (history.data?.sites??[]) : recent
  const grid=archive&&density?history.data?.grid:undefined
  const fire = fireMode ? {
    sites, selected: grid?undefined:sites.find(p => p.id === fireId) ?? sites[0], grid,
    onSelect: (id: string) => {
      revealPanel()
      setFireId(id)
    },
    closeUp, setCloseUp, wind: wind?.sites,
  } : undefined
  const [site, setSite] = useState("")
  const [paused, setPaused] = useState(false)
  const data = extra && environment.data?.layer === mode ? environment.data : undefined
  const overlay = data ? {
    data,
    selected: data.sites.find(p => p.id === site)?.id ?? data.sites.find(p => p.name === "Гомель")?.id ?? data.sites[0].id,
    onSelect: (id: string) => {
      revealPanel()
      setSite(id)
    },
    closeUp, setCloseUp, paused, setPaused,
  } : undefined
  const [station, setStation] = useState("")
  const radiation = useRadiation(radiationMode)
  const posts = radiation.data ?? []
  const layer = radiationMode ? {
    posts,
    selected: posts.find(p => p.station === station) ?? posts.find(p => p.station === "Гомель") ?? posts[0],
    onSelect: (name: string) => {
      revealPanel()
      setStation(name)
    },
  } : undefined
  const shown = useMemo(
    () => ({ air: true, reports: true, rivers: true, labels: desktop, districts: true }),
    [desktop],
  )
  const mapBox = useRef<HTMLDivElement>(null)
  const mapVisible = useInView(mapBox, { once: true, margin: "400px 0px" })
  const [mapLoaded, setMapLoaded] = useState(false)
  useEffect(() => {
    if (mapVisible)
      loadMapView().then(
        () => setMapLoaded(true),
        () => {},
      )
  }, [mapVisible])
  const [mapReady, setMapReady] = useState(false)
  const [mapShown, setMapShown] = useState(false)
  const onMapReady = useCallback(() => {
    setMapReady(true)
    setMapShown(true)
  }, [])
  useEffect(() => {
    const t = window.setTimeout(() => setMapReady(true), 9000)
    return () => window.clearTimeout(t)
  }, [])
  const dataReady = Boolean(points.data && latest.data)
  useEffect(() => {
    if (!dataReady || mapLoaded) return
    const t = window.setTimeout(() => setMapReady(true), SLOW_NETWORK_MS)
    return () => window.clearTimeout(t)
  }, [dataReady, mapLoaded])
  // Only opacity, translate and scale (GPU): a filter blur was too expensive on large panels.
  const reduceMotion = useReducedMotion()
  const panelMotion = (side: "left" | "right", delay: number) => ({
    initial: reduceMotion ? false : { opacity: 0, x: side === "left" ? -48 : 48, scale: 0.96 },
    animate: mapReady ? { opacity: 1, x: 0, scale: 1 } : undefined,
    transition: { type: "spring" as const, stiffness: 130, damping: 17, mass: 0.9, delay },
  })

  const towns = useMemo<MapTown[]>(
    () =>
      [...(points.data ?? [])]
        .map((p) => ({
          id: p.id,
          name: townName(p.name),
          lat: p.lat,
          lon: p.lon,
          district: p.district ?? "",
          aqi: latest.data?.get(p.id)?.us_aqi ?? null,
        }))
        .sort((a, b) => a.name.localeCompare(b.name, intlLocale)),
    [points.data, latest.data],
  )

  const districtTown = useMemo(
    () => districtPoints(districts.data ?? [], points.data ?? []),
    [points.data, districts.data],
  )

  const districtNames = useMemo(
    () => new Map(districts.data?.map((d) => [d.id, districtName(d)])),
    [districts.data],
  )
  const townDistrict = (town: MapTown) =>
    (districts.data ?? [])
      .filter((d) => districtTown.get(d.id) === town.id)
      .map(districtName)
      .find((name) => !name.startsWith("г.")) ?? districtNames.get(town.district)

  const mapReports = useMemo<MapReport[]>(
    () =>
      (reports.data ?? []).map((r) => ({
        id: r.id,
        lat: r.location.lat,
        lon: r.location.lon,
        category: r.category,
        status: r.status,
        created: formatCreated(r.created),
      })),
    [reports.data],
  )

  const allPlaces = useMemo<MapPlace[]>(
    () =>
      (places.data ?? [])
        .filter((p) => p.location && p.source)
        .map((p) => ({
          id: p.id,
          name: p.name,
          lat: p.location!.lat,
          lon: p.location!.lon,
          kind: p.kind,
          severity: p.severity,
          note: p.note,
        })),
    [places.data],
  )
  const water = useWaterReadings()
  const waterQuarter = water.data ? latestQuarter(water.data) : null
  const waterSections = useMemo(
    () => (water.data && waterQuarter ? waterSectionsOf(water.data, waterQuarter) : []),
    [water.data, waterQuarter],
  )

  const riverPosts = useRiverPosts()
  const riverLevels = useRiverLevels()
  const levelPosts = useMemo(
    () => (riverPosts.data && riverLevels.data ? summarizePosts(riverPosts.data, riverLevels.data) : []),
    [riverPosts.data, riverLevels.data],
  )

  const town = towns.find((t) => t.id === selectedId)
  const reading = town && latest.data?.get(town.id)
  const peers =
    showReading && reading?.ts
      ? towns.flatMap((city) =>
          latest.data?.get(city.id)?.ts === reading.ts && city.aqi != null && city.aqi >= 0
            ? [Math.round(city.aqi)]
            : [],
        )
      : []
  const aqiDelta =
    town?.aqi != null && town.aqi >= 0 && peers.length > 1
      ? Math.round(town.aqi) - Math.round(peers.reduce((sum, n) => sum + n, 0) / peers.length)
      : null
  const { from, to } = current
  const townDays = useMemo(
    () => (daily.data && town ? pointDays(daily.data, town.id, "pm2_5", daysBetween(from, to)) : []),
    [daily.data, town, from, to],
  )

  const reportsOpen = mapReports.filter((r) => r.status !== "resolved").length
  const reportsResolved = mapReports.length - reportsOpen

  const ready = points.data && districts.data
  const [preview, setPreview] = useState(false)
  useEffect(() => {
    if (!ready || mapLoaded || preview) return
    const t = window.setTimeout(() => setPreview(true), SLOW_NETWORK_MS)
    return () => window.clearTimeout(t)
  }, [ready, mapLoaded, preview])
  const [previewGone, setPreviewGone] = useState(false)
  useEffect(() => {
    if (!mapShown) return
    const t = window.setTimeout(() => setPreviewGone(true), 700)
    return () => window.clearTimeout(t)
  }, [mapShown])
  const padding = desktop ? PADDING_DESKTOP : landscape ? PADDING_LANDSCAPE : PADDING_MOBILE
  const maxBounds = desktop ? text.maxBounds : landscape ? text.landscapeMaxBounds : text.mobileMaxBounds
  const townCard = town && {
    town,
    sourceName: points.data?.find((p) => p.id === town.id)?.name ?? town.name,
    districtName: townDistrict(town),
    reading,
    days: townDays,
  }
  const overview = { towns, selectedId, onSelect: pickTown, reportsOpen, reportsResolved }

  const mapLoading = !previewGone && (!(ready && mapLoaded) || preview) && (
    <div
      className={cn(
        "pointer-events-none absolute inset-0 z-10 bg-(--map-bg) transition-opacity duration-500 ease-out",
        mapShown && "opacity-0",
      )}
    >
      {preview && ready && (
        <MapPreview
          districts={districts.data!}
          oblast={oblast.data?.features[0]}
          towns={towns}
          selectedId={selectedId}
          maxBounds={maxBounds}
          padding={padding}
        />
      )}
      <p
        role="status"
        className={cn(
          "absolute inset-x-0 animate-in text-center text-sm text-muted-foreground delay-1500 duration-700 fill-mode-both fade-in",
          preview ? "bottom-20 lg:bottom-5" : "top-1/2 -translate-y-1/2",
        )}
      >
        {text.loading}
      </p>
    </div>
  )

  return (
    <HomeSectionShell
      {...section}
      intro={<Hero className="sr-only" />}
      className="pt-0 pb-8 md:pt-0 md:pb-10 lg:pt-4"
    >
      {/* overflow-x-clip: panels slide in from the sides and would otherwise cause horizontal scroll. */}
      <div className="relative overflow-x-clip max-lg:flex max-lg:h-[calc(100svh_-_var(--header-h))] max-lg:flex-col max-lg:landscape:flex-row">
        <div
          ref={mapBox}
          className="relative isolate min-h-0 min-w-0 flex-1 overflow-hidden bg-(--map-bg) lg:h-[max(640px,calc(100svh_-_var(--header-h)_-_32px))] lg:rounded-2xl lg:border lg:border-border"
        >
          {mapLoading}
          {ready && mapVisible && (
            <Suspense fallback={null}>
              <MapView
                towns={towns}
                selectedId={selectedId}
                onSelectTown={pickTown}
                aqiDelta={aqiDelta}
                districts={districts.data!}
                districtTown={districtTown}
                oblast={oblast.data}
                rivers={rivers.data}
                borders={borders.data}
                reports={mapReports}
                places={allPlaces}
                waterSections={waterSections}
                levelPosts={levelPosts}
                waterQuarter={waterQuarter ? quarterLabel(waterQuarter) : ""}
                shown={shown}
                mode={mode}
                overlay={overlay}
                radiation={layer}
                onTimelineSelect={revealPanel}
                timelinePanel={timeline ? timelinePanel : null}
                fire={fire}
                maxBounds={maxBounds}
                padding={padding}
                skipIntro={!desktop || preview}
                onReady={onMapReady}
              />
            </Suspense>
          )}
          {desktop && mapShown && <MapModes mode={mode} onChange={changeMode} />}
        </div>
        <MapDock desktop={desktop} mode={mode} onChange={changeMode} collapsed={collapsed} onCollapse={setCollapsed} detailsRef={detailsRef}>
          {timeline ? (
            <div ref={setTimelinePanel} className="lg:overflow-auto lg:rounded-3xl lg:shadow-xl lg:w-[312px] lg:absolute lg:top-4 lg:right-4 lg:max-h-[calc(100%-6rem)]" />
          ) : fire ? (
            <Suspense fallback={<p role="status" className="p-4">{text.loading}</p>}>
              <FirePanel layer={fire} hours={hours} onHours={value => { setArchive(null); setHours(value); setCloseUp(false) }}
                archive={archive} history={history.data} latest={latestFire.data} historyError={archive?history.isError:latestFire.isError} density={density}
                onArchive={(range,dense,id)=>{setArchive(range);setDensity(dense);setFireId(id??"");setCloseUp(false)}}
                fetchedAt={firms.data?.fetchedAt} now={now} towns={towns} districts={districtNames}
                error={archive?history.isError:firms.isError} retry={() => void (archive?history:firms).refetch()} withWind={withWind}
                toggleWind={() => setWithWind(!withWind)} wind={wind} windFailed={environment.isError}/>
            </Suspense>
          ) : extra ? (
            <Suspense fallback={<p role="status" className="p-4">{text.loading}</p>}>
              <EnvironmentPanel
                layer={overlay}
                loading={environment.isFetching}
                error={environment.isError}
                retry={() => void environment.refetch()}
              />
            </Suspense>
          ) : layer ? (
            <RadiationPanel layer={layer} loading={radiation.isFetching} error={radiation.isError}
              retry={() => void radiation.refetch()} />
          ) : desktop ? (
            <>
              {townCard && (
                <m.div className="absolute top-4 right-4 w-[340px]" {...panelMotion("right", 0.12)}>
                  <TownCard {...townCard} className="light" />
                </m.div>
              )}
              <m.div className="absolute top-4 left-4 w-[280px]" {...panelMotion("left", 0)}>
                <AirOverview {...overview} intro={mapReady} />
              </m.div>
              <m.div className="absolute bottom-4 left-4 w-[280px]" {...panelMotion("left", 0.24)}>
                <MapLegend />
              </m.div>
            </>
          ) : (
            <>
              <MobileMapSummary townCard={townCard} overview={overview} showReading={showReading} />
              <MobileMapActions />
            </>
          )}
        </MapDock>
      </div>
    </HomeSectionShell>
  )
}
