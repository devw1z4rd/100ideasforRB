import { useState } from "react"
import { Link } from "react-router"
import { publicUrl, useDataset } from "@/api/openData"
import { Container } from "@/components/layout/Container"
import { Button } from "@/components/ui/button"
import { CopyButton } from "@/components/ui/CopyButton"
import { t } from "@/lib/locale"
import { useDocumentTitle } from "@/lib/useDocumentTitle"
import { title } from "@/content/openData"

const examples = [
  [
    "air/history",
    "city=gomel,mozyr&interval=day&fields=aqi_max,pm2_5_avg",
    t(
      "История воздуха. Даты YYYY-MM-DD. По умолчанию последние 30 дней, для hour — последний доступный день. Для периода используйте from и to.",
      "Гісторыя паветра. Даты YYYY-MM-DD. Звычайна апошнія 30 дзён, для hour — апошні даступны дзень. Для перыяду выкарыстоўвайце from і to.",
    ),
  ],
  [
    "cities",
    "",
    t(
      "Коды городов и координаты центров. GeoNames, CC BY 4.0.",
      "Коды гарадоў і каардынаты цэнтраў. GeoNames, CC BY 4.0.",
    ),
  ],
  [
    "air/current",
    "city=gomel",
    t(
      "Последний доступный модельный час каждого города. Проверьте ts для оценки свежести.",
      "Апошняя даступная мадэльная гадзіна кожнага горада. Праверце ts для ацэнкі свежасці.",
    ),
  ],
  [
    "air/history",
    "interval=hour&city=gomel&fields=us_aqi,pm2_5",
    t(
      "Почасовые значения без прогнозов. Параметры city и fields берите из datasets.",
      "Пагадзінныя значэнні без прагнозаў. Параметры city і fields бярыце з datasets.",
    ),
  ],
  [
    "rivers/levels",
    "river=Сож",
    t(
      "Уровни рек в см над нулём поста. Фильтры river, post (код), from и to (YYYY-MM-DD). По умолчанию 30 дней.",
      "Узроўні рэк у см над нулём паста. Фільтры river, post (код), from і to (YYYY-MM-DD). Звычайна 30 дзён.",
    ),
  ],
  [
    "water/quality",
    "indicator=oxygen",
    t(
      "Квартальные обзоры. Фильтры river, indicator, from и to (YYYY-Q1…Q4). Только экстремумы и отклонения.",
      "Квартальныя агляды. Фільтры river, indicator, from і to (YYYY-Q1…Q4). Толькі экстрэмумы і адхіленні.",
    ),
  ],
  [
    "emissions",
    "territory=Гомельская область",
    t(
      "Годовые данные. Фильтры territory, indicator, from и to (YYYY). Пустое поле pollutant означает итог.",
      "Гадавыя даныя. Фільтры territory, indicator, from і to (YYYY). Пустое поле pollutant азначае вынік.",
    ),
  ],
] as const

