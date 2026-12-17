import type { Result } from "@/api/openData"

export type Format = "csv" | "json" | "xlsx"

export function citation(result: Result, title: string, url: string) {
  const { meta, data } = result
  const sources = [...new Set(data.map((row) => row.source).filter(Boolean))]
  return [
    title + " · EcoGomel",
    [meta.from, meta.to].join(" — "),
    meta.method,
    meta.license,
    ...sources,
    url,
    meta.generated_at,
  ]
    .filter(Boolean)
    .join("\n")
}

export async function saveDataset(result: Result, format: Exclude<Format, "csv">, reference: string) {
  const { data, meta } = result
  const file = ["ecogomel", meta.dataset, meta.from, meta.to].join("-") + "." + format
  if (format === "xlsx") {
    const { default: write } = await import("write-excel-file/browser")
    const headers = meta.columns.map((value) => ({ value, fontWeight: "bold" as const }))
    return write([
      {
        sheet: "Data",
        data: [headers, ...data.map((row) => meta.columns.map((key) => row[key]))],
        columns: meta.columns.map((key) => ({ width: key === "source" ? 54 : 20 })),
        stickyRowsCount: 1,
      },
      {
        sheet: "Metadata",
        data: [...reference.split("\n").map((line) => [line]), ...Object.entries(meta.units ?? {})],
        columns: [{ width: 90 }, { width: 24 }],
      },
    ]).toFile(file)
  }
  const blob = new Blob([JSON.stringify(result, null, 2)], { type: "application/json" })
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = file
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
