import { useRef, type PointerEvent, type ReactNode } from "react"
import { SheetContent, SheetTitle } from "@/components/ui/sheet"
import { t } from "@/lib/locale"

const DISMISS_PX = 40

export function MapDetails({
  title,
  children,
  onOpenChange,
}: {
  title: string
  children: ReactNode
  onOpenChange: (open: boolean) => void
}) {
  const panel = useRef<HTMLDivElement>(null)
  const drag = useRef<{ id: number; y: number; offset: number } | null>(null)
  const moved = useRef(false)

  function start(event: PointerEvent<HTMLButtonElement>) {
    const node = panel.current
    if (!node || !event.isPrimary || event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    // Keep the current translation when catching a moving sheet.
    const offset = Math.max(0, node.getBoundingClientRect().bottom - window.innerHeight)
    drag.current = { id: event.pointerId, y: event.clientY, offset }
    moved.current = false
    node.dataset.grabbed = ""
    node.dataset.dragging = ""
    node.style.transform = "translateY(" + offset + "px)"
    if (node.dataset.state === "closed") onOpenChange(true)
  }

  function move(event: PointerEvent<HTMLButtonElement>) {
    const current = drag.current
    const node = panel.current
    if (!node || !current || current.id !== event.pointerId) return
    const distance = event.clientY - current.y
    if (Math.abs(distance) >= 4) moved.current = true
    const offset = Math.max(0, current.offset + Math.min(distance, DISMISS_PX))
    node.style.transform = "translateY(" + offset + "px)"
    if (distance >= DISMISS_PX) {
      drag.current = null
      delete node.dataset.dragging
      onOpenChange(false)
    }
  }

  function finish(event: PointerEvent<HTMLButtonElement>) {
    const node = panel.current
    if (!node || drag.current?.id !== event.pointerId) return
    drag.current = null
    delete node.dataset.dragging
    node.style.removeProperty("transform")
  }

  return (
    <SheetContent
      ref={panel}
      side="bottom"
      showCloseButton={false}
      aria-describedby={undefined}
      overlayClassName="map-sheet-shade bg-black/40 backdrop-filter-none!"
      className="map-sheet dark gap-0 overflow-hidden rounded-t-2xl bg-background pb-[env(safe-area-inset-bottom)]"
    >
      <SheetTitle aria-label={title} className="shrink-0 border-b border-border">
        <button
          type="button"
          className="relative w-full cursor-grab touch-none px-4 pt-5 pb-3 text-left select-none active:cursor-grabbing"
          aria-label={t("Закрыть", "Закрыць") + " · " + title}
          onPointerDown={start}
          onPointerMove={move}
          onPointerUp={finish}
          onPointerCancel={finish}
          onLostPointerCapture={finish}
          onClick={(event) => {
            const grip = event.clientY - event.currentTarget.getBoundingClientRect().top <= 20
            if (!event.detail || (!moved.current && grip)) onOpenChange(false)
          }}
        >
          <span
            aria-hidden="true"
            className="absolute top-2 left-1/2 h-1 w-10 -translate-x-1/2 rounded-full bg-muted-foreground/60"
          />
          {title}
        </button>
      </SheetTitle>
      <div className="overflow-y-auto overscroll-contain">{children}</div>
    </SheetContent>
  )
}