export function DevelopersPage() {
  useDocumentTitle("API v1")
  const [index, select] = useState(0)
  const [path, query, note] = examples[index]
  const request = path + (query ? "?" + new URLSearchParams(query) : "")
  const url = publicUrl(request)
  const response = useDataset(request)
  const code = {
    Python:
      'import requests\n\nr = requests.get("' +
      url +
      '", timeout=30)\nr.raise_for_status()\nprint(r.json()["data"][:3])',
    JavaScript:
      'const res = await fetch("' +
      url +
      '")\nif (!res.ok) throw Error(res.statusText)\nconsole.table((await res.json()).data.slice(0, 3))',
    R: 'library(jsonlite)\nhead(fromJSON("' + url + '")$data, 3)',
  }
  const [language, setLanguage] = useState<keyof typeof code>("Python")
  return (
    <Container className="max-w-6xl py-10 md:py-16">
      <Link to="/open-data" className="text-sm text-link">
        ← {title}
      </Link>
      <h1 className="mt-4 font-heading text-4xl font-semibold tracking-tight md:text-5xl">
        {t("Публичный API", "Публічны API")} v1
      </h1>
      <p className="mt-4 max-w-3xl leading-relaxed text-fg-secondary">
        {t(
          "Доступ без регистрации. Каталог содержит периоды, коды территорий и доступные поля для каждого набора.",
          "Доступ без рэгістрацыі. Каталог змяшчае перыяды, коды тэрыторый і даступныя палі для кожнага набору.",
        )}
      </p>
      <a
        href={publicUrl("datasets")}
        target="_blank"
        rel="noreferrer"
        className="mt-3 inline-block font-mono text-sm text-link"
      >
        GET /api/v1/datasets ↗
      </a>
      <div className="mt-8 grid items-start gap-5 md:grid-cols-[244px_minmax(0,1fr)]">
        <div className="grid gap-1">
          {examples.map(([route, params], i) => (
            <button
              type="button"
              className="cursor-pointer rounded-lg px-3 py-2.5 text-left font-mono text-sm hover:bg-muted aria-pressed:bg-primary aria-pressed:text-primary-foreground"
              aria-pressed={i === index}
              key={route + params}
              onClick={() => select(i)}
            >
              <span className="text-success">GET</span> {route}
              {route === "air/history" && (i === 0 ? " · day" : " · hour")}
            </button>
          ))}
        </div>
        <div className="min-w-0 space-y-5">
          <p>{note}</p>
          <section className="space-y-3 rounded-xl border border-border p-4">
            <a
              href={url}
              target="_blank"
              rel="noreferrer"
              className="block font-mono text-sm break-all text-link"
            >
              {url}
            </a>
            <div className="flex flex-wrap gap-2">
              <CopyButton value={url} label={t("Скопировать URL", "Скапіяваць URL")} />
              <Button asChild variant="outline">
                <a href={url + (query ? "&" : "?") + "format=csv"}>CSV ↓</a>
              </Button>
            </div>
            <h2 className="text-sm font-semibold">{t("Ответ · первые записи", "Адказ · першыя запісы")}</h2>
            <pre className="max-h-80 overflow-auto rounded-lg bg-muted p-4 text-xs leading-5">
              {response.data
                ? JSON.stringify({ ...response.data, data: response.data.data.slice(0, 2) }, null, 2)
                : response.isError
                  ? t("Ошибка запроса", "Памылка запыту")
                  : "…"}
            </pre>
          </section>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              {(["Python", "JavaScript", "R"] as const).map((lang) => (
                <Button
                  key={lang}
                  variant={lang === language ? "default" : "ghost"}
                  onClick={() => setLanguage(lang)}
                >
                  {lang}
                </Button>
              ))}
            </div>
            <CopyButton value={code[language]} label={t("Копировать код", "Капіяваць код")} />
          </div>
          <pre className="overflow-auto rounded-lg bg-muted p-4 text-xs leading-6">{code[language]}</pre>
        </div>
      </div>
      <section className="mt-10 max-w-4xl space-y-3 border-t border-border pt-6 leading-relaxed">
        <h2 className="font-heading text-2xl font-semibold">{t("Правила запросов", "Правілы запытаў")}</h2>
        <p>
          {t(
            "Форматы — JSON с meta и data или format=csv (UTF-8, запятая, десятичная точка). Каталог доступен только в JSON. Списки значений передавайте через запятую. Если фильтра нет, вернутся все значения.",
            "Фарматы — JSON з meta і data або format=csv (UTF-8, коска, дзесятковая кропка). Каталог толькі ў JSON. Спісы значэнняў перадавайце праз коску. Калі фільтра няма, вернуцца ўсе значэнні.",
          )}
        </p>
        <p>
          {t(
            "Обе границы включены. Даты по Минску, ts в UTC. Для дневных и часовых рядов максимум 366 дней. До 10 000 строк на запрос. Для длинных рядов разбейте период на части. Пропущенные наблюдения не заполняются.",
            "Абедзве межы ўключаны. Даты паводле Мінска, ts у UTC. Для сутачных і пагадзінных радоў максімум 366 дзён. Да 10 000 радкоў на запыт. Для доўгіх радоў падзяліце перыяд на часткі. Прапушчаныя назіранні не запаўняюцца.",
          )}
        </p>
        <p>
          {t(
            "400 — неверные параметры. 422 — слишком много строк. 429 — повторите запрос позже. Пустая выборка возвращает 200 и data: [].",
            "400 — няправільныя параметры. 422 — зашмат радкоў. 429 — паўтарыце запыт пазней. Пустая выбарка вяртае 200 і data: [].",
          )}
        </p>
        <p>
          {t(
            "Воздух — модель CAMS / Open-Meteo (CC BY 4.0), концентрации в мкг/м³. Указывайте первоисточник из source, период и дату выгрузки. Условия использования различаются по источникам.",
            "Паветра — мадэль CAMS / Open-Meteo (CC BY 4.0), канцэнтрацыі ў мкг/м³. Пазначайце першакрыніцу з source, перыяд і дату выгрузкі. Умовы выкарыстання залежаць ад крыніцы.",
          )}{" "}
          <Link to="/data" className="text-link">
            {t("Методика", "Методыка")} →
          </Link>
        </p>
      </section>
    </Container>
  )
}
