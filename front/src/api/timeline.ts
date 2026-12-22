import { queryOptions, useQuery } from "@tanstack/react-query"
import { airDailyQuery } from "./air"
import { riverPostsQuery } from "./rivers"
import { pbDay } from "./dates"
import { pb } from "./pb"
import type { FireSummary } from "./firms"
import type { RiverLevelsResponse } from "./pocketbase-types"
import type { Range } from "@/lib/airStats"
import type { Metric } from "@/lib/timeline"

export type FireDays = FireSummary & { days: { day: string; district: string; count: number }[] }
const riverDays = ({ from, to }: Range) =>
  queryOptions({
    queryKey: ["rivers", "timeline", from, to],
    queryFn: async () => {
      const rows = await pb
        .collection("river_levels")
        .getFullList<Pick<RiverLevelsResponse, "date" | "post" | "level" | "change">>({
          filter: pb.filter("date >= {:from} && date <= {:to}", {
            from: from + " 00:00:00.000Z",
            to: to + " 23:59:59.999Z",
          }),
          fields: "date,post,level,change",
          sort: "date",
          batch: 1000,
        })
      return rows.map(({ date, ...row }) => ({ ...row, day: pbDay(date) }))
    },
    staleTime: 3600000,
  })
const fireDays = ({ from, to }: Range) =>
  queryOptions({
    queryKey: ["firms", "timeline", from, to],
    queryFn: async () => {
      const result = await pb.send<FireDays>("/api/eco/firms/history", {
        method: "GET",
        query: { from, to, daily: "1" },
      })
      if (!Array.isArray(result.days)) throw new Error("Missing daily fire data")
      return result
    },
    staleTime: 300000,
  })
export function useTimeline(metric: Metric, range: Range) {
  const water = metric === "water",
    fires = metric === "fires"
  const air = useQuery({
    ...airDailyQuery(range.from, range.to),
    enabled: !water && !fires,
    staleTime: 300000,
  })
  const levels = useQuery({ ...riverDays(range), enabled: water })
  const posts = useQuery({ ...riverPostsQuery(), enabled: water })
  const fire = useQuery({ ...fireDays(range), enabled: fires })
  const queries = water ? [levels, posts] : fires ? [fire] : [air]
  return {
    air: air.data,
    levels: levels.data,
    posts: posts.data,
    fire: fire.data,
    loading: queries.some((q) => q.isPending),
    error: queries.some((q) => q.isError),
    retry: () => queries.forEach((q) => void q.refetch()),
  }
}
