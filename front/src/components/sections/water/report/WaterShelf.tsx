import { ArrowRight, ChevronRight } from "lucide-react"
import { useReducedMotion } from "motion/react"
import * as m from "motion/react-m"
import { useMemo, useRef, useState, type RefObject } from "react"
import { months, water as text } from "@/content/water"
import { useMediaQuery } from "@/lib/useMediaQuery"
import { latestReportAnchor } from "@/lib/focusTarget"
import { cn } from "@/lib/utils"
import { quarters, type Reading } from "@/lib/water"
import { indicatorInline, times } from "./chapters"
import { CoverFront, CoverShade, PageEdges, seasonStyle } from "./Cover"
import { buildReport, ReportDialog } from "./ReportDialog"
import { RiversArt } from "./RiversArt"

const r = text.report
const s = r.shelf

export function WaterShelf({ rows }: { rows: readonly Reading[] }) {
  const desktop = useMediaQuery("(min-width: 1024px)")
  const reduceMotion = useReducedMotion()
  const list = useMemo(() => quarters(rows), [rows])
  const latest = list[list.length - 1]
  const reports = useMemo(() => new Map(list.map((q) => [q, buildReport(rows, q)])), [rows, list])
  const [active, setActive] = useState<string | null>(null)
  const [landing, setLanding] = useState(false)
  const buttons = useRef(new Map<string, HTMLButtonElement>())
  const books = useRef(new Map<string, HTMLSpanElement>())
  const origin: RefObject<HTMLElement | null> = useMemo(
    () => ({
      get current() {
        return active ? (books.current.get(active) ?? null) : null
      },
    }),
    [active],
  )

  const last = reports.get(latest)
  if (!last) return null
  const withIssues = last.sections.filter((x) => x.worst > 1).length
  const worst = last.exceedances[0]

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_max-content] lg:items-end xl:grid-cols-[minmax(0,25rem)_minmax(0,1fr)] xl:gap-14">
      <div>
        <p className="text-[13px] font-medium text-muted-foreground">{s.eyebrow}</p>
        <h3 className="mt-2 font-heading text-[clamp(28px,3vw,40px)] leading-[1.05] font-semibold tracking-[-0.03em]">
          {s.title}
        </h3>
        <p className="mt-3 text-[15px] leading-[1.55] text-fg-secondary">{s.lead}</p>

        <p className="mt-6 text-[13px] font-medium">{s.latest(last.label)}</p>
        <dl className="mt-3 grid grid-cols-2 gap-4 sm:flex sm:gap-x-10 lg:max-xl:gap-x-4">
          <div className="flex flex-col-reverse justify-end">
            <dt className="mt-1 max-w-[18ch] text-[12px] leading-snug text-muted-foreground">
              {r.summary.sections(withIssues)}
            </dt>
            <dd className="font-heading text-[40px] leading-none font-semibold tracking-[-0.04em] tabular-nums">
              {withIssues}
            </dd>
          </div>
          {worst && (
            <div className="flex flex-col-reverse justify-end">
              <dt className="mt-1 max-w-[24ch] text-[12px] leading-snug text-muted-foreground">
                {r.summary.worst}: {worst.section || worst.river} — {indicatorInline(worst.indicator)},{" "}
                {months[worst.month - 1]}
              </dt>
              <dd
                className={cn(
                  "font-heading text-[40px] leading-none font-semibold tracking-[-0.04em] tabular-nums",
                  worst.ratio > 1.5 && "text-destructive",
                )}
              >
                ×{times(worst.ratio)}
              </dd>
            </div>
          )}
        </dl>

        <div className="mt-7 hidden lg:block">
          <button
            type="button"
            onClick={() => setActive(latest)}
            className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-full bg-primary px-5 text-sm font-medium text-primary-foreground transition-transform hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            {r.open}
            <ArrowRight aria-hidden="true" className="size-4" />
          </button>
        </div>
      </div>

      <div className="min-w-0 lg:ml-auto lg:w-fit">
        <ul
          aria-label={s.label}
          className="max-lg:divide-y max-lg:divide-border max-lg:border-y lg:flex lg:items-end lg:gap-4 lg:pt-4 lg:pb-1 xl:gap-7 xl:px-6"
        >
          {(desktop ? list : [...list].reverse()).map((q, i) => {
            const report = reports.get(q)!
            const count = report.sections.filter((x) => x.worst > 1).length
            return (
              // Stagger the li, not the book: the dialog measures the book's position for the flight.
              <m.li
                key={q}
                className="shrink-0"
                initial={reduceMotion || !desktop ? false : { opacity: 0, y: 24 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.4 }}
                transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1], delay: i * 0.09 }}
              >
                <button
                  ref={(el) => {
                    if (el) buttons.current.set(q, el)
                    else buttons.current.delete(q)
                  }}
                  type="button"
                  aria-label={r.coverAria(report.label)}
                  aria-haspopup="dialog"
                  onClick={() => setActive(q)}
                  style={seasonStyle(q)}
                  className={cn(
                    "group relative cursor-pointer text-left",
                    desktop
                      ? "[container-type:inline-size] block aspect-[3/4] w-[clamp(200px,16vw,290px)] outline-none"
                      : "flex w-full items-center gap-4 py-3 max-[360px]:gap-2",
                    // The open book has left the shelf: the flying copy looks identical in its first frame,
                    // so the shelf copy hides instantly and reappears under it on landing.
                    desktop && active === q && !landing && "opacity-0",
                  )}
                >
                  <span
                    ref={(el) => {
                      if (el) books.current.set(q, el)
                      else books.current.delete(q)
                    }}
                    id={q === latest ? latestReportAnchor : undefined}
                    className={
                      desktop
                        ? "relative block size-full rounded-r-xl [perspective:400cqw] group-focus-visible:outline-2 group-focus-visible:outline-offset-4 group-focus-visible:outline-ring"
                        : "relative flex h-21 w-16 shrink-0 flex-col justify-between rounded-l-xs rounded-r-md bg-book-cover py-2 pr-1.5 pl-3 font-heading text-[10px] leading-none font-semibold text-book-cover-ink shadow-md"
                    }
                  >
                    {desktop ? (
                      <>
                        <PageEdges thin />
                        <span className="absolute inset-0 rounded-r-xl bg-book-paper" />
                        <CoverShade className="opacity-0 transition-opacity duration-700 group-hover:opacity-100 group-focus-visible:opacity-100" />
                        <span
                          data-book-cover
                          className="absolute inset-0 origin-left transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:[transform:rotateY(-32deg)] group-focus-visible:[transform:rotateY(-32deg)] motion-reduce:transition-none"
                        >
                          <CoverFront
                            label={report.label}
                            sections={report.sections}
                            withIssues={count}
                            size="shelf"
                            badge={q === latest ? s.newBadge : undefined}
                          />
                        </span>
                      </>
                    ) : (
                      <>
                        <span className="absolute inset-y-0 left-0 w-1.5 border-r border-black/25 bg-gradient-to-r from-black/30 to-white/10" />
                        {r.coverTitle.join(" ")}
                        <RiversArt sections={report.sections} tone="cover" className="w-full" />
                      </>
                    )}
                  </span>
                  {!desktop && (
                    <>
                      <span className="flex-1">
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span className="font-heading text-lg font-semibold tracking-tight max-[360px]:text-base">
                            {report.label}
                          </span>
                          {q === latest && (
                            <span className="rounded-full bg-book-cover px-2 py-0.5 text-[11px] font-medium text-book-cover-ink">
                              {s.newBadge}
                            </span>
                          )}
                        </span>
                        <span className="mt-1 block text-[13px] leading-snug text-muted-foreground">
                          {count} {r.summary.sections(count)}
                        </span>
                      </span>
                      <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
                    </>
                  )}
                </button>
              </m.li>
            )
          })}
        </ul>
      </div>

      {active && (
        <ReportDialog
          key={active}
          rows={rows}
          quarter={active}
          origin={origin}
          onLand={() => setLanding(true)}
          onDone={() => {
            const button = buttons.current.get(active)
            setActive(null)
            setLanding(false)
            requestAnimationFrame(() => button?.focus({ preventScroll: true }))
          }}
        />
      )}
    </div>
  )
}
