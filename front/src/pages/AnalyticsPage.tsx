import { useState } from "react"
import { Link } from "react-router"
import { ArrowLeft, RefreshCw } from "lucide-react"
import { ClientResponseError } from "pocketbase"
import { useAuth } from "@/api/auth"
import { useAnalytics, type Metric, type Period } from "@/api/analytics"
import { Container } from "@/components/layout/Container"
import { Button } from "@/components/ui/button"
import { Tooltip } from "@/components/ui/tooltip"
import { anchors } from "@/content/nav"
import { intlLocale, t } from "@/lib/locale"
import { useDocumentTitle } from "@/lib/useDocumentTitle"
import { cn } from "@/lib/utils"

const title = t("Аналитика сайта", "Аналітыка сайта")
const labels: Record<string, string> = {
  "report-start": t("Начали обращение", "Пачалі зварот"),
  "report-sent": t("Отправили обращение", "Адправілі зварот"),
  "town-details": t("Открыли карточку города", "Адкрылі картку горада"),
  "region-details": t("Открыли сводку области", "Адкрылі зводку вобласці"),
  legend: t("Открыли легенду", "Адкрылі легенду"),
  mobile: t("Телефоны", "Тэлефоны"),
  desktop: t("Компьютеры", "Камп’ютары"),
  tablet: t("Планшеты", "Планшэты"),
  laptop: t("Ноутбуки", "Ноўтбукі"),
  ...Object.fromEntries(anchors.map((a) => ["section:" + a.id, a.label])),
}
const panel = "rounded-2xl border border-border bg-card p-4 md:p-6"
const number = new Intl.NumberFormat(intlLocale)
const date = new Intl.DateTimeFormat(intlLocale, { day: "numeric", month: "short", timeZone: "Europe/Minsk" })
const clock = new Intl.DateTimeFormat(intlLocale, {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Minsk",
})

export function AnalyticsPage() {
  useDocumentTitle(title)
  const { user, isAdmin } = useAuth()
  return (
    <Container className="max-w-7xl py-8 md:py-12">
      {isAdmin && (
        <Link
          className="mb-5 inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
          to="/moderation"
        >
          <ArrowLeft className="size-4" />
          {t("Модерация", "Мадэрацыя")}
        </Link>
      )}
      <h1 className="font-heading text-3xl font-semibold tracking-tight md:text-5xl">{title}</h1>
      {!user ? (
        <Button asChild className="mt-6">
          <Link to="/login?next=/admin/analytics">{t("Войти", "Увайсці")}</Link>
        </Button>
      ) : isAdmin ? (
        <Dashboard adminId={user.id} />
      ) : (
        <p className="mt-5">{t("Доступ только для администратора.", "Доступ толькі для адміністратара.")}</p>
      )}
    </Container>
  )
}

