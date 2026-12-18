import { ArrowUp, Trees } from "lucide-react"
import { Layer, Marker, Source } from "react-map-gl/maplibre"
import { useMemo } from "react"
import { siteLabel } from "@/lib/mapLayers"
import type { EnvironmentLayer } from "@/components/sections/map/EnvironmentPanel"
import { cn } from "@/lib/utils"
import type { Reserve } from "@/api/mapLayers"
import { formatNumber } from "@/lib/format"

function Boundaries({ sites, selected, color }: { sites: Reserve[]; selected: string; color: string }) {
  const data = useMemo(
    () => ({
      type: "FeatureCollection" as const,
      features: sites.map((site) => ({
        type: "Feature" as const,
        properties: { id: site.id },
        geometry: site.geometry,
      })),
    }),
    [sites],
  )
  return (
    <Source id="reserves" type="geojson" data={data}>
      <Layer
        id="reserve-fill"
        type="fill"
        paint={{ "fill-color": color, "fill-opacity": ["case", ["==", ["get", "id"], selected], 0.58, 0.26] }}
      />
      <Layer id="reserve-outline" type="line" paint={{ "line-color": color, "line-width": 1.5 }} />
    </Source>
  )
}

export function EnvironmentMarkers({ layer, color }: { layer: EnvironmentLayer; color: string }) {
  const { data, onSelect, selected } = layer
  return (
    <>
      {data.layer === "protected" && <Boundaries sites={data.sites} selected={selected} color={color} />}
      {data.sites.map((p) => {
        const active = p.id === selected
        const label = siteLabel(p)
        const soil = "mean" in p
        const size = soil ? Math.sqrt(p.mean) * (layer.closeUp ? 1.8 : 1.15) : 0
        return (
          <Marker key={p.id} latitude={p.lat} longitude={p.lon} style={{ zIndex: active ? 6 : 5 }}>
            <button
              type="button"
              aria-pressed={active}
              aria-label={
                label +
                ("speed" in p
                  ? ", " + formatNumber(p.speed, 1) + " м/с"
                  : soil
                    ? ", " + p.mean + " кБк/м²"
                    : "")
              }
              className={cn(
                "relative grid cursor-pointer place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-ring",
                soil
                  ? "border border-background bg-aqi-moderate/85 after:absolute after:size-5 after:rounded-full"
                  : "size-6 border bg-background text-foreground lg:size-7",
                "geometry" in p ? "border-aqi-good text-aqi-good" : "border-map-river-label",
                active && "ring-2 ring-foreground ring-offset-2 ring-offset-background",
              )}
              style={soil ? { width: size, height: size, borderColor: "var(--background)" } : undefined}
              onClick={(e) => {
                e.stopPropagation()
                onSelect(p.id)
              }}
            >
              {"speed" in p ? (
                p.speed > 0 ? (
                  <ArrowUp
                    className="size-4"
                    aria-hidden
                    style={{ transform: "rotate(" + (p.direction + 180) + "deg)" }}
                  />
                ) : (
                  <span>·</span>
                )
              ) : "geometry" in p ? (
                <Trees className="size-4" aria-hidden />
              ) : null}
              {active && (
                <span
                  className={cn(
                    "pointer-events-none absolute rounded-md bg-background px-2 py-1 text-xs font-medium whitespace-nowrap text-foreground shadow-sm",
                    soil && !layer.closeUp ? "left-full ml-3 max-lg:hidden" : "bottom-full mb-2",
                  )}
                >
                  {soil
                    ? label + " · " + p.mean + " кБк/м²"
                    : "speed" in p
                      ? label + " · " + formatNumber(p.speed, 1) + " м/с"
                      : label
                          .split("«")
                          .at(-1)
                          ?.replace("»", "")
                          .replace(/^(Полесский|Палескі) .+$/, "$1")}
                </span>
              )}
            </button>
          </Marker>
        )
      })}
    </>
  )
}
