import { describe, expect, it } from "vitest"
import { dataPath, type Dataset, type Selection } from "./openData"
import { citation } from "@/lib/dataExport"

const set: Dataset = {
  id: "hourly",
  path: "air/history",
  filter: "city",
  options: [],
  fields: ["pm10"],
  from: null,
  to: null,
}
const filters: Selection = {
  from: "2026-01-01",
  to: "2026-01-02",
  locations: ["gomel", "mozyr"],
  metrics: ["pm10"],
}

describe("Open Data", () => {
  it("encodes all selected cities and the aggregation interval", () => {
    const url = new URL(dataPath(set, filters), "https://example.org")
    expect(Object.fromEntries(url.searchParams)).toEqual({
      from: filters.from,
      to: filters.to,
      city: "gomel,mozyr",
      interval: "hour",
      fields: "pm10",
    })
  })
  it("omits unselected filters and encodes Cyrillic labels", () => {
    const url = new URL(
      dataPath(
        { ...set, id: "quality", path: "water/quality", filter: "river", fields: [] },
        { ...filters, locations: ["Сож", "Припять"], metrics: [] },
      ),
      "https://example.org",
    )
    expect(url.searchParams.get("river")).toBe("Сож,Припять")
    expect(url.searchParams.has("interval")).toBe(false)
    expect(url.searchParams.has("indicator")).toBe(false)
  })
  it("lists each source once and keeps dates and the query in the reference", () => {
    const reference = citation(
      {
        meta: {
          dataset: "daily",
          generated_at: "2026-01-03T08:00:00Z",
          columns: [],
          count: 2,
          from: filters.from,
          to: filters.to,
        },
        data: [{ source: "https://source.example" }, { source: "https://source.example" }],
      },
      "Воздух",
      "https://example.org/api/v1/air/history",
    )
    expect(reference.match(/source.example/g)).toHaveLength(1)
    expect(reference).toContain("2026-01-01 — 2026-01-02")
    expect(reference).toContain("https://example.org/api/v1/air/history")
  })
})
