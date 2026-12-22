import { Activity, ArrowLeft, CircleCheck, CircleAlert, RefreshCw } from "lucide-react"
import { Link } from "react-router"
import { useSourceStatus } from "@/api/sourceStatus"
import { Container } from "@/components/layout/Container"
import { Button } from "@/components/ui/button"
import { intlLocale, t } from "@/lib/locale"
import { useDocumentTitle } from "@/lib/useDocumentTitle"

const title = t("Состояние источников", "Стан крыніц")
const bel = t("Белгидромет", "Белгідрамет")
const sources = {
  air: [
    t("Воздух по часам", "Паветра па гадзінах"),
    t("Модель CAMS / Open-Meteo", "Мадэль CAMS / Open-Meteo"),
  ],
  daily: [
    t("Воздух по дням", "Паветра па днях"),
    t("Расчёт по модели CAMS / Open-Meteo", "Разлік паводле мадэлі CAMS / Open-Meteo"),
  ],
  wind: [t("Ветер", "Вецер"), t("Модель Open-Meteo", "Мадэль Open-Meteo")],
  rivers: [t("Уровни рек", "Узроўні рэк"), bel],
  radiation: [t("Радиационный фон", "Радыяцыйны фон"), bel],
  fires: [
    t("Термические аномалии", "Тэрмічныя анамаліі"),
    t("NASA FIRMS · загрузка снимка данных", "NASA FIRMS · загрузка звестак"),
  ],
  news: [t("Гидрологические обзоры", "Гідралагічныя агляды"), bel],
}
const stamp = (value: string, dayOnly = false) =>
  new Date(value).toLocaleString(intlLocale, {
    dateStyle: "medium",
    timeStyle: dayOnly ? undefined : "short",
    timeZone: "Europe/Minsk",
  })

export function SourceStatusPage() {
  useDocumentTitle(title)
  const { data, isFetching, isError, refetch } = useSourceStatus()
  const healthy = data?.feeds.filter((f) => f.ok).length
  return (
    <Container className="max-w-5xl py-8 md:py-14">
      <Link to="/data" className="inline-flex items-center gap-2 text-sm text-link hover:underline">
        <ArrowLeft className="size-4" />
        {t("Данные и методика", "Даныя і методыка")}
      </Link>
      <h1 className="my-6 font-heading text-4xl font-semibold tracking-tight md:text-5xl">{title}</h1>
      <p className="max-w-3xl text-fg-secondary">
        {t(
          "Проверяем дату последних данных на сайте. Для пожаров учитываем время загрузки, даже если спутники не зафиксировали аномалий. Время указано по Минску.",
          "Правяраем дату апошніх даных на сайце. Для пажараў улічваем час загрузкі, нават калі спадарожнікі не зафіксавалі анамалій. Час пазначаны паводле Мінска.",
        )}
      </p>
      <div className="mt-7 flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-muted p-5">
        <div role="status">
          {isError ? (
            <p>
              {t(
                "Не удалось обновить состояние. Данные могут устареть.",
                "Не ўдалося абнавіць стан. Даныя могуць састарэць.",
              )}
            </p>
          ) : data ? (
            <p className="flex items-center gap-2 font-semibold">
              <Activity aria-hidden className="size-5" />
              {t("Актуальные данные", "Актуальныя даныя")} · {healthy} / {data.feeds.length}
            </p>
          ) : (
            t("Проверяем источники…", "Правяраем крыніцы…")
          )}
          {data && (
            <p className="mt-1 text-sm text-muted-foreground">
              {t("Проверка", "Праверка")} · {stamp(data.checkedAt)}
            </p>
          )}
        </div>
        <Button variant="outline" disabled={isFetching} onClick={() => void refetch()}>
          <RefreshCw className="size-4" />
          {t("Обновить", "Абнавіць")}
        </Button>
      </div>
      <ul className="mt-4 divide-y divide-border">
        {data?.feeds.map(({ id, ok, at, limitHours }) => {
          const Icon = ok ? CircleCheck : CircleAlert
          return (
            <li key={id} className="grid gap-2 py-5 md:grid-cols-[1fr_1fr_10rem] md:items-center">
              <div>
                <h2 className="font-semibold">{sources[id][0]}</h2>
                <p className="text-sm text-muted-foreground">{sources[id][1]}</p>
              </div>
              <div className="text-sm">
                {at && <time dateTime={at}>{stamp(at, id === "news" || id === "daily")}</time>}
                <p className="text-muted-foreground">
                  {t("Порог задержки", "Парог затрымкі")} · {limitHours} {t("ч", "гадз.")}
                </p>
              </div>
              <span
                className={
                  "inline-flex items-center gap-2 text-sm font-medium " +
                  (ok ? "text-success-ink" : "text-destructive")
                }
              >
                <Icon aria-hidden className="size-4" />
                {ok
                  ? t("Актуально", "Актуальна")
                  : at
                    ? t("Задержка", "Затрымка")
                    : t("Нет данных", "Няма даных")}
              </span>
            </li>
          )
        })}
      </ul>
    </Container>
  )
}
