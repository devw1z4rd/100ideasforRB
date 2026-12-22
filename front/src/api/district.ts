import { queryOptions, useQuery } from "@tanstack/react-query"
import { publicStatuses } from "@/content/reports"
import { minskDayStart } from "@/lib/airHourly"
import { addDays, type Range } from "@/lib/airStats"
import { pb } from "./pb"
import { pbDay } from "./dates"
import { reportsFilter } from "./reports"
import type { AirDailyResponse, ReportsResponse } from "./pocketbase-types"

export const districtAirQuery = (point: string, { from, to }: Range) =>
  queryOptions({
    queryKey: ["district", "air", point, from, to],
    enabled: !!point,
    queryFn: async () => {
      const rows = await pb.collection("air_daily").getFullList<AirDailyResponse>({
        filter: pb.filter("point = {:point} && date >= {:from} && date <= {:to}", {
          point,
          from: from + " 00:00:00.000Z",
          to: to + " 00:00:00.000Z",
        }),
        fields: "date,aqi_max,pm2_5_avg",
        sort: "date",
      })
      return rows.map((r) => ({ day: pbDay(r.date), aqi: r.aqi_max, pm: r.pm2_5_avg }))
    },
    staleTime: 300_000,
  })

export const districtReportsQuery = (district: string, { from, to }: Range) =>
  queryOptions({
    queryKey: ["district", "reports", district, from, to],
    queryFn: () =>
      pb.collection("reports").getFullList<Pick<ReportsResponse, "status" | "created">>({
        filter:
          reportsFilter({ district, status: publicStatuses, duplicates: "exclude" }) +
          pb.filter(" && created >= {:from} && created < {:until}", {
            from: minskDayStart(from),
            until: minskDayStart(addDays(to, 1)),
          }),
        fields: "status,created",
      }),
    staleTime: 60_000,
  })

export const useDistrictAir = (point: string, range: Range) => useQuery(districtAirQuery(point, range))
export const useDistrictReports = (district: string, range: Range) =>
  useQuery(districtReportsQuery(district, range))
