import { useMemo, type ReactNode } from "react"
import { Link, useNavigate, useParams } from "react-router"
import { useDistrictFire } from "@/api/firms"
import { coverageDays } from "@/lib/firms"
import { Flame, ArrowUpRight, Printer, Trees, Waves, Wind, Radiation, MessagesSquare } from "lucide-react"
import { useLatestAir } from "@/api/air"
import { parsePbDate } from "@/api/dates"
import { useDistrictAir, useDistrictReports } from "@/api/district"
import { useMapLayer } from "@/api/mapLayers"
import { useRadiation } from "@/api/radiation"
import { useAirPoints, useDistrictGeometry, type DistrictWithGeometry } from "@/api/reference"
import { useRiverLevels, useRiverPosts } from "@/api/rivers"
import { Container } from "@/components/layout/Container"
import { map, radiationSource } from "@/content/map"
import { districtLabel, districtName, townName } from "@/content/placeNames"
import { addDays, minskToday } from "@/lib/airStats"
import { aqiCategory, AQI_SCALE } from "@/lib/aqi"
import { districtPoints } from "@/lib/compare"
import { formatNumber } from "@/lib/format"
import { fitProjection, geometryPath, inGeometry } from "@/lib/geo"
import { intlLocale, isBelarusian, t } from "@/lib/locale"
import { airSummary, districtSlug, intersects, type AirDay } from "@/lib/passport"
import { summarizePosts } from "@/lib/rivers"
import { useDocumentTitle } from "@/lib/useDocumentTitle"
import { NotFoundPage } from "./NotFoundPage"
import "./district.css"

const title = t("Экологический паспорт", "Экалагічны пашпарт")
const loading = t("Загружаем данные…", "Загружаем даныя…")
const failed = t("Не удалось загрузить данные", "Не ўдалося загрузіць даныя")
const label = (d: DistrictWithGeometry) => districtLabel(districtName(d))
const url = (name: string) => "/district/" + encodeURIComponent(districtSlug(name))
const date = (day: string) => day.split("-").reverse().join(".")
const stamp = (ts: string) =>
  parsePbDate(ts)?.toLocaleString(intlLocale, {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "Europe/Minsk",
  })
const span = (from: string, to: string) => date(from) + " – " + date(to)
const link = "inline-flex items-center gap-1 text-sm font-medium hover:underline print:hidden"

export function DistrictPage() {
  const districts = useDistrictGeometry()
  const { slug = "gomel" } = useParams()
  if (districts.isPending || districts.isError)
    return (
      <Container className="py-24" role="status">
        {districts.isError ? failed : loading}
      </Container>
    )
  const selected = districts.data.find((d) => districtSlug(d.name) === slug)
  if (!selected) return <NotFoundPage />
  return <Passport selected={selected} list={districts.data} />
}

function Locator({ list, selected }: { list: DistrictWithGeometry[]; selected: DistrictWithGeometry }) {
  const projection = fitProjection(
    list.flatMap((d) => (d.geometry ? [d.geometry] : [])),
    500,
  )
  if (!projection.height) return null
  return (
    <svg
      viewBox={`-3 -3 506 ${projection.height + 6}`}
      className="mx-auto max-h-52 w-full print:max-h-28"
      aria-label={t("Районы Гомельской области", "Раёны Гомельскай вобласці")}
    >
      {list.map(
        (d) =>
          d.geometry && (
            <Link
              key={d.id}
              to={url(d.name)}
              aria-label={label(d)}
              aria-current={d.id === selected.id ? "page" : undefined}
              className="group"
            >
              <path
                d={geometryPath(d.geometry, projection, 0.3)}
                fillRule="evenodd"
                stroke="var(--background)"
                strokeWidth="1.5"
                className={
                  d.id === selected.id
                    ? "fill-success-ink"
                    : "fill-(--bar-muted) group-hover:fill-success group-focus-visible:fill-success"
                }
              />
            </Link>
          ),
      )}
    </svg>
  )
}

function Section({
  icon,
  heading,
  children,
  source,
}: {
  icon: ReactNode
  heading: string
  children: ReactNode
  source: ReactNode
}) {
  return (
    <section className="flex min-w-0 flex-col gap-5 rounded-2xl border border-input p-5 md:p-7 print:break-inside-avoid print:gap-2 print:p-3">
      <h2 className="flex items-center gap-2 font-heading text-xl font-semibold tracking-tight [&>svg]:size-5 [&>svg]:text-success-ink">
        {icon}
        {heading}
      </h2>
      <div className="grow space-y-3">{children}</div>
      <div className="border-t border-border pt-3 text-xs leading-relaxed text-fg-secondary print:pt-1">
        {source}
      </div>
    </section>
  )
}

