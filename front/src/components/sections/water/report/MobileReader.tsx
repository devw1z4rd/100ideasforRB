import { ArrowLeft, ArrowRight, List, X } from "lucide-react"
import { useLayoutEffect, type ReactNode, type RefObject } from "react"
import { Select, SelectContent, SelectItem, SelectItemText, SelectTrigger } from "@/components/ui/select"
import { water as text } from "@/content/water"
import { Endpaper } from "./Cover"

const r = text.report

export function MobileReader({
  label,
  pages,
  at,
  headingRef,
  onGo,
  onClose,
}: {
  label: string
  pages: readonly { chapter: string; title: string; text: string; right: ReactNode }[]
  at: number
  headingRef: RefObject<HTMLHeadingElement | null>
  onGo: (to: number) => void
  onClose: () => void
}) {
  const page = pages[at]
  const last = at === pages.length - 1
  useLayoutEffect(() => {
    headingRef.current?.focus({ preventScroll: true })
  }, [at, headingRef])

  return (
    <>
      <header className="relative shrink-0 bg-book-cover pt-[env(safe-area-inset-top)] text-book-cover-ink">
        <Endpaper />
        <div className="relative mx-auto flex max-w-xl items-center gap-2 py-2 pr-3 pl-5 max-[360px]:gap-1">
          <div className="flex-1 leading-tight">
            <p className="text-xs text-book-cover-muted">{text.quality.title}</p>
            <p className="mt-0.5 font-heading text-base font-semibold">{label}</p>
          </div>
          <Select
            value={page.chapter}
            onValueChange={(key) => onGo(pages.findIndex((p) => p.chapter === key))}
          >
            <SelectTrigger className="flex h-11 cursor-pointer items-center gap-2 rounded-full bg-book-cover-ink/10 px-3 text-sm font-medium focus-visible:outline-book-cover-ink max-[360px]:px-2">
              <List aria-hidden="true" className="size-4" />
              {r.chaptersLabel}
            </SelectTrigger>
            <SelectContent
              align="end"
              collisionPadding={12}
              aria-label={r.contents}
              className="w-[min(20rem,calc(100vw-24px))]"
            >
              {pages.map((p, i) => (
                <SelectItem
                  key={p.chapter}
                  value={p.chapter}
                  className="min-h-11 gap-3 px-3 pr-9 text-[15px] leading-snug"
                >
                  <span className="text-muted-foreground tabular-nums">{i + 1}</span>
                  <SelectItemText>{p.title}</SelectItemText>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <button
            type="button"
            aria-label={r.close}
            onClick={onClose}
            className="grid size-11 cursor-pointer place-items-center rounded-full focus-visible:outline-book-cover-ink"
          >
            <X aria-hidden="true" className="size-5" />
          </button>
        </div>
      </header>

      <div key={page.chapter} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <article className="mx-auto max-w-xl px-5 py-6">
          <h3
            ref={headingRef}
            tabIndex={-1}
            className="font-heading text-[30px] leading-[1.08] font-semibold tracking-tight outline-none"
          >
            {page.title}
          </h3>
          <p className="mt-3 mb-6 text-[15px] leading-relaxed text-fg-secondary">
            {page.chapter === "exceedances" ? r.mobileExceedances : page.text}
          </p>
          {page.right}
        </article>
      </div>

      <footer className="shrink-0 border-t border-book-edge pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto flex max-w-xl items-center justify-between gap-2 px-4 py-2 text-sm font-medium">
          <button
            type="button"
            disabled={at === 0}
            onClick={() => onGo(at - 1)}
            className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-full px-1 disabled:pointer-events-none disabled:opacity-40"
          >
            <ArrowLeft aria-hidden="true" className="size-4" />
            {r.prev}
          </button>
          <span className="whitespace-nowrap text-muted-foreground tabular-nums">
            <span className="max-[360px]:sr-only">{r.chapterShort} </span>
            {at + 1} / {pages.length}
          </span>
          <button
            type="button"
            onClick={() => (last ? onClose() : onGo(at + 1))}
            className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-full bg-primary px-4 text-primary-foreground"
          >
            {last ? r.closeShort : r.next}
            {last ? (
              <X aria-hidden="true" className="size-4 shrink-0" />
            ) : (
              <ArrowRight aria-hidden="true" className="size-4" />
            )}
          </button>
        </div>
      </footer>
    </>
  )
}
