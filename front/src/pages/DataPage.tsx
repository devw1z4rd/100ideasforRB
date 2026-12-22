import { isBelarusian, t } from "@/lib/locale"
import type { ReactNode } from "react"
import { Link } from "react-router"
import { Container } from "@/components/layout/Container"
import { air } from "@/content/air"
import { dataPage } from "@/content/data"
import { enterprises } from "@/content/enterprises"
import { compare } from "@/content/compare"
import { map } from "@/content/map"
import { news } from "@/content/news"
import { water } from "@/content/water"
import { Tooltip } from "@/components/ui/tooltip"
import { AQI_SCALE, type AqiCategory } from "@/lib/aqi"
import { useDocumentTitle } from "@/lib/useDocumentTitle"

const h2 = "font-heading text-[clamp(24px,2.6vw,32px)] leading-[1.15] font-semibold tracking-[-0.02em]"
const sourceLink = "font-medium text-link transition-colors hover:text-link-hover"

const aqiRange = ({ min, max }: AqiCategory) =>
  Number.isFinite(max) ? `${min}–${max}` : isBelarusian ? `${min} і вышэй` : `${min} и выше`

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="mt-14">
      <h2 id={id} className={h2}>
        {title}
      </h2>
      {children}
    </section>
  )
}

export function DataPage() {
  useDocumentTitle(dataPage.title)
  const { aqi } = dataPage

  return (
    <Container className="py-16 md:py-24">
      <h1 className="font-heading text-[clamp(32px,4vw,48px)] leading-[1.05] font-semibold tracking-[-0.03em]">
        {dataPage.title}
      </h1>
      <p className="mt-4 max-w-[70ch] text-base leading-[1.55] text-fg-secondary">{dataPage.lead}</p>
      <Link to="/status" className={sourceLink + " mt-4 mr-6 inline-block"}>
        {t("Состояние источников", "Стан крыніц")} →
      </Link>
      <Link to="/open-data" className={sourceLink + " mt-4 inline-block"}>
        {t("Скачать открытые данные", "Спампаваць адкрытыя даныя")} →
      </Link>

      <Section id="data-sources" title={dataPage.sources.title}>
        <ul className="mt-6 divide-y divide-border border-y border-border">
          {[
            ...air.sources.map((source) => ({ source, usedOn: dataPage.sources.airUsedOn })),
            ...enterprises.sourcesList.map((source) => ({
              source,
              usedOn: dataPage.sources.enterprisesUsedOn,
            })),
            ...water.sources.map((source) => ({ source, usedOn: dataPage.sources.waterUsedOn })),
            ...news.sources.map((source) => ({ source, usedOn: dataPage.sources.newsUsedOn })),
            ...compare.sources.map((source) => ({ source, usedOn: dataPage.sources.compareUsedOn })),
            ...map.sources.map((source) => ({ source, usedOn: dataPage.sources.mapUsedOn })),
          ].map(({ source, usedOn }) => (
            <li
              key={`${source.label}-${source.url}`}
              className="grid gap-1 py-4 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] md:gap-8"
            >
              <div>
                <a href={source.url} target="_blank" rel="noreferrer" className={sourceLink}>
                  {source.title}
                </a>
                <p className="text-[13px] text-muted-foreground">
                  {source.publisher}, {source.year}
                </p>
              </div>
              <p className="text-[13px] text-muted-foreground md:text-right">
                <span className="block first-letter:uppercase">{source.label}</span>
                {usedOn}
              </p>
            </li>
          ))}
        </ul>
      </Section>

      <Section id="data-firms" title={t("Спутниковые термические аномалии", "Спадарожнікавыя тэрмічныя анамаліі")}>
        <p className="mt-3 max-w-[70ch] text-fg-secondary">
          <a className={sourceLink} href="https://firms.modaps.eosdis.nasa.gov/country/">{t("Годовые файлы NASA FIRMS", "Гадавыя файлы NASA FIRMS")}</a>
          {t(
            " для Беларуси с 2020 года содержат наблюдения NOAA-20. Пополняем архив оперативными данными двух спутников. Между выгрузками возможны пропуски. Повторные пролёты над одним очагом учитываются отдельно. Плотность рассчитана по всем отметкам в ячейках 0,05° и зависит от масштаба. В режиме точек видны до 300 последних наблюдений.",
            " для Беларусі з 2020 года змяшчаюць назіранні NOAA-20. Папаўняем архіў аператыўнымі данымі двух спадарожнікаў. Паміж выгрузкамі магчымыя пропускі. Паўторныя пралёты над адным ачагом улічваюцца асобна. Шчыльнасць разлічана па ўсіх адзнаках у ячэйках 0,05° і залежыць ад маштабу. У рэжыме пунктаў бачна да 300 апошніх назіранняў.",
          )}
        </p>
        <p className="mt-3 max-w-[70ch] text-fg-secondary">
          <a className={sourceLink} href="https://firms.modaps.eosdis.nasa.gov/active_fire/">NASA LANCE FIRMS</a>
          {t(
            " публикует наблюдения VIIRS со спутников NOAA-20 и NOAA-21. Каждые 30 минут запрашиваем европейские файлы за 7 дней и отбираем центры пикселей внутри границ Гомельщины. Период отсчитывается от текущего момента. Время наблюдения и загрузки показано по Минску.",
            " публікуе назіранні VIIRS са спадарожнікаў NOAA-20 і NOAA-21. Кожныя 30 хвілін запытваем еўрапейскія файлы за 7 дзён і адбіраем цэнтры пікселяў у межах Гомельшчыны. Перыяд адлічваецца ад бягучага моманту. Час назірання і загрузкі паказаны па Мінску.",
          )}
        </p>
        <p className="mt-3 max-w-[70ch] text-fg-secondary">
          {t(
            "Один очаг может дать несколько отметок. Источником нагрева может быть предприятие. Облака и интервалы между пролётами ограничивают обнаружение. FRP — мощность теплового излучения в мегаваттах. Уверенность относится к обнаружению аномалии. Расстояние считаем по прямой до ближайшего райцентра области. Ветер показан на время расчёта модели, которое может отличаться от времени наблюдения.",
            "Адзін ачаг можа даць некалькі адзнак. Крыніцай нагрэву можа быць прадпрыемства. Воблакі і інтэрвалы паміж пралётамі абмяжоўваюць выяўленне. FRP — магутнасць цеплавога выпраменьвання ў мегаватах. Упэўненасць адносіцца да выяўлення анамаліі. Адлегласць лічым па прамой да найбліжэйшага райцэнтра вобласці. Вецер паказаны на час разліку мадэлі, які можа адрознівацца ад часу назірання.",
          )}
        </p>
      </Section>

      <Section id="data-wind" title={t("Ветер и охраняемые территории", "Вецер і ахоўныя тэрыторыі")}>
        <p className="mt-3 max-w-[70ch] text-fg-secondary">
          {t(
            "Open-Meteo рассчитывает скорость и направление ветра на высоте 10 м. Запрашиваем модельные данные для райцентров каждые 15 минут. Между точками усредняем векторы с весами, обратно пропорциональными квадрату расстояния. Анимация передаёт направление потока, скорость в м/с указана в карточке.",
            "Open-Meteo разлічвае хуткасць і кірунак ветру на вышыні 10 м. Запытваем мадэльныя даныя для райцэнтраў кожныя 15 хвілін. Паміж пунктамі асерадняем вектары з вагамі, адваротна прапарцыянальнымі квадрату адлегласці. Анімацыя паказвае кірунак патоку, хуткасць у м/с пададзена ў картцы.",
          )}
        </p>
        <p className="mt-3 max-w-[70ch] text-fg-secondary">
          {t(
            "Слой охраняемых территорий включает выборку заказников, национальный парк и заповедник. Границы взяты из OpenStreetMap 18 декабря 2026 года, упрощены и обрезаны по границе области. Ссылка в карточке ведёт на исходный объект.",
            "Слой ахоўных тэрыторый уключае выбарку заказнікаў, нацыянальны парк і запаведнік. Межы ўзяты з OpenStreetMap 18 снежня 2026 года, спрошчаны і абрэзаны па мяжы вобласці. Спасылка ў картцы вядзе на зыходны аб’ект.",
          )}
        </p>
      </Section>

      <Section id="data-radiation" title={t("Радиационный фон", "Радыяцыйны фон")}>
        <p className="mt-3 max-w-[70ch] text-fg-secondary">
          {t(
            "На карте показана мощность дозы гамма-излучения в микрозивертах в час (мкЗв/ч). Каждая метка относится к конкретному посту Белгидромета. По этим измерениям нельзя судить о загрязнении почвы во всём районе.",
            "На карце паказана магутнасць дозы гама-выпраменьвання ў мікразівертах за гадзіну (мкЗв/г). Кожная пазнака адносіцца да канкрэтнага паста Белгідрамета. Па гэтых вымярэннях нельга меркаваць пра забруджванне глебы ва ўсім раёне.",
          )}
        </p>
        <p className="mt-3 max-w-[70ch] text-fg-secondary">
          {t(
            "Проверяем обновления каждый час. У каждого поста своё время измерения. Если новых данных нет больше суток, отмечаем последнее показание как устаревшее.",
            "Правяраем абнаўленні кожную гадзіну. У кожнага паста свой час вымярэння. Калі новых даных няма больш за суткі, пазначаем апошняе паказанне як састарэлае.",
          )}
        </p>
      </Section>

      <Section id="data-cesium" title={t("Цезий-137 в почве", "Цэзій-137 у глебе")}>
        <p className="mt-3 max-w-[70ch] text-fg-secondary">
          {t(
            "Архив за 2017–2018 годы. В таблице 2 исследования Е. К. Ниловой и соавторов приведена плотность загрязнения почвы подворий Брагинского района в кБк/м². Показываем среднее, минимум, максимум и число проб. Для карты отобраны строки с несколькими пробами и согласующимися значениями.",
            "Архіў за 2017–2018 гады. У табліцы 2 даследавання Я. К. Нілавай і суаўтараў прыведзена шчыльнасць забруджвання глебы падворкаў Брагінскага раёна ў кБк/м². Паказваем сярэдняе, мінімум, максімум і колькасць проб. Для карты адабраны радкі з некалькімі пробамі і ўзгодненымі значэннямі.",
          )}
        </p>
        <p className="mt-3 max-w-[70ch] text-fg-secondary">
          {t(
            "Координаты GeoNames указывают на населённые пункты. Точные места отбора проб не показаны. Эти данные не характеризуют современное состояние почвы, весь район или уровень гамма-фона.",
            "Каардынаты GeoNames паказваюць на населеныя пункты. Дакладныя месцы адбору проб не пазначаны. Гэтыя даныя не характарызуюць сучасны стан глебы, увесь раён або ўзровень гама-фону.",
          )}
        </p>
      </Section>

      <Section id="data-aqi" title={aqi.title}>
        <p className="mt-3 max-w-[70ch] text-fg-secondary">{aqi.lead}</p>
        <table className="mt-6 w-full max-w-xl text-sm">
          <thead>
            <tr className="text-left text-xs text-muted-foreground">
              <th scope="col" className="py-2 pr-6 font-medium">
                {t("Индекс", "Індэкс")}
              </th>
              <th scope="col" className="py-2 font-medium">
                {t("Категория", "Катэгорыя")}
              </th>
            </tr>
          </thead>
          <tbody>
            {AQI_SCALE.map((category) => (
              <tr key={category.level} className="border-t border-border">
                <td className="py-2.5 pr-6 whitespace-nowrap tabular-nums">{aqiRange(category)}</td>
                <td className="py-2.5">
                  <span className="inline-flex items-center gap-2">
                    <span
                      aria-hidden="true"
                      className="size-2.5 shrink-0 rounded-full"
                      style={{ background: category.color }}
                    />
                    <span className="inline-block first-letter:uppercase">{category.label}</span>
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-3 text-xs text-muted-foreground">
          {aqi.source.label}:{" "}
          <Tooltip content={aqi.source.title} side="top">
            <a
              href={aqi.source.url}
              target="_blank"
              rel="noreferrer"
              className="underline underline-offset-2 transition-colors hover:text-foreground"
            >
              {aqi.source.publisher}, {aqi.source.year}
            </a>
          </Tooltip>
        </p>
      </Section>

      <Section id="data-air" title={air.methodology.title}>
        <ul className="mt-4 max-w-[70ch] list-disc space-y-2 pl-5 text-fg-secondary">
          {air.methodology.items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </Section>

      <Section id="data-principles" title={dataPage.principles.title}>
        <ul className="mt-4 max-w-[70ch] list-disc space-y-2 pl-5 text-fg-secondary">
          {dataPage.principles.items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </Section>
    </Container>
  )
}
