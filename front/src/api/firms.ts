import { queryOptions, useQuery } from "@tanstack/react-query"
import { pb } from "./pb"
import type { Range } from "@/lib/airStats"

export type Detection = {
  id: string
  lat: number
  lon: number
  at: string
  satellite: "N20" | "N21"
  confidence: "low" | "nominal" | "high"
  district: string
  frp: number | null
}

export type Snapshot = { fetchedAt: string; sites: Detection[] }

export const firmsQuery = () =>
  queryOptions({
    queryKey: ["firms", "week"],
    queryFn: async () => {
      const snapshot = await pb.send<Snapshot>("/api/eco/firms", { method: "GET" })
      if (!Number.isFinite(Date.parse(snapshot.fetchedAt)) || !Array.isArray(snapshot.sites))
        throw new Error("Invalid FIRMS snapshot")
      return snapshot
    },
    staleTime: 60000,
    refetchInterval: 300000,
    retry: 1,
  })

export const useFirms = (enabled: boolean) => useQuery({ ...firmsQuery(), enabled })

export type FireSummary = {
  last: Detection | null
  total: number
  coverage: { from: string; to: string; feed: "archive" | "live" }[]
}
type Count = { key: string; count: number }
export type FireHistory = FireSummary & {
  sites: Detection[]
  grid: { lat: number; lon: number; count: number }[]
  months: Count[]
  districts: Count[]
}

export const useLatestFire = ({ from, to }: Range, enabled: boolean) =>
  useQuery({
    queryKey: ["firms", "last", from, to],
    queryFn: () =>
      pb.send<FireSummary>("/api/eco/firms/history", { method: "GET", query: { from, to, summary: "1" } }),
    enabled,
    staleTime: 300000,
    refetchInterval: 300000,
  })
export const historyQuery = ({ from, to }: Range) =>
  queryOptions({
    queryKey: ["firms", "history", from, to],
    queryFn: () => pb.send<FireHistory>("/api/eco/firms/history", { method: "GET", query: { from, to } }),
    staleTime: 300000,
  })
export const useFireHistory = (range: Range, enabled: boolean) =>
  useQuery({ ...historyQuery(range), enabled })
export const districtFireQuery = (district: string, { from, to }: Range) =>
  queryOptions({
    queryKey: ["firms", "district", district, from, to],
    queryFn: () =>
      pb.send<FireSummary>("/api/eco/firms/history", { method: "GET", query: { from, to, district } }),
    staleTime: 300000,
  })
export const useDistrictFire = (district: string, range: Range) =>
  useQuery(districtFireQuery(district, range))
