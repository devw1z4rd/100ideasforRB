import { switchLanguage, t } from "@/lib/locale"
import {
  BookOpen,
  ChartNoAxesColumn,
  ChevronRight,
  CircleUserRound,
  Factory,
  MapPinned,
  Menu,
  MessageSquarePlus,
  Newspaper,
  Scale,
  UsersRound,
  Waves,
  Wind,
  X,
} from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { Link, NavLink, useNavigate } from "react-router"
import { LanguageOption } from "@/components/layout/LanguageOption"
import { Button } from "@/components/ui/button"
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet"
import { sectionHeadingId, type SectionId } from "@/content/home"
import { anchors, cta, login as guestLogin, account, pages } from "@/content/nav"
import { useAuth } from "@/api/auth"
import { cn } from "@/lib/utils"

const sections = {
  map: { icon: MapPinned, color: "text-success" },
  air: { icon: Wind, color: "text-map-river-label" },
  water: { icon: Waves, color: "text-(--river-flood)" },
  enterprises: { icon: Factory, color: "text-aqi-moderate" },
}
const pageIcons = new Map([
  ["/district", MapPinned],
  ["/results", ChartNoAxesColumn],
  ["/compare", Scale],
  ["/news", Newspaper],
  ["/kb", BookOpen],
  ["/about", UsersRound],
])

type Props = {
  className?: string
  activeSection: string | null
}