function AirHistory({ rows, end }: { rows: AirDay[]; end: string }) {
  const stats = airSummary(rows, end)
  const from = addDays(end, -29)
  if (!stats.days) return <p>{t("Нет суточных данных", "Няма сутачных даных")}</p>
  return (
    <>
      <p>
        <strong className="font-heading text-3xl tracking-tight">
          {stats.good} / {stats.days}
        </strong>
        <br />
        {t("дней с хорошим качеством воздуха по AQI", "дзён з добрай якасцю паветра паводле AQI")}
        {stats.days < 365 && (
          <span className="block text-xs text-fg-secondary">
            {t("Дней без данных", "Дзён без даных")} · {365 - stats.days}
          </span>
        )}
      </p>
      <div className="flex h-3 overflow-hidden rounded-full" aria-hidden="true">
        {AQI_SCALE.map((c) => (
          <div
            key={c.level}
            style={{
              background: c.color,
              width: (100 * (stats.counts.get(c.level) ?? 0)) / stats.days + "%",
            }}
          />
        ))}
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {AQI_SCALE.map((c) => {
          const n = stats.counts.get(c.level) ?? 0
          return (
            n > 0 && (
              <li key={c.level}>
                <span className="mr-1 inline-block size-2 rounded-full" style={{ background: c.color }} />
                {c.label} · {n}
              </li>
            )
          )
        })}
      </ul>
      <h3 className="pt-2 font-medium">
        {t("Средняя концентрация", "Сярэдняя канцэнтрацыя")} PM₂.₅ · {t("мкг/м³", "мкг/м³")}
      </h3>
      {[
        [span(from, end), stats.current],
        [span(addDays(from, -30), addDays(from, -1)), stats.previous],
      ].map(([range, value]) => (
        <div key={range} className="flex flex-wrap justify-between gap-1 text-sm tabular-nums">
          <span>{range}</span>
          <b>{typeof value === "number" ? formatNumber(value, 1) : t("Неполный период", "Няпоўны перыяд")}</b>
        </div>
      ))}
    </>
  )
}