function Dashboard({ adminId }: { adminId: string }) {
  const [period, setPeriod] = useState<Period>(7)
  const query = useAnalytics(period, adminId)
  const data = query.data
  const missing = query.error instanceof ClientResponseError && query.error.status === 503
  return (
    <div className="mt-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex rounded-xl bg-muted p-1">
          {([1, 7, 30] as const).map((days) => (
            <button
              type="button"
              key={days}
              aria-pressed={period === days}
              onClick={() => setPeriod(days)}
              className="min-h-10 cursor-pointer rounded-lg px-3 text-sm font-medium aria-pressed:bg-background aria-pressed:shadow-sm"
            >
              {days === 1 ? t("Сегодня", "Сёння") : days + t(" дней", " дзён")}
            </button>
          ))}
        </div>
        <Button
          variant="outline"
          size="icon-lg"
          disabled={query.isFetching}
          onClick={() => query.refetch()}
          aria-label={t("Обновить", "Абнавіць")}
        >
          <RefreshCw className={cn(query.isFetching && "motion-safe:animate-spin")} />
        </Button>
      </div>
      {query.isPending && <p role="status">{t("Загружаем статистику…", "Загружаем статыстыку…")}</p>}
      {query.isError && (
        <p role="alert" className={panel}>
          {missing
            ? t("Подключите Umami в настройках сервера.", "Падключыце Umami ў наладах сервера.")
            : t(
                "Не удалось обновить данные Umami. Попробуйте ещё раз.",
                "Не ўдалося абнавіць даныя Umami. Паспрабуйце яшчэ раз.",
              )}
        </p>
      )}
      {data && !query.isError && (
        <>
          <p className="text-sm text-muted-foreground">
            Umami{import.meta.env.DEV && t(" · локальный стенд", " · лакальны стэнд")} ·{" "}
            {period !== 1 && date.format(data.start) + " – "}
            {date.format(data.end)}, {clock.format(data.end)} · {t("Минск", "Мінск")}
          </p>
          <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {(
              [
                [t("Посетители", "Наведвальнікі"), data.visitors],
                [t("Просмотры", "Прагляды"), data.views],
                [t("Визиты", "Візіты"), data.visits],
                [t("Активны за 5 мин", "Актыўныя за 5 хв"), data.active],
              ] as const
            ).map(([label, value], i) => (
              <div key={label} className={panel}>
                <dt className="flex items-center gap-2 text-sm text-muted-foreground">
                  {i === 3 && <span className="size-2 rounded-full bg-success" />}
                  {label}
                </dt>
                <dd className="mt-2 font-heading text-3xl font-semibold tabular-nums md:text-4xl">
                  {number.format(value)}
                </dd>
              </div>
            ))}
          </dl>
          {data.views === 0 && (
            <p role="status">
              {t("За этот период просмотров пока нет.", "За гэты перыяд праглядаў пакуль няма.")}
            </p>
          )}
          <Trend
            start={data.start}
            end={data.end}
            hourly={period === 1}
            visitors={data.visitorsByTime}
            views={data.viewsByTime}
          />
          <div className="grid gap-4 md:grid-cols-2">
            <Ranking title={t("Страницы · посетители", "Старонкі · наведвальнікі")} rows={data.pages} />
            <Ranking title={t("Устройства · посетители", "Прылады · наведвальнікі")} rows={data.devices} />
            <Ranking
              title={t("Выбор города на карте", "Выбар горада на карце")}
              rows={data.events.filter((m) => m.x.startsWith("town:"))}
            />
            <Ranking
              title={t("Действия на сайте", "Дзеянні на сайце")}
              rows={data.events.filter((m) => !m.x.includes(":"))}
            />
            <Ranking
              title={t("Просмотры разделов от 1 с", "Прагляды раздзелаў ад 1 с")}
              rows={data.events.filter((m) => m.x.startsWith("section:"))}
            />
            <Ranking title={t("Страны · посетители", "Краіны · наведвальнікі")} rows={data.countries} />
            <Ranking title={t("Источники переходов", "Крыніцы пераходаў")} rows={data.referrers} />
            <section className={panel}>
              <h2 className="font-heading text-lg font-semibold">{t("Визиты", "Візіты")}</h2>
              <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
                <div>
                  <dt>{t("Среднее время", "Сярэдні час")}</dt>
                  <dd className="mt-2 text-2xl">
                    {data.visits ? Math.round(data.seconds / data.visits) + " с" : "—"}
                  </dd>
                </div>
                <div>
                  <dt>{t("Отказы", "Адмовы")}</dt>
                  <dd className="mt-2 text-2xl">
                    {data.visits ? Math.round((100 * data.bounces) / data.visits) + "%" : "—"}
                  </dd>
                </div>
              </dl>
            </section>
          </div>
        </>
      )}
    </div>
  )
}

