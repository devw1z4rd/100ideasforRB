import type { OverlayData } from "@/api/mapLayers"
import { townName } from "@/content/placeNames"
import { isBelarusian } from "./locale"

export function siteLabel(site: OverlayData["sites"][number]) {
  return "be" in site ? (isBelarusian ? site.be : site.name) : townName(site.name)
}
