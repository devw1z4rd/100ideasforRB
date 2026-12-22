import { queryOptions, useQuery } from "@tanstack/react-query"
import type { PolygonGeometry } from "@/lib/geo"
import type { MapLayersLayerOptions, MapLayersResponse } from "./pocketbase-types"
import { pb } from "./pb"

type Site = { id: string; name: string; lat: number; lon: number }
export type WindSite = Site & { speed: number; direction: number }
export type Reserve = Site & { be: string; geometry: PolygonGeometry }
export type SoilSite = Site & {
  be: string
  mean: number
  min: number
  max: number
  samples: number
  row: number
}
export type OverlayData =
  | { layer: "wind"; period: string; sites: WindSite[] }
  | { layer: "protected"; period: string; sites: Reserve[] }
  | { layer: "cesium"; period: string; sites: SoilSite[] }
export type MapMode = "overview" | "timeline" | "radiation" | "fires" | MapLayersLayerOptions

async function loadLayer(layer: MapLayersLayerOptions): Promise<OverlayData> {
  const { period, payload } = await pb
    .collection("map_layers")
    .getFirstListItem<MapLayersResponse<unknown>>(pb.filter("layer = {:layer}", { layer }), {
      fields: "period,payload",
    })
  if (!Array.isArray(payload) || !payload.length || !period) throw new Error("Missing map layer")
  const sites: unknown[] = payload
  if (layer === "wind" && Number.isFinite(Date.parse(period)) && sites.every(isWind))
    return { layer, period, sites }
  if (layer === "protected" && sites.every(isReserve)) return { layer, period, sites }
  if (layer === "cesium" && sites.every(isSoil)) return { layer, period, sites }
  throw new Error("Invalid map layer")
}

const record = (p: unknown): p is Record<string, unknown> => !!p && typeof p === "object"
const site = (p: unknown): p is Site & Record<string, unknown> =>
  record(p) &&
  typeof p.id === "string" &&
  typeof p.name === "string" &&
  Number.isFinite(p.lat) &&
  Number.isFinite(p.lon)

function isWind(p: unknown): p is WindSite {
  return site(p) && Number.isFinite(p.speed) && Number.isFinite(p.direction)
}

function isSoil(p: unknown): p is SoilSite {
  return (
    site(p) &&
    typeof p.be === "string" &&
    Number.isInteger(p.samples) &&
    Number.isInteger(p.row) &&
    Number.isFinite(p.min) &&
    Number.isFinite(p.max) &&
    Number.isFinite(p.mean)
  )
}

function validCoordinates(points: unknown, depth: number): boolean {
  if (!Array.isArray(points) || !points.length) return false
  if (!depth) return points.length === 2 && points.every(Number.isFinite)
  return points.every((child: unknown) => validCoordinates(child, depth - 1))
}

function isReserve(p: unknown): p is Reserve {
  if (!site(p) || typeof p.be !== "string" || !record(p.geometry)) return false
  const { type, coordinates } = p.geometry
  return (
    (type === "Polygon" && validCoordinates(coordinates, 2)) ||
    (type === "MultiPolygon" && validCoordinates(coordinates, 3))
  )
}

export const mapLayerQuery = (layer: MapLayersLayerOptions) =>
  queryOptions({
    queryKey: ["mapLayers", layer],
    queryFn: () => loadLayer(layer),
    staleTime: layer === "wind" ? 5 * 60_000 : Infinity,
    refetchInterval: layer === "wind" ? 5 * 60_000 : false,
  })
export function useMapLayer(mode: MapMode) {
  const enabled = mode !== "timeline" && mode !== "overview" && mode !== "radiation" && mode !== "fires"
  return useQuery({ ...mapLayerQuery(enabled ? mode : "wind"), enabled })
}