function Ranking({ title, rows }: { title: string; rows: Metric[] }) {
  const max = Math.max(1, ...rows.map((row) => row.y))
  return (
    <section className={cn(panel, "min-w-0")}>
      <h2 className="font-heading text-lg font-semibold">{title}</h2>
      {!rows.length && (
        <p className="mt-3 text-sm text-muted-foreground">{t("Пока нет данных", "Пакуль няма даных")}</p>
      )}
      <ul className="mt-3 space-y-3">
        {rows.map(({ x, y }) => (
          <li key={x}>
            <div className="flex items-start justify-between gap-4 text-sm">
              <span className="wrap-anywhere">
                {(Object.hasOwn(labels, x) ? labels[x] : x.replace(/^town:/, "")) || "—"}
              </span>
              <span className="font-medium tabular-nums">{number.format(y)}</span>
            </div>
            <div className="mt-1.5 h-1.5 rounded-full bg-muted">
              <div className="h-full rounded-full bg-success" style={{ width: (100 * y) / max + "%" }} />
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}

function Trend({
  start,
  end,
  hourly,
  visitors,
  views,
}: {
  start: number
  end: number
  hourly: boolean
  visitors: Metric[]
  views: Metric[]
}) {
  const step = hourly ? 3600000 : 86400000
  const count = Math.floor((end - start) / step) + 1
  // Umami labels its local buckets with a trailing Z. Match the wall-clock hour in Minsk.
  const bucket = (time: number) => new Date(time + 3 * 3600000).toISOString().slice(0, hourly ? 13 : 10)
  const values = (series: Metric[]) => new Map(series.map(({ x, y }) => [x.slice(0, hourly ? 13 : 10), y]))
  const users = values(visitors),
    hits = values(views)
  const points = Array.from({ length: count }, (_, i) => {
    const time = start + i * step
    return { time, users: users.get(bucket(time)) ?? 0, hits: hits.get(bucket(time)) ?? 0 }
  })
  const max = Math.max(1, ...points.flatMap((p) => [p.users, p.hits]))
  const [selected, setSelected] = useState<number>()
  const point = points.find((p) => p.time === selected) ?? points[points.length - 1]
  const fmt = hourly ? clock : date
  const describe = (p: typeof point) =>
    fmt.format(p.time) +
    " · " +
    t("Посетители", "Наведвальнікі") +
    " " +
    p.users +
    " · " +
    t("Просмотры", "Прагляды") +
    " " +
    p.hits
  return (
    <section className={panel}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-heading text-xl font-semibold">{t("Посещаемость", "Наведвальнасць")}</h2>
        <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-success" />
            {t("Посетители", "Наведвальнікі")}
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-chart-line-primary" />
            {t("Просмотры", "Прагляды")}
          </span>
        </div>
      </div>
      <p aria-live="polite" className="mt-4 text-xs tabular-nums">
        {describe(point)}
      </p>
      <div className="mt-3 flex h-40 border-y border-border">
        {points.map((p) => (
          <Tooltip key={p.time} content={describe(p)} side="top">
            <button
              type="button"
              aria-label={describe(p)}
              aria-pressed={p === point}
              onClick={() => setSelected(p.time)}
              className="flex min-w-0 flex-1 cursor-pointer items-end justify-center gap-px hover:bg-muted aria-pressed:bg-muted/70"
            >
              <span
                className="w-[36%] max-w-7 rounded-t bg-success"
                style={{ height: (90 * p.users) / max + "%" }}
              />
              <span
                className="w-[36%] max-w-7 rounded-t bg-chart-line-primary"
                style={{ height: (90 * p.hits) / max + "%" }}
              />
            </button>
          </Tooltip>
        ))}
      </div>
      <div className="mt-2 flex justify-between text-xs text-muted-foreground">
        <span>{fmt.format(start)}</span>
        {count > 2 && <span>{fmt.format(points[Math.floor(count / 2)].time)}</span>}
        {count > 1 && <span>{fmt.format(points[count - 1].time)}</span>}
      </div>
    </section>
  )
}
