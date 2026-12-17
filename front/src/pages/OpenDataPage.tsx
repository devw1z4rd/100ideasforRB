import { useState } from "react"
import { Link } from "react-router"
import { Check, ChevronDown, CodeXml, Download, Factory, FlaskConical, Waves, Wind } from "lucide-react"
import {
  DataError,
  dataPath,
  publicUrl,
  useCatalog,
  useDataset,
  type Dataset,
  type DatasetId,
  type Option,
  type Result,
} from "@/api/openData"
import { Container } from "@/components/layout/Container"
import { Button } from "@/components/ui/button"
import { CopyButton } from "@/components/ui/CopyButton"
import { fieldName, title, topics } from "@/content/openData"
import { townName } from "@/content/placeNames"
import { addDays } from "@/lib/airStats"
import { citation, saveDataset, type Format } from "@/lib/dataExport"
import { intlLocale, t } from "@/lib/locale"
import { useDocumentTitle } from "@/lib/useDocumentTitle"
import { cn } from "@/lib/utils"

const cards = [
  ["daily", Wind],
  ["levels", Waves],
  ["quality", FlaskConical],
  ["emissions", Factory],
] as const
const input =
  "h-11 w-full min-w-0 rounded-lg border border-input bg-background px-2.5 text-sm focus-visible:outline-ring"
const legend = "mb-2 block text-sm font-medium"
const dateText = (s: string) =>
  /^\d{4}-\d\d-\d\d$/.test(s) ? s.split("-").reverse().join(".") : s.replace("-Q", " · Q")
const number = new Intl.NumberFormat(intlLocale)
const noData = t(
  "Нет данных за выбранный период. Попробуйте изменить фильтры.",
  "Няма даных за выбраны перыяд. Паспрабуйце змяніць фільтры.",
)

export function OpenDataPage() {
  useDocumentTitle(title)
  const catalog = useCatalog()
  const [id, choose] = useState<DatasetId>("daily")
  const dataset = catalog.data?.datasets.find((d) => d.id === id)
  return (
    <Container className="max-w-7xl py-8 md:py-14">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-heading text-4xl font-semibold tracking-tight md:text-6xl">{title}</h1>
        <Button asChild size="lg" variant="outline">
          <Link to="/developers">
            <CodeXml />
            {t("Документация API", "Дакументацыя API")} v1
          </Link>
        </Button>
      </header>
      <p className="mt-3 text-fg-secondary">
        {t(
          "Выберите данные по Гомельской области и скачайте их для своей работы.",
          "Выберыце даныя па Гомельскай вобласці і спампуйце іх для сваёй працы.",
        )}
      </p>
      {catalog.isError ? (
        <div role="alert" className="mt-8">
          {t("Каталог недоступен.", "Каталог недаступны.")}{" "}
          {import.meta.env.DEV &&
            catalog.error instanceof DataError &&
            catalog.error.status === 404 &&
            t(
              "Перезапустите локальный PocketBase, чтобы загрузить API v1. ",
              "Перазапусціце лакальны PocketBase, каб загрузіць API v1. ",
            )}
          <Button variant="outline" onClick={() => catalog.refetch()}>
            {t("Повторить", "Паўтарыць")}
          </Button>
        </div>
      ) : (
        <div className="mt-7 grid grid-cols-2 gap-2 md:grid-cols-4 md:gap-4">
          {cards.map(([key, Icon]) => {
            const active = key === id || (key === "daily" && id === "hourly")
            const item = catalog.data?.datasets.find((d) => d.id === (active ? id : key))
            return (
              <button
                key={key}
                type="button"
                aria-pressed={active}
                onClick={() => !active && choose(key)}
                className="flex cursor-pointer flex-col items-start rounded-2xl border border-border p-3 text-left transition-colors hover:border-foreground/50 aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground md:p-5"
              >
                <span className="flex w-full items-center justify-between">
                  <Icon className={cn("size-5 md:size-6", active ? "text-success" : "text-fg-secondary")} />
                  {active && <Check className="size-4" />}
                </span>
                <span className="mt-4 font-heading text-base leading-tight font-semibold tracking-tight md:text-xl">
                  {topics[key].name}
                </span>
                <span className="mt-1 text-[11px] opacity-80 md:text-sm">
                  {item?.from && item.to
                    ? dateText(item.from) + " – " + dateText(item.to)
                    : catalog.isPending
                      ? "…"
                      : "—"}
                </span>
                <span className="mt-1 text-xs opacity-80">{topics[key].source}</span>
              </button>
            )
          })}
        </div>
      )}
      {dataset && <Builder key={id} dataset={dataset} choose={choose} />}
    </Container>
  )
}

