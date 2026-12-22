import {
  ArrowDown,
  ChevronUp,
  Maximize2,
  Minimize2,
  ChartNoAxesCombined,
  Flame,
  ChevronDown,
  Wind,
  Trees,
  Radiation,
  Sprout,
  Map as MapIcon,
} from "lucide-react"
import { useState, type ReactNode, type Ref } from "react"
import { cn } from "@/lib/utils"
import type { MapMode } from "@/api/mapLayers"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { t } from "@/lib/locale"

const modes = [
  ["overview", t("Обзор", "Агляд"), MapIcon],
  ["timeline", t("Динамика", "Дынаміка"), ChartNoAxesCombined],
  ["wind", t("Ветер", "Вецер"), Wind],
  ["fires", t("Пожары", "Пажары"), Flame],
  ["protected", t("Охраняемые территории", "Ахоўныя тэрыторыі"), Trees],
  ["radiation", t("Радиация", "Радыяцыя"), Radiation],
  ["cesium", t("Цезий-137", "Цэзій-137"), Sprout],
] as const

type ModeProps = { mode: MapMode; onChange: (m: MapMode) => void }

export function MapModes({ mode, onChange }: ModeProps) {
  const [, activeName, ActiveIcon] = modes.find(([id]) => id === mode) ?? modes[0]
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger
        type="button"
        className="group flex h-11 min-w-0 cursor-pointer items-center gap-2 rounded-xl border border-border bg-background px-3 text-sm font-medium whitespace-nowrap shadow-sm outline-offset-2 hover:bg-muted lg:absolute lg:top-4 lg:left-1/2 lg:-ml-8 lg:-translate-x-1/2 lg:px-3.5 lg:shadow-md"
      >
        <ActiveIcon className="size-4.5 text-aqi-good" aria-hidden />
        <span className="max-lg:sr-only">{t("Слои карты", "Слаі карты")} </span>
        <span className="truncate lg:sr-only">
          {mode === "protected" ? t("ООПТ", "ААПТ") : activeName}
        </span>
        <ChevronDown
          className="size-4 text-muted-foreground group-data-[state=open]:rotate-180 motion-safe:transition-transform"
          aria-hidden
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="center"
        sideOffset={8}
        collisionPadding={12}
        className="dark w-72 rounded-2xl border border-border p-1.5 shadow-xl motion-reduce:animate-none"
      >
        <DropdownMenuRadioGroup
          value={mode}
          onValueChange={(value) => {
            const next = modes.find(([id]) => id === value)
            if (next && next[0] !== mode) onChange(next[0])
          }}
        >
          {modes.map(([id, name, Icon]) => (
            <DropdownMenuRadioItem
              key={id}
              value={id}
              className="min-h-11 cursor-pointer gap-3 rounded-xl pl-3 data-[state=checked]:bg-muted data-[state=checked]:font-semibold"
            >
              <Icon aria-hidden className="size-4.5" />
              {name}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

type DockProps = ModeProps & {
  desktop: boolean
  collapsed: boolean
  onCollapse: (collapsed: boolean) => void
  detailsRef: Ref<HTMLDivElement>
  children: ReactNode
}

export function MapDock({ desktop, mode, onChange, collapsed, onCollapse, detailsRef, children }: DockProps) {
  const [large, setLarge] = useState(false)
  if (desktop) return children

  const Toggle = collapsed ? ChevronUp : ChevronDown
  const Resize = large ? Minimize2 : Maximize2
  return (
    <div className="relative flex shrink-0 flex-col border-border bg-card pb-[env(safe-area-inset-bottom)] shadow-xl portrait:border-t landscape:w-[min(44vw,340px)] landscape:border-l">
      <div className="flex items-center gap-1 border-b border-border px-3 py-2">
        <MapModes
          mode={mode}
          onChange={(next) => {
            setLarge(false)
            onChange(next)
          }}
        />
        <a
          href="#air"
          className="ml-auto flex h-11 shrink-0 items-center gap-1 px-2 text-xs font-medium text-muted-foreground"
        >
          {t("Далее", "Далей")} <ArrowDown className="size-4" aria-hidden />
        </a>
        {!collapsed && mode !== "overview" && (
          <button
            type="button"
            className="grid size-11 shrink-0 place-items-center rounded-xl active:bg-muted landscape:hidden"
            aria-label={
              large ? t("Уменьшить панель", "Паменшыць панэль") : t("Расширить панель", "Пашырыць панэль")
            }
            onClick={() => setLarge(!large)}
          >
            <Resize className="size-4" aria-hidden />
          </button>
        )}
        <button
          type="button"
          className="grid size-11 shrink-0 place-items-center rounded-xl bg-muted landscape:hidden"
          aria-expanded={!collapsed}
          aria-controls="map-details"
          aria-label={
            collapsed ? t("Показать данные", "Паказаць даныя") : t("Свернуть панель", "Згарнуць панэль")
          }
          onClick={() => {
            setLarge(false)
            onCollapse(!collapsed)
          }}
        >
          <Toggle className="size-5" aria-hidden />
        </button>
      </div>
      <div
        id="map-details"
        ref={detailsRef}
        key={mode}
        className={cn(
          "min-h-0 overflow-y-auto landscape:flex-1 [&_select]:text-base",
          collapsed
            ? "portrait:hidden"
            : large
              ? "portrait:h-[55svh]"
              : "portrait:h-[clamp(216px,29svh,236px)]",
        )}
      >
        {children}
      </div>
    </div>
  )
}