function Passport({ selected, list }: { selected: DistrictWithGeometry; list: DistrictWithGeometry[] }) {
  const navigate = useNavigate()
  useDocumentTitle(label(selected) + " · " + title)
  const today = minskToday(),
    end = addDays(today, -1),
    range = { from: addDays(end, -364), to: end }
  const points = useAirPoints(),
    current = useLatestAir()
  const pointId = districtPoints(list, points.data ?? []).get(selected.id)
  const point = points.data?.find((p) => p.id === pointId)
  const daily = useDistrictAir(pointId ?? "", range)
  const latest = pointId ? current.data?.get(pointId) : undefined
  const category = aqiCategory(latest?.us_aqi)
  const posts = useRiverPosts(),
    levels = useRiverLevels()
  const rivers = summarizePosts(
    (posts.data ?? []).filter((p) => p.district === selected.id),
    levels.data ?? [],
  )
  const radiation = useRadiation(true)
  const stations = radiation.data?.filter((p) => inGeometry(p.lon, p.lat, selected.geometry)) ?? []
  const protectedAreas = useMapLayer("protected")
  const layer = protectedAreas.data?.layer === "protected" ? protectedAreas.data : undefined
  const areas = useMemo(
    () => layer?.sites.filter((s) => selected.geometry && intersects(selected.geometry, s.geometry)) ?? [],
    [layer, selected],
  )
  const reports = useDistrictReports(selected.id, range)
  const resolved = reports.data?.filter((r) => r.status === "resolved").length
  const fire = useDistrictFire(selected.id, range)
  const busy =
    [points, current, posts, levels, radiation, protectedAreas, reports, fire].some((q) => q.isPending) ||
    Boolean(pointId && daily.isPending)
  const period = span(range.from, end)
  return (
    <Container className="passport max-w-6xl py-10 md:py-14">
      <div className="mb-5 flex items-center justify-between gap-3 print:hidden">
        <select
          aria-label={t("Выбрать район", "Выбраць раён")}
          className="h-11 min-w-0 rounded-lg border border-input bg-background px-2 text-sm font-medium md:px-3 md:text-base"
          value={selected.name}
          onChange={(e) => navigate(url(e.target.value))}
        >
          {list.map((d) => (
            <option key={d.id} value={d.name}>
              {label(d)}
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={busy}
          onClick={() => window.print()}
          className="flex h-11 cursor-pointer items-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-50"
        >
          <Printer size={16} /> <span className="hidden sm:inline">{t("Печать /", "Друк /")}</span> PDF
        </button>
      </div>
      <div className="grid items-center gap-5 rounded-2xl bg-muted p-6 md:grid-cols-[3fr_2fr] md:p-9 print:grid-cols-[3fr_2fr] print:p-4">
        <div>
          <p className="text-xs font-semibold tracking-widest text-success-ink uppercase">{title}</p>
          <h1 className="mt-3 font-heading text-[clamp(30px,4vw,54px)] leading-[1.07] font-semibold tracking-[-.035em] [overflow-wrap:anywhere]">
            {label(selected)}
          </h1>
          <p className="mt-4 text-sm text-fg-secondary">
            {t("Гомельская область", "Гомельская вобласць")} · {date(today)}
          </p>
          <Link to={"/compare?a=" + encodeURIComponent(selected.name)} className={link + " mt-6"}>
            {t("Сравнить районы", "Параўнаць раёны")} <ArrowUpRight size={16} />
          </Link>
        </div>
        <div>
          <Locator list={list} selected={selected} />
          <p className="mt-2 text-center text-xs text-fg-secondary">
            <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>
          </p>
        </div>
      </div>
      <div className="mt-5 grid gap-5 md:grid-cols-2 print:mt-3 print:grid-cols-2 print:gap-3">
        <Section
          icon={<Wind />}
          heading={t("Воздух", "Паветра")}
          source={
            <>
              <a className="underline" href="https://open-meteo.com/en/docs/air-quality-api">
                {t("Модель CAMS через Open-Meteo", "Мадэль CAMS праз Open-Meteo")}
              </a>
              <br />
              {t("Суточный максимум US AQI", "Сутачны максімум US AQI")} · {period}
            </>
          }
        >
          {points.isError ? (
            failed
          ) : points.isPending ? (
            loading
          ) : !point ? (
            t("Нет точки расчёта", "Няма пункта разліку")
          ) : (
            <>
              <p className="text-sm text-fg-secondary">
                {townName(point.name)} · {t("модельные данные", "мадэльныя даныя")}
              </p>
              {current.isError ? (
                failed
              ) : current.isPending ? (
                loading
              ) : latest && category && latest.us_aqi != null ? (
                <p>
                  <b className="text-2xl">US AQI {Math.round(latest.us_aqi)}</b> · {category.label}
                  <br />
                  <span className="text-sm text-fg-secondary">{stamp(latest.ts)}</span>
                </p>
              ) : (
                <p>{t("Нет свежего расчёта AQI", "Няма свежага разліку AQI")}</p>
              )}
              {daily.isError ? (
                failed
              ) : daily.isPending ? (
                loading
              ) : (
                <AirHistory rows={daily.data} end={end} />
              )}
            </>
          )}
        </Section>
        <div className="grid gap-5 print:gap-3">
          <Section
            icon={<Waves />}
            heading={t("Уровни рек", "Узроўні рэк")}
            source={
              <a href="https://pogoda.by/" className="underline">
                {t(
                  "Белгидромет · уровень над нулём поста, изменение за сутки",
                  "Белгідрамет · узровень над нулём паста, змяненне за суткі",
                )}
              </a>
            }
          >
            {posts.isError || levels.isError
              ? failed
              : posts.isPending || levels.isPending
                ? loading
                : rivers.length
                  ? rivers.map(({ post, latest: l }) => (
                      <div key={post.id} className="flex flex-wrap justify-between gap-2">
                        <div>
                          {post.river} · {townName(post.name)}
                          <p className="text-xs text-fg-secondary">{date(l.day)}</p>
                        </div>
                        <b>
                          {l.level} см ({l.change > 0 ? "+" : ""}
                          {l.change} см)
                        </b>
                      </div>
                    ))
                  : t("Нет данных гидропостов за 30 дней", "Няма даных гідрапастоў за 30 дзён")}
          </Section>
          <Section
            icon={<Radiation />}
            heading={t("Гамма-излучение", "Гама-выпраменьванне")}
            source={
              <a href={radiationSource.url} className="underline">
                {t("Белгидромет · мощность дозы", "Белгідрамет · магутнасць дозы")}
              </a>
            }
          >
            {radiation.isError
              ? failed
              : radiation.isPending
                ? loading
                : !selected.geometry
                  ? failed
                  : stations.length
                    ? stations.map((s) => (
                        <div key={s.station} className="flex flex-wrap justify-between gap-2">
                          <div>
                            {townName(s.station)}
                            <p className="text-xs text-fg-secondary">
                              {stamp(s.observed_at)} {s.stale && t("· устарело", "· састарэла")}
                            </p>
                          </div>
                          <b>
                            {formatNumber(s.dose_rate, 2)} {map.radiationUnit}
                          </b>
                        </div>
                      ))
                    : t("Нет данных станций в границах района", "Няма даных станцый у межах раёна")}
          </Section>
        </div>
        <Section
          icon={<Trees />}
          heading={t("Охраняемые территории", "Ахоўныя тэрыторыі")}
          source={
            <>
              OpenStreetMap · {layer && date(layer.period)} ·{" "}
              {t("пересечение границ на карте", "перасячэнне межаў на карце")}
            </>
          }
        >
          {protectedAreas.isError ? (
            failed
          ) : protectedAreas.isPending ? (
            loading
          ) : !selected.geometry ? (
            failed
          ) : areas.length ? (
            <ul className="list-disc space-y-2 pl-5 marker:text-success-ink">
              {areas.map((a) => (
                <li key={a.id}>{(isBelarusian && a.be) || a.name}</li>
              ))}
            </ul>
          ) : (
            t("В этом слое нет объектов в границах района", "У гэтым слоі няма аб’ектаў у межах раёна")
          )}
        </Section>
        <Section icon={<Flame />} heading={t("Термические аномалии", "Тэрмічныя анамаліі")}
          source={<Link className="hover:underline" to="/data#data-firms">NASA FIRMS · VIIRS · {period}</Link>}>
          {fire.isError ? failed : fire.data && <>
            <p>{fire.data.coverage.length ? t("Спутниковых отметок", "Спадарожнікавых адзнак") + " · " + fire.data.total : t("Нет данных за период", "Няма даных за перыяд")}</p>
            {fire.data.coverage.length > 0 && coverageDays(fire.data.coverage,range,Date.now()).partial &&
              <p className="text-sm text-fg-secondary">{t("Данные за период неполные", "Даныя за перыяд няпоўныя")}</p>}
            {fire.data.last && <p>{t("Последняя в архиве", "Апошняя ў архіве")} · {stamp(fire.data.last.at)}</p>}
            <p className="text-xs text-fg-secondary">{t("Один очаг может дать несколько отметок. Пожар требует подтверждения.", "Адзін ачаг можа даць некалькі адзнак. Пажар патрабуе пацвярджэння.")}</p>
          </>}
        </Section>
        <Section
          icon={<MessagesSquare />}
          heading={t("Обращения жителей", "Звароты жыхароў")}
          source={
            <>
              ecogomel.by ·{" "}
              {t("опубликованы, без дублей, по дате подачи", "апублікаваныя, без дублікатаў, па даце падачы")}{" "}
              · {period}
            </>
          }
        >
          {reports.isError ? (
            failed
          ) : reports.isPending ? (
            loading
          ) : (
            <div className="flex flex-wrap gap-8">
              {[
                [t("Всего", "Усяго"), reports.data.length],
                [t("Решено", "Вырашана"), resolved],
              ].map(([name, value]) => (
                <p key={name}>
                  <b className="block text-3xl">{value}</b>
                  {name}
                </p>
              ))}
            </div>
          )}
          <Link className={link} to={"/reports?district=" + selected.id}>
            {t("Все обращения", "Усе звароты")} <ArrowUpRight size={16} />
          </Link>
        </Section>
      </div>
      <p className="mt-5 text-sm text-fg-secondary">
        {t("Время указано по Минску.", "Час пазначаны па Мінску.")}{" "}
        <Link to="/data" className="underline">
          {t("Источники и методика", "Крыніцы і методыка")}
        </Link>{" "}
        · ecogomel.by
      </p>
    </Container>
  )
}
