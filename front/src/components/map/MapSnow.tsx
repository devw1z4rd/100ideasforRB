import { useInView } from "motion/react"
import { useRef } from "react"
import { useSnow } from "@/lib/snow"
import "./MapSnow.css"

// Separate fall and drift periods keep the pattern from repeating in unison.
const flakes = Array.from({ length: 44 }, (_, i) => {
  const depth = ((i * 13) % 23) / 22
  const size = 1.5 + depth * 2
  return (
    <span
      key={i}
      className="absolute rounded-full bg-(--map-outline)"
      style={{
        left: `${(i * 61.803 + 3) % 100}%`,
        width: size,
        height: size,
        opacity: 0.26 + depth * 0.4,
        animationDuration: `${36 - depth * 19}s, ${4 + (i % 7) * 0.65}s`,
        animationDelay: `-${(((i * 17) % 43) / 43) * (36 - depth * 19)}s, -${i * 1.37}s`,
      }}
    />
  )
})

export function MapSnow() {
  const { available, on } = useSnow()
  return available && on ? <Snowfall /> : null
}

function Snowfall() {
  const ref = useRef<HTMLDivElement>(null)
  const visible = useInView(ref)
  return (
    <div
      ref={ref}
      aria-hidden="true"
      className="map-snow pointer-events-none absolute inset-0 overflow-hidden"
      style={{ animationPlayState: visible ? "running" : "paused" }}
    >
      {flakes}
    </div>
  )
}
