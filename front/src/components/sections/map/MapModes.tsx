import {
  ChartNoAxesCombined,
  Flame,
  ChevronDown,
  Wind,
  Trees,
  Radiation,
  Sprout,
  Map as MapIcon,
} from "lucide-react"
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

export function MapModes({ mode, onChange }: { mode: MapMode; onChange: (m: MapMode) => void }) {
  const [, activeName, ActiveIcon] = modes.find(([id]) => id === mode) ?? modes[0]
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger
        type="button"
        className="group absolute top-3 left-1/2 flex h-11 -translate-x-1/2 cursor-pointer items-center gap-2 rounded-xl border border-border bg-background px-3.5 text-sm font-medium whitespace-nowrap shadow-md outline-offset-2 hover:bg-muted lg:top-4 lg:-ml-8"
      >
        <ActiveIcon className="size-4.5 text-aqi-good" aria-hidden />
        {t("Слои карты", "Слаі карты")}
        <span className="sr-only"> — {activeName}</span>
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