function periodOptions(set: Dataset) {
  if (!set.from || !set.to) return []
  const values: string[] = []
  for (let year = Number(set.from.slice(0, 4)); year <= Number(set.to.slice(0, 4)); year++) {
    if (set.id === "quality") for (let q = 1; q <= 4; q++) values.push(year + "-Q" + q)
    else values.push(String(year))
  }
  return values.filter((v) => v >= set.from! && v <= set.to!)
}

function Builder({ dataset: set, choose }: { dataset: Dataset; choose: (id: DatasetId) => void }) {
  const topic = topics[set.id]
  const air = set.filter === "city"
  const options = periodOptions(set)
  const byPeriod = set.id === "quality" || set.id === "emissions"
  const [locations, setLocations] = useState<string[]>([])
  const [metrics, setMetrics] = useState<string[]>(set.fields.slice(0, 5))
  const [from, setFrom] = useState(() =>
    byPeriod
      ? (set.from ?? "")
      : set.to
        ? [set.from ?? "", addDays(set.to, set.id === "hourly" ? 0 : -29)].sort()[1]
        : "",
  )
  const [to, setTo] = useState(set.to ?? "")
  const [format, setFormat] = useState<Format>("csv")
  const path = dataPath(set, { from, to, locations, metrics })
  const valid = !!from && !!to && from <= to && from >= (set.from ?? "") && to <= (set.to ?? "")
  const periodError = !valid
    ? t("Проверьте границы периода.", "Праверце межы перыяду.")
    : !byPeriod && to > addDays(from, 365)
      ? t("Выберите не более 366 дней.", "Выберыце не больш за 366 дзён.")
      : null
  const result = useDataset(path, !periodError)
  const error =
    periodError ??
    (result.isError
      ? result.error instanceof DataError && result.error.status === 422
        ? t(
            "Больше 10 000 строк. Сократите период или выберите меньше городов.",
            "Больш за 10 000 радкоў. Скараціце перыяд або выберыце менш гарадоў.",
          )
        : t(
            "Не удалось получить данные. Проверьте фильтры или повторите запрос.",
            "Не атрымалася загрузіць даныя. Праверце фільтры або паўтарыце запыт.",
          )
      : null)
  if (!set.from || !set.to) return <p className="mt-6">{noData}</p>
  return (
    <div className="mt-6 grid items-start gap-5 lg:grid-cols-[340px_minmax(0,1fr)]">
      <div className="min-w-0 space-y-5 rounded-2xl bg-muted p-4 md:p-5">
        <h2 className="font-heading text-xl font-semibold">
          {t("Параметры выгрузки", "Параметры выгрузкі")}
        </h2>
        {air && (
          <div className="flex rounded-xl border border-border bg-background p-1">
            {(["daily", "hourly"] as const).map((key) => (
              <button
                type="button"
                key={key}
                aria-pressed={set.id === key}
                className="h-9 flex-1 cursor-pointer rounded-lg text-sm font-medium aria-pressed:bg-primary aria-pressed:text-primary-foreground"
                onClick={() => choose(key)}
              >
                {key === "daily" ? t("По дням", "Па днях") : t("По часам", "Па гадзінах")}
              </button>
            ))}
          </div>
        )}
        <MultiSelect
          title={topic.filter}
          options={set.options.map((o) => ({ ...o, label: air ? townName(o.label) : o.label }))}
          selected={locations}
          change={setLocations}
        />
        <div className="grid grid-cols-2 gap-2">
          {[true, false].map((start) => {
            const value = start ? from : to,
              change = start ? setFrom : setTo
            return (
              <label className="min-w-0" key={String(start)}>
                <span className={legend}>{start ? t("С", "З") : t("По", "Па")}</span>
                {byPeriod ? (
                  <select className={input} value={value} onChange={(e) => change(e.target.value)}>
                    {options.map((o) => (
                      <option key={o} value={o}>
                        {dateText(o)}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="date"
                    className={input + " px-1.5"}
                    min={set.from ?? undefined}
                    max={set.to ?? undefined}
                    value={value}
                    onChange={(e) => change(e.target.value)}
                  />
                )}
              </label>
            )
          })}
        </div>
        {air && (
          <fieldset>
            <legend className={legend}>{t("Показатели", "Паказчыкі")}</legend>
            <div className="flex flex-wrap gap-1.5">
              {set.fields.map((key) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={metrics.includes(key)}
                  onClick={() =>
                    setMetrics((prev) =>
                      prev.includes(key)
                        ? prev.length === 1
                          ? prev
                          : prev.filter((k) => k !== key)
                        : [...prev, key],
                    )
                  }
                  className="inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-full border border-input bg-background px-2.5 text-sm aria-pressed:border-foreground aria-pressed:bg-foreground aria-pressed:text-background"
                >
                  {metrics.includes(key) && <Check className="size-3" />}
                  {fieldName(key)}
                </button>
              ))}
            </div>
            <p className="mt-2 text-xs text-fg-secondary">
              {t("Концентрации в мкг/м³ · индекс US AQI", "Канцэнтрацыі ў мкг/м³ · індэкс US AQI")}
            </p>
          </fieldset>
        )}
        {set.indicators && (
          <MultiSelect
            title={t("Показатели", "Паказчыкі")}
            options={set.indicators.map((o) => ({ ...o, label: fieldName(o.key) }))}
            selected={metrics}
            change={setMetrics}
          />
        )}
        <div>
          <span className={legend}>{t("Формат файла", "Фармат файла")}</span>
          <div className="flex gap-2">
            {(["csv", "xlsx", "json"] as const).map((f) => (
              <button
                type="button"
                key={f}
                aria-pressed={format === f}
                onClick={() => setFormat(f)}
                className="h-10 flex-1 cursor-pointer rounded-lg border border-input bg-background text-sm font-medium aria-pressed:border-primary aria-pressed:ring-1 aria-pressed:ring-primary"
              >
                {f === "xlsx" ? "Excel" : f.toUpperCase()}
              </button>
            ))}
          </div>
        </div>
        <DownloadButton
          format={format}
          result={error ? undefined : result.data}
          url={publicUrl(path)}
          title={topic.name}
        />
      </div>
      <div className="min-w-0 space-y-4">
        <section className="overflow-hidden rounded-2xl border border-border">
          <div className="flex flex-wrap items-center justify-between gap-2 p-4 md:p-5">
            <h2 className="font-heading text-xl font-semibold">{t("Предпросмотр", "Папярэдні прагляд")}</h2>
            {!error && result.data && (
              <span className="text-sm text-fg-secondary">
                {t("Строк", "Радкоў")} · {number.format(result.data.meta.count)}
              </span>
            )}
          </div>
          {error ? (
            <p className="p-5 pt-1 text-sm" role="alert">
              {error}
            </p>
          ) : result.data ? (
            <Preview result={result.data} />
          ) : (
            <p className="p-5" role="status">
              {t("Загружаем данные…", "Загружаем даныя…")}
            </p>
          )}
        </section>
        <section className="space-y-2 rounded-2xl border border-border p-4 text-sm md:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold">
              {topic.source}
              {air && " · CC BY 4.0"}
            </h3>
            {!!result.data?.data.length && !error && (
              <CopyButton
                value={citation(result.data, topic.name, publicUrl(path))}
                label={t("Скопировать для цитирования", "Скапіяваць для цытавання")}
              />
            )}
          </div>
          <p className="leading-relaxed text-fg-secondary">{topic.note}</p>
          <Link className="inline-block text-link hover:underline" to="/data">
            {t("Источники и методика", "Крыніцы і методыка")} →
          </Link>
        </section>
        {!error && (
          <div className="rounded-2xl bg-muted p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="text-sm">{t("Запрос к API", "Запыт да API")}</strong>
              <CopyButton value={publicUrl(path)} label={t("Скопировать URL", "Скапіяваць URL")} />
            </div>
            <a
              className="mt-2 block font-mono text-xs leading-5 break-all text-link hover:underline"
              href={publicUrl(path)}
              target="_blank"
              rel="noreferrer"
            >
              {publicUrl(path)}
            </a>
          </div>
        )}
      </div>
    </div>
  )
}

function MultiSelect({
  title,
  options,
  selected,
  change,
}: {
  title: string
  options: Option[]
  selected: string[]
  change: (v: string[]) => void
}) {
  const all = t("Все", "Усе")
  const text = options
    .filter((o) => selected.includes(o.key))
    .map((o) => o.label)
    .join(", ")
  return (
    <div>
      <span className={legend}>{title}</span>
      <details className="rounded-lg border border-input bg-background text-sm">
        <summary
          aria-label={title + " · " + (text || all)}
          className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 py-2"
        >
          <span className="line-clamp-2">{text || all + " (" + options.length + ")"}</span>
          <ChevronDown className="size-4 shrink-0" />
        </summary>
        <div className="max-h-52 overflow-y-auto overscroll-contain border-t border-border p-1">
          <button
            type="button"
            onClick={() => change([])}
            className="flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-lg px-2 text-link hover:bg-muted"
          >
            {all}
            {!selected.length && <Check className="size-4" />}
          </button>
          {options.map((o) => (
            <label
              key={o.key}
              className="flex min-h-9 cursor-pointer items-center gap-2 rounded-lg px-2 hover:bg-muted"
            >
              <input
                type="checkbox"
                className="size-4 shrink-0 accent-foreground"
                checked={selected.includes(o.key)}
                onChange={(e) =>
                  change(e.target.checked ? [...selected, o.key] : selected.filter((v) => v !== o.key))
                }
              />
              {o.label}
            </label>
          ))}
        </div>
      </details>
    </div>
  )
}

function Preview({ result }: { result: Result }) {
  const { meta, data } = result
  if (!data.length) return <p className="p-5">{noData}</p>
  const cols = meta.columns.filter((k) => !["city", "kind", "source"].includes(k))
  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm whitespace-nowrap tabular-nums">
          <thead className="bg-muted">
            <tr>
              {cols.map((c) => (
                <th key={c} className="px-4 py-3 font-medium">
                  {fieldName(c)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {data.slice(0, 7).map((row, i) => (
              <tr key={i}>
                {cols.map((c) => {
                  const v = row[c]
                  return (
                    <td key={c} className="max-w-64 px-4 py-3 whitespace-normal">
                      {v === null
                        ? "—"
                        : typeof v === "number"
                          ? c === "year" || c === "post"
                            ? v
                            : number.format(v)
                          : c === "indicator"
                            ? fieldName(v)
                            : c === "date"
                              ? dateText(v)
                              : c === "ts"
                                ? v.slice(0, 16).replace("T", " ")
                                : v}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="border-t border-border px-4 py-3 text-xs text-fg-secondary">
        {t("Показано", "Паказана")} {Math.min(7, data.length)} {t("из", "з")} {number.format(meta.count)} ·{" "}
        {dateText(meta.from ?? "")} — {dateText(meta.to ?? "")}
      </p>
    </>
  )
}

function DownloadButton({
  format,
  result,
  url,
  title,
}: {
  format: Format
  result?: Result
  url: string
  title: string
}) {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const content = (
    <>
      <Download />
      {t("Скачать", "Спампаваць")} {format.toUpperCase()}
    </>
  )
  const style = "h-12 w-full text-base"
  if (format === "csv" && result?.data.length)
    return (
      <Button asChild className={style}>
        <a href={url + "&format=csv"} download>
          {content}
        </a>
      </Button>
    )
  return (
    <div>
      <Button
        className={style}
        disabled={busy || !result?.data.length}
        onClick={async () => {
          if (!result) return
          setBusy(true)
          setFailed(false)
          try {
            if (format !== "csv") await saveDataset(result, format, citation(result, title, url))
          } catch {
            setFailed(true)
          } finally {
            setBusy(false)
          }
        }}
      >
        {busy ? t("Готовим файл…", "Рыхтуем файл…") : content}
      </Button>
      {failed && (
        <p role="alert" className="mt-2 text-sm">
          {t("Не удалось сохранить файл. Попробуйте CSV.", "Не ўдалося захаваць файл. Паспрабуйце CSV.")}
        </p>
      )}
    </div>
  )
}