export function MobileNav({ className, activeSection }: Props) {
  const { user } = useAuth()
  const login = user ? account(user.name) : guestLogin
  const [open, setOpen] = useState(false)
  const pendingSection = useRef<SectionId | null>(null)
  const navigate = useNavigate()

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 64rem)")
    const closeOnDesktop = () => {
      if (desktop.matches) setOpen(false)
    }
    desktop.addEventListener("change", closeOnDesktop)
    return () => desktop.removeEventListener("change", closeOnDesktop)
  }, [])

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button
          variant="ghost"
          size="icon-lg"
          aria-label="Меню"
          className={cn("size-11 touch-manipulation transition-none active:bg-muted", className)}
        >
          <Menu className="size-5" />
        </Button>
      </SheetTrigger>
      <SheetContent
        side="right"
        overlayClassName="mobile-nav-shade bg-black/40 backdrop-filter-none!"
        showCloseButton={false}
        className="mobile-nav-panel dark gap-0 overflow-hidden border-border bg-background text-foreground data-[side=right]:w-[92vw] data-[side=right]:max-w-96"
        onCloseAutoFocus={(event) => {
          // Page scroll is locked while the Sheet is open — scroll to the section after it closes.
          const target = pendingSection.current
          if (!target) return
          pendingSection.current = null
          event.preventDefault()
          navigate({ pathname: "/", hash: target })
          const headingId = sectionHeadingId(target)
          let attempts = 0
          const focusHeading = () => {
            const heading = document.getElementById(headingId)
            if (heading) heading.focus({ preventScroll: true })
            else if (++attempts < 60) requestAnimationFrame(focusHeading)
          }
          requestAnimationFrame(focusHeading)
        }}
      >
        <SheetHeader className="flex-row items-center justify-between border-b border-border py-2 pr-2 pl-5">
          <SheetTitle className="text-xl font-semibold">Меню</SheetTitle>
          <SheetDescription className="sr-only">
            {t("Разделы главной и страницы сайта", "Раздзелы галоўнай старонкі і старонкі сайта")}
          </SheetDescription>
          <SheetClose asChild>
            <Button
              size="icon"
              variant="ghost"
              className="size-11 touch-manipulation rounded-full bg-muted transition-none active:bg-border"
              aria-label={t("Закрыть", "Закрыць")}
            >
              <X className="size-5" />
            </Button>
          </SheetClose>
        </SheetHeader>
        <nav
          aria-label={t("Навигация по сайту", "Навігацыя па сайце")}
          className="flex flex-1 touch-manipulation flex-col gap-5 overflow-y-auto overscroll-contain p-4 max-[360px]:px-3 [@media(max-height:650px)]:gap-2 [@media(max-height:650px)]:py-2"
        >
          <div className="grid grid-cols-2 gap-2">
            {anchors.map((a) => {
              const { icon: Icon, color } = sections[a.id]
              const current = a.id === activeSection
              return (
                <a
                  key={a.id}
                  href={`/#${a.id}`}
                  aria-current={current ? "location" : undefined}
                  className={cn(
                    "relative flex min-h-22 flex-col items-start justify-between gap-3 overflow-hidden rounded-xl p-3 font-heading text-base font-semibold active:opacity-75 max-[375px]:px-2 max-[375px]:text-sm [@media(max-height:650px)]:min-h-16 [@media(max-height:650px)]:gap-1 [@media(max-height:650px)]:py-2",
                    current ? "bg-success text-background" : "bg-muted hover:bg-border",
                  )}
                  onClick={(event) => {
                    if (
                      event.metaKey ||
                      event.ctrlKey ||
                      event.shiftKey ||
                      event.altKey ||
                      event.button !== 0
                    )
                      return
                    event.preventDefault()
                    pendingSection.current = a.id
                    setOpen(false)
                  }}
                >
                  {current && (
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 120 90"
                      className="pointer-events-none absolute top-0 right-0 h-full text-background/20"
                      fill="none"
                      stroke="currentColor"
                    >
                      {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
                        <path
                          key={i}
                          transform={"translate(" + i * 8 + " 0)"}
                          d="M22 -5 C24 23 73 7 64 41 S30 74 74 100"
                        />
                      ))}
                    </svg>
                  )}
                  <Icon aria-hidden="true" className={cn("size-6", !current && color)} strokeWidth={1.8} />
                  <span className="relative max-w-full wrap-anywhere">{a.label}</span>
                </a>
              )
            })}
          </div>
          <div>
            <p className="mb-1 px-2 text-xs font-medium text-muted-foreground">{t("Разделы", "Раздзелы")}</p>
            {pages.map((p) => {
              const Icon = pageIcons.get(p.to) ?? BookOpen
              return (
                <SheetClose key={p.to} asChild>
                  <NavLink
                    to={p.to}
                    className="flex min-h-12 items-center gap-3 rounded-lg px-2 text-[15px] font-medium hover:bg-muted active:bg-border aria-[current=page]:text-success [@media(max-height:650px)]:min-h-11"
                  >
                    <Icon aria-hidden="true" className="size-5" strokeWidth={1.7} />
                    {p.label}
                    <ChevronRight aria-hidden="true" className="ml-auto size-4 text-muted-foreground" />
                  </NavLink>
                </SheetClose>
              )
            })}
          </div>
          <div className="flex items-center justify-between gap-2 border-t border-border pt-3 text-sm font-medium [@media(max-height:650px)]:pt-1">
            <SheetClose asChild>
              <Link
                to={login.to}
                className="flex min-h-11 min-w-0 items-center gap-2 rounded-lg px-2 active:bg-muted"
              >
                <CircleUserRound aria-hidden="true" className="size-5 shrink-0" />
                <span className="truncate">{login.label}</span>
              </Link>
            </SheetClose>
            <button
              type="button"
              onClick={switchLanguage}
              className="flex min-h-11 shrink-0 items-center rounded-lg px-2 active:bg-muted"
            >
              <LanguageOption />
            </button>
          </div>
        </nav>
        <div className="border-t border-border p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <SheetClose asChild>
            <Button asChild size="lg" className="h-12 w-full gap-2 rounded-xl">
              <Link to={cta.to}>
                <MessageSquarePlus aria-hidden="true" />
                {cta.label}
              </Link>
            </Button>
          </SheetClose>
        </div>
      </SheetContent>
    </Sheet>
  )
}
