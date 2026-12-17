import { queryOptions, useQuery } from "@tanstack/react-query"
import { pb } from "./pb"

export type DatasetId = "daily" | "hourly" | "levels" | "quality" | "emissions"
export type Option = { key: string; label: string; river?: string }
export type Dataset = {
  id: DatasetId
  path: string
  filter: "city" | "post" | "river" | "territory"
  options: Option[]
  fields: string[]
  indicators?: Option[]
  from: string | null
  to: string | null
}
type Catalog = { datasets: Dataset[]; max_rows: number }
export type DataRow = Record<string, string | number | null>
export type Result = {
  meta: {
    dataset: string
    generated_at: string
    count: number
    columns: string[]
    method?: string
    units?: Record<string, string>
    license?: string
    from?: string
    to?: string
  }
  data: DataRow[]
}
export type Selection = { from: string; to: string; locations: string[]; metrics: string[] }

export function dataPath(set: Dataset, filters: Selection) {
  const params = new URLSearchParams({ from: filters.from, to: filters.to })
  if (set.id === "hourly") params.set("interval", "hour")
  if (filters.locations.length) params.set(set.filter, filters.locations.join(","))
  if (filters.metrics.length)
    params.set(set.fields.length ? "fields" : "indicator", filters.metrics.join(","))
  return set.path + "?" + params.toString()
}

export const publicUrl = (path: string) => new URL(pb.buildURL("/api/v1/" + path), location.origin).href

export class DataError extends Error {
  readonly status: number
  constructor(status: number) {
    super("Open data HTTP " + status)
    this.status = status
  }
}

async function load<T>(path: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(publicUrl(path), { signal, credentials: "omit" })
  if (!response.ok) throw new DataError(response.status)
  return response.json()
}

export const catalogQuery = () =>
  queryOptions({
    queryKey: ["open-data", "catalog"],
    queryFn: ({ signal }) => load<Catalog>("datasets", signal),
  })
export const useCatalog = () => useQuery(catalogQuery())
export const useDataset = (path: string, enabled = true) =>
  useQuery({
    queryKey: ["open-data", "result", path],
    queryFn: ({ signal }) => load<Result>(path, signal),
    retry: false,
    staleTime: 60000,
    gcTime: 30000,
    enabled,
  })
