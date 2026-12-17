import { CodeXml, Compass, MessageSquareCheck } from "lucide-react"
import egor from "@/assets/team/egor.webp"
import sofia from "@/assets/team/sofia.webp"
import vladislav from "@/assets/team/vladislav.webp"
import { Container } from "@/components/layout/Container"
import { t } from "@/lib/locale"
import { useDocumentTitle } from "@/lib/useDocumentTitle"

const team = [
  {
    name: "София Харькова",
    photo: sofia,
    framing: "object-[45%_center]",
    icon: Compass,
    role: t("Руководитель проекта", "Кіраўніца праекта"),
    description: t(
      "Координирует работу команды и решает, какие идеи воплотить в первую очередь.",
      "Каардынуе працу каманды і вырашае, якія ідэі ўвасобіць у першую чаргу.",
    ),
  },
  {
    name: "Владислав Новиков",
    photo: vladislav,
    framing: "object-[center_90%]",
    icon: CodeXml,
    role: t("Ведущий разработчик", "Вядучы распрацоўшчык"),
    description: t(
      "Отвечает за техническую часть проекта. Разрабатывает карту, Telegram-бота и открытый API.",
      "Адказвае за тэхнічную частку праекта. Распрацоўвае карту, Telegram-бота і адкрыты API.",
    ),
  },
  {
    name: "Егор Бойко",
    photo: egor,
    framing: "origin-[50%_18%] scale-[2.2] object-top",
    icon: MessageSquareCheck,
    role: t("Координатор модерации", "Каардынатар мадэрацыі"),
    description: t(
      "Организует проверку обращений жителей и уточняет детали перед публикацией на карте.",
      "Арганізуе праверку зваротаў жыхароў і ўдакладняе дэталі перад публікацыяй на карце.",
    ),
  },
]

export function AboutPage() {
  useDocumentTitle(t("О проекте", "Пра праект"))
  return (
    <Container className="max-w-6xl py-8 md:py-14">
      <h1 className="font-heading text-4xl font-semibold tracking-tight md:text-6xl">
        {t("Команда проекта", "Каманда праекта")}
      </h1>
      <p className="mt-4 max-w-3xl leading-relaxed text-pretty text-fg-secondary md:text-lg">
        {t(
          "Мы собрали на одной карте данные о качестве воздуха и состоянии рек Гомельщины. Жители могут отметить на ней свалку или загрязнение воды, а исследователи — скачать данные для своей работы.",
          "Мы сабралі на адной карце даныя пра якасць паветра і стан рэк Гомельшчыны. Жыхары могуць пазначыць на ёй звалку або забруджванне вады, а даследчыкі — спампаваць даныя для сваёй працы.",
        )}
      </p>
      <ul className="mt-7 grid gap-6 max-md:divide-y md:mt-10 md:grid-cols-3">
        {team.map(({ name, photo, framing, role, icon: Icon, description }) => (
          <li
            key={name}
            className="grid items-start gap-4 max-md:grid-cols-[28%_1fr] max-md:not-last:pb-6 md:block"
          >
            <div className="aspect-square overflow-hidden rounded-xl bg-muted md:mb-5 md:rounded-2xl">
              <img src={photo} alt="" className={`size-full object-cover ${framing}`} />
            </div>
            <div>
              <h2 className="font-heading text-xl font-semibold tracking-tight lg:text-2xl">{name}</h2>
              <p className="mt-1 flex items-center gap-2 text-sm font-medium">
                <Icon aria-hidden="true" className="size-4 shrink-0 text-success" />
                {role}
              </p>
              <p className="mt-2 text-sm leading-relaxed text-pretty text-fg-secondary lg:text-base">
                {description}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </Container>
  )
}
