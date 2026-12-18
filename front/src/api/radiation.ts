import { queryOptions, useQuery } from "@tanstack/react-query"
import { parsePbDate } from "./dates"
import { pb } from "./pb"
import type { RadiationLatestResponse } from "./pocketbase-types"

type Reading = Pick<RadiationLatestResponse, "station" | "lat" | "lon" | "dose_rate" | "observed_at">

export type RadiationPost = Reading & { stale: boolean }

export const radiationQuery = () =>
  queryOptions({
    queryKey: ["radiation", "latest"],
    queryFn: () =>
      pb.collection("radiation_latest").getFullList<Reading>({
        fields: "station,lat,lon,dose_rate,observed_at",
        sort: "station",
      }),
    select: (posts) =>
      posts.map((p) => ({
        ...p,
        stale: Date.now() - (parsePbDate(p.observed_at)?.getTime() ?? 0) > 24 * 3600_000,
      })),
    staleTime: 5 * 60_000,
    refetchInterval: 15 * 60_000,
  })

export const useRadiation = (enabled: boolean) => useQuery({ ...radiationQuery(), enabled })
