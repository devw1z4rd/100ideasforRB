import { Flame, Layers, Wind, Trees, Radiation, Sprout, Map as MapIcon } from "lucide-react"
import type { MapMode } from "@/api/mapLayers"
import { t } from "@/lib/locale"

const modes = [
  ["overview", t("Обзор", "Агляд"), MapIcon],
  ["wind", t("Ветер", "Вецер"), Wind],
  ["fires", t("Пожары", "Пажары"), Flame],
  ["protected", t("ООПТ", "ААПТ"), Trees],
  ["radiation", t("Радиация", "Радыяцыя"), Radiation],
  ["cesium", t("Цезий-137", "Цэзій-137"), Sprout],
] as const

export function MapModes({ mode, onChange }: { mode: MapMode; onChange: (m: MapMode) => void }) {
  const label = t("Слой карты", "Слой карты")
  return (
    <div className="absolute top-3 left-1/2 -translate-x-1/2 rounded-xl border border-border bg-background p-1 shadow-sm lg:top-2 lg:-ml-8">
      <div role="group" aria-label={label} className="hidden min-[1320px]:flex">
        {modes.map(([id, name, Icon]) => (
          <button
            type="button"
            className="flex h-9 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium whitespace-nowrap hover:bg-muted aria-pressed:bg-primary aria-pressed:text-primary-foreground"
            key={id}
            aria-pressed={mode === id}
            onClick={() => onChange(id)}
          >
            <Icon className="size-4" aria-hidden />
            {name}
          </button>
        ))}
      </div>
      <label className="flex h-10 items-center gap-2 px-2 min-[1320px]:hidden">
        <Layers className="size-4 shrink-0" aria-hidden />
        <select
          aria-label={label}
          value={mode}
          className="cursor-pointer bg-background pr-1 text-sm font-medium"
          onChange={(e) => onChange(e.target.value as MapMode)}
        >
          {modes.map(([id, name]) => (
            <option key={id} value={id}>
              {id === "protected" ? t("Охраняемые территории", "Ахоўныя тэрыторыі") : name}
            </option>
          ))}
        </select>
      </label>
    </div>
  )
}
