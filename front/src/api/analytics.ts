import { useQuery } from "@tanstack/react-query"
import { pb } from "./pb"

export type Metric = { x: string; y: number }
export type Period = 1 | 7 | 30
type Analytics = {
  start: number
  end: number
  unit: "day" | "hour"
  visitors: number
  visits: number
  views: number
  active: number
  bounces: number
  seconds: number
  viewsByTime: Metric[]
  visitorsByTime: Metric[]
  pages: Metric[]
  devices: Metric[]
  referrers: Metric[]
  countries: Metric[]
  events: Metric[]
}

export function useAnalytics(days: Period, adminId: string) {
  return useQuery({
    queryKey: ["analytics", adminId, days],
    queryFn: ({ signal }) =>
      pb.send<Analytics>("/api/eco/analytics", {
        method: "GET",
        query: { days },
        signal,
        cache: "no-store",
      }),
    retry: false,
    gcTime: 0,
    refetchInterval: 60_000,
  })
}
