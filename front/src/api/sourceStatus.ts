import { queryOptions, useQuery } from "@tanstack/react-query"
import { pb } from "./pb"

type Feed = {
  id: "air" | "daily" | "wind" | "rivers" | "radiation" | "fires" | "news"
  at: string | null
  limitHours: number
  ok: boolean
}

export const sourceStatusQuery = () =>
  queryOptions({
    queryKey: ["sourceStatus"],
    queryFn: () =>
      pb.send<{ checkedAt: string; feeds: Feed[] }>("/api/eco/sources/status", { method: "GET" }),
    staleTime: 60_000,
    refetchInterval: 60_000,
  })
export const useSourceStatus = () => useQuery(sourceStatusQuery())
