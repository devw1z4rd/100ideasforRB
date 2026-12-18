import { useEffect } from "react"
import type { Map as LibreMap } from "maplibre-gl"
import type { WindSite } from "@/api/mapLayers"
import type { PolygonGeometry } from "@/lib/geo"
import { interpolateWind, windVector } from "@/lib/wind"
import { useMediaQuery } from "@/lib/useMediaQuery"

export function WindFlow({
  map,
  sites,
  geometry,
}: {
  map: LibreMap
  sites: WindSite[]
  geometry: PolygonGeometry
}) {
  const reduced = useMediaQuery("(prefers-reduced-motion: reduce)")
  useEffect(() => {
    if (reduced) return
    const canvas = document.createElement("canvas")
    canvas.setAttribute("aria-hidden", "true")
    canvas.className = "pointer-events-none absolute inset-0 size-full"
    const context = canvas.getContext("2d")
    if (!context) return
    map.getCanvas().after(canvas)
    let frame = 0
    let visible = false
    function stop() {
      cancelAnimationFrame(frame)
      canvas.width = 0
    }
    function draw() {
      stop()
      if (!visible || document.hidden || map.isMoving() || !context) return
      const ctx = context
      const width = map.getCanvas().clientWidth,
        height = map.getCanvas().clientHeight
      if (!width || !height) return
      const scale = Math.min(2, window.devicePixelRatio)
      canvas.width = width * scale
      canvas.height = height * scale
      ctx.scale(scale, scale)
      const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates
      const path = new Path2D()
      for (const poly of polygons)
        for (const ring of poly) {
          ring.forEach(([lon, lat], i) => {
            const p = map.project([lon, lat])
            if (i === 0) path.moveTo(p.x, p.y)
            else path.lineTo(p.x, p.y)
          })
          path.closePath()
        }
      ctx.clip(path, "evenodd")
      ctx.lineCap = "round"
      ctx.strokeStyle = getComputedStyle(map.getContainer()).getPropertyValue("--map-river-label")
      ctx.lineWidth = 1.6
      const points = sites.map((site) => {
        const { x, y } = map.project([site.lon, site.lat])
        return { x, y, velocity: windVector(site) }
      })
      // Sample the field once per camera change, not per particle per frame.
      const cell = 16,
        cols = Math.ceil(width / cell)
      const field = Array.from({ length: cols * Math.ceil(height / cell) }, (_, i) =>
        interpolateWind(points, ((i % cols) + 0.5) * cell, (Math.floor(i / cols) + 0.5) * cell),
      )
      const spawn = () => ({
        x: Math.random() * width,
        y: Math.random() * height,
        life: 1 + Math.random() * 2,
      })
      const particles = Array.from({ length: Math.min(2000, Math.ceil((width * height) / 530)) }, spawn)
      let last = performance.now()
      function animate(time: number) {
        frame = requestAnimationFrame(animate)
        if (time - last < 32) return
        const dt = Math.min(0.08, (time - last) / 1000)
        last = time
        ctx.globalCompositeOperation = "destination-out"
        ctx.fillStyle = "rgba(0,0,0,0.10)"
        ctx.fillRect(0, 0, width, height)
        ctx.globalCompositeOperation = "source-over"
        ctx.beginPath()
        for (const p of particles) {
          if (p.x < 0 || p.y < 0 || p.x >= width || p.y >= height || (p.life -= dt) <= 0)
            Object.assign(p, spawn())
          const v = field[Math.floor(p.y / cell) * cols + Math.floor(p.x / cell)]
          if (!v || (!v.x && !v.y)) continue
          ctx.moveTo(p.x, p.y)
          p.x += v.x * dt * 14
          p.y += v.y * dt * 14
          ctx.lineTo(p.x, p.y)
        }
        ctx.stroke()
      }
      frame = requestAnimationFrame(animate)
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      draw()
    })
    observer.observe(map.getContainer())
    map.on("movestart", stop)
    map.on("moveend", draw)
    map.on("resize", draw)
    document.addEventListener("visibilitychange", draw)
    return () => {
      observer.disconnect()
      map.off("movestart", stop)
      map.off("moveend", draw)
      map.off("resize", draw)
      document.removeEventListener("visibilitychange", draw)
      stop()
      canvas.remove()
    }
  }, [map, sites, geometry, reduced])
  return null
}
