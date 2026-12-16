import type { Map as MapLibreMap } from "maplibre-gl"

type Box = Pick<DOMRect, "left" | "right" | "top" | "bottom">
type Size = Pick<DOMRect, "width" | "height">

// Coordinates are in CSS pixels. Try the nearest positions first, sliding the label
// sideways before moving it further away from the selected dot.
export function placeTownLabel(
  center: { x: number; y: number },
  { width, height }: Size,
  bounds: Box,
  obstacles: readonly Box[],
) {
  const { x, y } = center
  if (x < bounds.left || x > bounds.right || y < bounds.top || y > bounds.bottom) return null
  const fits = (left: number, top: number) =>
    left >= bounds.left &&
    left + width <= bounds.right &&
    top >= bounds.top &&
    top + height <= bounds.bottom &&
    !obstacles.some(
      (r) =>
        left < r.right + 3 && left + width > r.left - 3 && top < r.bottom + 3 && top + height > r.top - 3,
    )

  for (let gap = 18; gap <= 74; gap += 4) {
    for (const align of [0.5, 0.25, 0.75, 0, 1, -0.125, 1.125, -0.25, 1.25]) {
      for (const [left, top] of [
        [x - width * align, y + gap],
        [x - width * align, y - gap - height],
        [x + gap, y - height * align],
        [x - gap - width, y - height * align],
      ]) {
        if (fits(left, top)) return { left, top }
      }
    }
  }
  // The selected name is also in the summary, so never cover another marker.
  return null
}

// MapLibre positions its HTML markers independently of React. Measure after movement
// finishes so a pinch or drag doesn't trigger layout reads on every frame.
export function watchTownLabel(map: MapLibreMap, root: HTMLElement, label: HTMLElement) {
  const hide = () => {
    label.style.visibility = "hidden"
  }
  const position = () => {
    const selected = root.querySelector("[aria-pressed=true]")?.closest(".maplibregl-marker")
    if (!selected || map.isMoving()) return hide()
    const frame = root.getBoundingClientRect()
    const dot = selected.getBoundingClientRect()
    const obstacles = Array.from(root.querySelectorAll(".maplibregl-marker"), (node) =>
      node.getBoundingClientRect(),
    ).filter((r) => r.width && r.height)
    const center = { x: dot.left + dot.width / 2, y: dot.top + dot.height / 2 }
    const bounds = {
      left: frame.left + 6,
      right: frame.right - 6,
      top: frame.top + 6,
      bottom: frame.bottom - 64,
    }
    const fit = () => placeTownLabel(center, label.getBoundingClientRect(), bounds, obstacles)
    delete label.dataset.compact
    let point = fit()
    if (label.querySelector(".town-comparison") && !point) {
      label.dataset.compact = ""
      point = fit()
    }
    if (!point) return hide()
    label.style.transform = `translate(${point.left - frame.left}px, ${point.top - frame.top}px)`
    label.style.visibility = "visible"
  }
  const observer = new ResizeObserver(position)
  observer.observe(label)
  map.on("movestart", hide)
  map.on("moveend", position)
  map.on("resize", position)
  map.on("idle", position)
  position()
  return () => {
    observer.disconnect()
    map.off("movestart", hide)
    map.off("moveend", position)
    map.off("resize", position)
    map.off("idle", position)
  }
}
