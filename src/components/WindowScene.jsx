import { useCallback, useEffect, useRef, useState } from 'react'
import { timeOfDay } from '../lib/time-of-day.mjs'

/**
 * The window scene: a small window whose sky reflects the weather (how bad the week
 * is) and the time of day.
 *
 *   time:    dawn · day · evening · night   (see src/lib/time-of-day.mjs)
 *   weather: clear (0 urgent) · cloudy (1–2) · storm (3+)
 *
 * A storm keeps its structure at every hour (three clouds per band, rain, no sun) but
 * borrows the hour's colour, so a 7am storm doesn't read as a different app. Everything
 * is drawn as SVG — no image assets — and all motion is CSS, disabled under
 * prefers-reduced-motion.
 *
 * The bird can be picked up: click him, then arrow keys walk him along the sill and
 * space/up makes him jump. Click again (or Escape) to put him down.
 */

const RAIN_DROPS = Array.from({ length: 46 }, (_, index) => {
  const x = (index * 47) % 340
  const y = -24 + ((index * 29) % 60)
  const length = 12 + (index % 5) * 4
  const duration = 620 + (index % 9) * 70
  const delay = -((index * 137) % 1200)
  return { key: index, x, y, length, duration: `${duration}ms`, delay: `${delay}ms` }
})

// Deterministic scatter, so the night sky is the same every time it appears. A seeded
// generator beats a modulus: `(index * 89) % 340` laid the stars out along diagonals.
const STARS = (() => {
  let seed = 0x9e3779b9
  const random = () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = seed
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }

  const stars = []
  while (stars.length < 22) {
    const cx = 4 + random() * 328
    const cy = 6 + random() * 78
    // Leave the moon's disc clear — a star on the moon looks like a defect.
    if (Math.hypot(cx - 262, cy - 40) < 22) continue
    stars.push({
      key: stars.length,
      cx: Number(cx.toFixed(1)),
      cy: Number(cy.toFixed(1)),
      r: stars.length % 5 === 0 ? 1.4 : 0.9,
    })
  }
  return stars
})()

const FAR_CLOUDS = [
  'M-8 48c0-9 7-15 15-15 4-8 12-11 20-9 8 2 11 8 11 15 9 0 14 4 14 9H-8z',
  'M110 34c0-7 6-12 12-12 3-6 10-9 16-7 6 2 9 7 9 12 6 0 11 3 11 7h-48z',
  'M214 40c0-8 7-13 14-13 4-7 11-9 18-7 6 2 9 7 9 13 7 0 12 3 12 7h-53z',
]

const NEAR_CLOUDS = [
  'M22 82c0-11 9-18 19-18 5-9 15-13 25-10 8 2 12 10 12 18 9 0 16 4 16 10H22z',
  'M164 90c0-9 8-15 16-15 4-8 12-11 20-9 7 2 10 9 10 15 8 0 13 4 13 9h-59z',
  'M92 66c0-7 6-12 13-12 3-6 10-8 16-6 5 2 8 6 8 12 6 0 10 3 10 6H92z',
]

const STORM_FAR = [
  'M-14 44c0-11 9-19 19-19 5-10 16-14 27-11 9 3 14 11 14 19 11 0 18 5 18 11H-14z',
  'M142 28c0-9 8-15 17-15 4-8 13-11 22-9 8 2 12 9 12 16 9 0 15 4 15 9h-66z',
  'M244 42c0-9 7-15 15-15 4-8 12-11 20-8 7 2 11 8 11 14 8 0 13 4 13 9h-59z',
]

const STORM_NEAR = [
  'M6 80c0-12 10-20 21-20 5-10 17-14 27-11 9 3 14 11 14 19 10 0 18 5 18 12H6z',
  'M182 92c0-10 8-17 17-17 5-8 14-11 22-9 7 2 11 9 11 16 8 0 14 4 14 10h-64z',
]

/**
 * One palette per time-and-weather combination. A "sun" is drawn for every state,
 * including the moon — the shape is the same circle, the colour and size differ.
 */
const PALETTES = {
  'dawn-clear': {
    stops: [
      [0, '#7e97cf'],
      [42, '#d9a7b6'],
      [72, '#f3bd97'],
      [100, '#ffd9ab'],
    ],
    orb: { cx: 150, cy: 96, r: 13, color: '#fff4dc', glow: '#ffe7c8', glowR: 46 },
    cloudTint: '#ffe8d8',
    cloudOpacity: 0.85,
    cloudCount: 1,
    horizon: '#c98b7a',
  },
  'dawn-cloudy': {
    stops: [
      [0, '#8a93ab'],
      [45, '#b09a9f'],
      [100, '#c8a89b'],
    ],
    orb: { cx: 150, cy: 96, r: 12, color: '#f7e3d4', glow: '#e6c6b8', glowR: 40 },
    cloudTint: '#e2d8d6',
    cloudOpacity: 0.92,
    cloudCount: 3,
    horizon: '#8f7a78',
  },
  'day-clear': {
    stops: [
      [0, '#b4dff5'],
      [55, '#9ccbe4'],
      [100, '#7ab4d6'],
    ],
    orb: { cx: 268, cy: 30, r: 12, color: '#fffdf0', glow: '#fff2cc', glowR: 44 },
    cloudTint: '#ffffff',
    cloudOpacity: 0.96,
    cloudCount: 1,
    horizon: '#5f9cc0',
  },
  'day-cloudy': {
    stops: [
      [0, '#c2d3df'],
      [55, '#9fb3c4'],
      [100, '#7d92a6'],
    ],
    orb: { cx: 258, cy: 28, r: 11, color: '#eef2f5', glow: '#e8eef2', glowR: 30 },
    cloudTint: '#e4ecf2',
    cloudOpacity: 0.92,
    cloudCount: 3,
    horizon: '#5f7488',
  },
  'evening-clear': {
    stops: [
      [0, '#5c6ea6'],
      [36, '#a87fa6'],
      [70, '#ef8f66'],
      [100, '#ffab63'],
    ],
    orb: { cx: 252, cy: 94, r: 15, color: '#ffeccd', glow: '#ff9f6b', glowR: 50 },
    cloudTint: '#fbd6c2',
    cloudOpacity: 0.85,
    cloudCount: 1,
    horizon: '#8d5c62',
  },
  'evening-cloudy': {
    stops: [
      [0, '#6a7396'],
      [40, '#9a7f92'],
      [100, '#c08d84'],
    ],
    orb: { cx: 252, cy: 94, r: 13, color: '#f7dfcf', glow: '#d99a84', glowR: 40 },
    cloudTint: '#e0cdc9',
    cloudOpacity: 0.9,
    cloudCount: 3,
    horizon: '#7d5a60',
  },
  'night-clear': {
    stops: [
      [0, '#141b33'],
      [55, '#1e2948'],
      [100, '#2b3757'],
    ],
    orb: { cx: 262, cy: 40, r: 13, color: '#f7f3e2', glow: '#e9ead8', glowR: 34 },
    cloudTint: '#2f3b5c',
    cloudOpacity: 0.8,
    cloudCount: 1,
    horizon: '#1b2440',
    stars: 22,
    starOpacity: 0.95,
  },
  'night-cloudy': {
    stops: [
      [0, '#1a2138'],
      [55, '#252f4c'],
      [100, '#333f5c'],
    ],
    orb: { cx: 262, cy: 38, r: 12, color: '#eff1e6', glow: '#dfe4ee', glowR: 26 },
    cloudTint: '#39445f',
    cloudOpacity: 0.9,
    cloudCount: 3,
    horizon: '#141a2c',
    stars: 5,
    starOpacity: 0.45,
  },
  // Storms keep the same structure (three clouds per band, rain, no sun) but borrow a
  // little of each hour's colour — a grey box at 7am felt like a different app. The warm
  // light is limited to the horizon so a dawn storm reads as dawn, not as a sandstorm.
  'dawn-storm': {
    stops: [
      [0, '#6b6b7e'],
      [45, '#595969'],
      [75, '#725a60'],
      [100, '#b06a45'],
    ],
    orb: null,
    cloudTint: '#4a4a59',
    nearTint: '#4b4149',
    cloudOpacity: 0.95,
    cloudCount: 3,
    clouds: 'storm',
    underlight: { cx: 168, cy: 132, r: 104, color: '#ffb36b', opacity: 0.4 },
    rain: true,
  },
  'day-storm': {
    stops: [
      [0, '#7b8794'],
      [55, '#5f6b78'],
      [100, '#4f5862'],
    ],
    orb: null,
    cloudTint: '#4b5561',
    cloudOpacity: 0.95,
    cloudCount: 3,
    clouds: 'storm',
    horizon: '#2f3740',
    rain: true,
  },
  'evening-storm': {
    stops: [
      [0, '#5d5f75'],
      [55, '#474858'],
      [100, '#393a46'],
    ],
    orb: null,
    cloudTint: '#3f3f4f',
    nearTint: '#333342',
    cloudOpacity: 0.95,
    cloudCount: 3,
    clouds: 'storm',
    horizon: '#2d2e39',
    rain: true,
  },
  'night-storm': {
    stops: [
      [0, '#3d4759'],
      [55, '#282f3d'],
      [100, '#1a1f29'],
    ],
    orb: null,
    cloudTint: '#262d3a',
    nearTint: '#1b212c',
    cloudOpacity: 0.95,
    cloudCount: 3,
    clouds: 'storm',
    horizon: '#141821',
    rain: true,
  },
}

function Sky({ time, weather }) {
  const key = `${time}-${weather}`
  const palette = PALETTES[key] ?? PALETTES['day-clear']
  const suffix = key.replace(/[^a-z-]/g, '')
  const gradientId = `sky-${suffix}`
  const glowId = `glow-${suffix}`
  const underId = `under-${suffix}`

  const far = palette.clouds === 'storm' ? STORM_FAR : FAR_CLOUDS
  const near = palette.clouds === 'storm' ? STORM_NEAR : NEAR_CLOUDS

  // Clear days show one cloud in each band; cloudy shows the full set.
  const farClouds = palette.cloudCount === 1 ? far.slice(0, 1) : far
  const nearClouds = palette.cloudCount === 1 ? near.slice(0, 1) : near

  return (
    <svg viewBox="0 0 336 117" preserveAspectRatio="none" role="presentation">
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          {palette.stops.map(([offset, color]) => (
            <stop key={offset} offset={`${offset}%`} stopColor={color} />
          ))}
        </linearGradient>
        {palette.orb ? (
          <radialGradient id={glowId} cx="0.5" cy="0.5" r="0.5">
            <stop offset="0%" stopColor={palette.orb.glow} stopOpacity="0.9" />
            <stop offset="100%" stopColor={palette.orb.glow} stopOpacity="0" />
          </radialGradient>
        ) : null}
        {palette.underlight ? (
          <radialGradient id={underId} cx="0.5" cy="0.5" r="0.5">
            <stop
              offset="0%"
              stopColor={palette.underlight.color}
              stopOpacity={palette.underlight.opacity}
            />
            <stop offset="100%" stopColor={palette.underlight.color} stopOpacity="0" />
          </radialGradient>
        ) : null}
      </defs>

      <rect width="336" height="124" fill={`url(#${gradientId})`} />

      {/* Warm light under the cloud base: dawn sun still below the horizon. */}
      {palette.underlight ? (
        <circle
          cx={palette.underlight.cx}
          cy={palette.underlight.cy}
          r={palette.underlight.r}
          fill={`url(#${underId})`}
        />
      ) : null}

      {palette.stars ? (
        <g fill="#f3f1e4" opacity={palette.starOpacity ?? 0.95}>
          {STARS.slice(0, palette.stars).map((star) => (
            <circle key={star.key} cx={star.cx} cy={star.cy} r={star.r} />
          ))}
        </g>
      ) : null}

      {palette.orb ? (
        <>
          <circle cx={palette.orb.cx} cy={palette.orb.cy} r={palette.orb.glowR} fill={`url(#${glowId})`} />
          <circle cx={palette.orb.cx} cy={palette.orb.cy} r={palette.orb.r} fill={palette.orb.color} />
          {/* A couple of soft craters make the night orb read as a moon. */}
          {time === 'night' ? (
            <>
              <circle
                cx={palette.orb.cx - 4}
                cy={palette.orb.cy - 4}
                r={palette.orb.r * 0.26}
                fill="#e6e0cb"
                opacity="0.7"
              />
              <circle
                cx={palette.orb.cx + 4}
                cy={palette.orb.cy + 5}
                r={palette.orb.r * 0.16}
                fill="#e6e0cb"
                opacity="0.55"
              />
            </>
          ) : null}
        </>
      ) : null}

      <g className="sky-layer far" fill={palette.cloudTint} opacity={palette.cloudOpacity}>
        {farClouds.map((d) => (
          <path key={d} d={d} />
        ))}
      </g>
      <g className="sky-layer near" fill={palette.nearTint ?? palette.cloudTint} opacity={palette.cloudOpacity * 0.85}>
        {nearClouds.map((d) => (
          <path key={d} d={d} />
        ))}
      </g>

      {palette.horizon ? (
        <rect y="104" width="336" height="20" fill={palette.horizon} opacity="0.45" />
      ) : null}

      {palette.rain ? (
        <g className="sky-rain">
          {RAIN_DROPS.map((drop) => (
            <line
              key={drop.key}
              className="rain-drop"
              x1={drop.x}
              y1={drop.y}
              x2={drop.x - 5}
              y2={drop.y + drop.length}
              stroke="#dfe7ee"
              strokeWidth="1.3"
              strokeLinecap="round"
              style={{ '--drop-duration': drop.duration, '--drop-delay': drop.delay }}
            />
          ))}
        </g>
      ) : null}
    </svg>
  )
}

const BIRD_WIDTH = 50
const WALK_SPEED = 130 // pixels per second
const EDGE = 6

// The bird stops just short of the plant rather than walking through it. The SVG
// boxes have a little empty padding on each side, so the boundary is pulled in a few
// pixels past the nominal edge to make the gap look right.
const PLANT_WIDTH = 42
const PLANT_RIGHT = 14
const PLANT_PADDING = 7
const PLANT_GAP = 0
const BIRD_BODY_WIDTH = BIRD_WIDTH - 4

/** The bird on the sill: round chick, cream belly, tiny flipper wings. */
function Bird({ left, picked, jumping, walking, onPick, birdRef }) {
  return (
    <svg
      ref={birdRef}
      className={[
        'scene-bird',
        picked ? 'scene-bird-picked' : '',
        jumping ? 'scene-bird-jump' : '',
        walking ? 'scene-bird-walking' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      style={{ left: `${left}px` }}
      viewBox="0 0 30 28"
      onClick={onPick}
      role="button"
      aria-label={picked ? 'Put the bird down' : 'Pick the bird up'}
    >
      <ellipse cx="15" cy="16" rx="10" ry="9.5" fill="#ef7d99" />
      <ellipse cx="15" cy="18.8" rx="7.2" ry="6.2" fill="#fbeede" />
      <path
        d="M5.6 15.2c-1.1.7-1.6 2.2-1 3.4.5 1 1.6 1.5 2.3 1.1.6-.4.7-1.4.4-2.6-.2-.9-.9-1.7-1.7-1.9z"
        fill="#e26786"
      />
      <path
        d="M24.4 15.2c1.1.7 1.6 2.2 1 3.4-.5 1-1.6 1.5-2.3 1.1-.6-.4-.7-1.4-.4-2.6.2-.9.9-1.7 1.7-1.9z"
        fill="#e26786"
      />
      <path d="M15 6.6c0-2.4 1.4-3.6 2.6-3.2-.7 1.2-.4 2.6-.9 3.7z" fill="#d4557a" />
      <circle cx="11" cy="14" r="1.9" fill="#3b2b2b" />
      <circle cx="19" cy="14" r="1.9" fill="#3b2b2b" />
      <circle cx="11.7" cy="13.3" r="0.6" fill="#fffdf6" />
      <circle cx="19.7" cy="13.3" r="0.6" fill="#fffdf6" />
      <circle cx="8.8" cy="17.2" r="1.5" fill="#d4557a" opacity="0.45" />
      <circle cx="21.2" cy="17.2" r="1.5" fill="#d4557a" opacity="0.45" />
      <path d="M13.6 16.6 L16.4 16.6 L15 18.4 z" fill="#c2567a" />
      <path d="M12 25.4l.2 1.6M18 25.4l-.2 1.6" stroke="#c2567a" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  )
}

/** The plant on the right of the sill: three big leaves, woven terracotta pot. */
function Plant({ plantRef }) {
  return (
    <svg ref={plantRef} className="scene-plant" viewBox="0 0 30 34" aria-hidden="true">
      <path d="M15 22.6C10 20.6 6 15.6 5 9.6 10 10.6 14 15.6 15 22.6z" fill="#2f7d4f" />
      <path d="M15 22.6C20 20.6 24 15.6 25 9.6 20 10.6 16 15.6 15 22.6z" fill="#2f7d4f" />
      <path d="M15 22.6C12 14.6 12 6.6 15 1.6 18 6.6 18 14.6 15 22.6z" fill="#52b070" />
      <path d="M15 22.6C14 16.6 15 10.6 18 6.6 18.5 12.6 17 18.6 15 22.6z" fill="#3f9a5f" />

      <rect x="6.6" y="21" width="16.8" height="2.9" rx="0.6" fill="#fbf1e2" />
      <path d="M7 23.9h16l-2.3 9.1H9.3z" fill="#e07347" />
      <path d="M7 23.9h16l-.5 1.9H7.5z" fill="#cb5f37" opacity="0.75" />
      <g stroke="#b1542f" strokeWidth="0.5" opacity="0.85">
        <path d="M8.2 26.4h13.4" />
        <path d="M8.7 28.6h12.2" />
        <path d="M9.2 30.8h11.4" />
        <path d="M11 24.2v8.6M15 24.2v8.6M19 24.2v8.6" />
      </g>
    </svg>
  )
}

/**
 * @param {object} props
 * @param {'clear'|'cloudy'|'storm'} [props.weather]
 * @param {'dawn'|'day'|'evening'|'night'} [props.time] pin the sky to one bucket instead
 *   of following the clock — handy for checking a state that the current hour hides.
 */
export default function WindowScene({ weather = 'clear', time: fixedTime = null, expanded = false }) {
  const sceneRef = useRef(null)
  const birdRef = useRef(null)
  const plantRef = useRef(null)
  const [time, setTime] = useState(() => fixedTime ?? timeOfDay())
  const [picked, setPicked] = useState(false)
  const [left, setLeft] = useState(14)
  const [jumping, setJumping] = useState(false)
  const [walking, setWalking] = useState(false)
  const direction = useRef(0)

  // The sky follows the clock while the widget is open, without waiting for a refresh.
  useEffect(() => {
    if (fixedTime) return undefined
    const tick = () => setTime(timeOfDay())
    const id = window.setInterval(tick, 60_000)
    return () => window.clearInterval(id)
  }, [fixedTime])

  // Measured, not assumed: the bird is wider in the expanded window, and the walk
  // must stop at the plant in both sizes.
  const maxLeft = useCallback(() => {
    const width = sceneRef.current?.offsetWidth ?? 336
    const birdWidth = birdRef.current?.offsetWidth ?? BIRD_WIDTH
    const plantWidth = plantRef.current?.offsetWidth ?? PLANT_WIDTH
    const plantEdge = width - PLANT_RIGHT - plantWidth + PLANT_PADDING - PLANT_GAP
    return Math.max(EDGE, Math.min(width - birdWidth - EDGE, plantEdge - birdWidth))
  }, [])

  const jump = useCallback(() => {
    setJumping(false)
    // Re-adding the class in the same frame would not restart the animation.
    window.requestAnimationFrame(() => {
      setJumping(true)
      window.setTimeout(() => setJumping(false), 440)
    })
  }, [])

  // Holding an arrow sets a direction; a frame loop turns that into smooth movement
  // rather than one visible step per keypress.
  useEffect(() => {
    if (!picked) return

    const onKeyDown = (event) => {
      if (event.key === 'ArrowLeft') {
        event.preventDefault()
        direction.current = -1
        setWalking(true)
      } else if (event.key === 'ArrowRight') {
        event.preventDefault()
        direction.current = 1
        setWalking(true)
      } else if (event.key === 'ArrowUp' || event.key === ' ') {
        event.preventDefault()
        jump()
      } else if (event.key === 'Escape') {
        setPicked(false)
      }
    }

    const onKeyUp = (event) => {
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        direction.current = 0
        setWalking(false)
      }
    }

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      direction.current = 0
      setWalking(false)
    }
  }, [picked, jump])

  useEffect(() => {
    if (!picked) return

    let frame = 0
    let last = performance.now()

    const tick = (now) => {
      const delta = Math.min(48, now - last)
      last = now

      if (direction.current !== 0) {
        setLeft((value) => {
          const next = value + (direction.current * WALK_SPEED * delta) / 1000
          return Math.min(maxLeft(), Math.max(EDGE, next))
        })
      }

      frame = window.requestAnimationFrame(tick)
    }

    frame = window.requestAnimationFrame(tick)
    return () => window.cancelAnimationFrame(frame)
  }, [picked, maxLeft])

  return (
    <div
      className={expanded ? 'scene scene-expanded' : 'scene'}
      aria-hidden={!picked}
      ref={sceneRef}
    >
      <div className="scene-glass">
        <Sky time={time} weather={weather} />
      </div>
      <div className="scene-sill">
        <div className="scene-sill-face" />
        <div className="scene-sill-lip" />
        <div className="scene-sill-drip" />
      </div>
      <Plant plantRef={plantRef} />
      <Bird
        left={left}
        picked={picked}
        jumping={jumping}
        walking={walking}
        onPick={() => setPicked((value) => !value)}
        birdRef={birdRef}
      />
    </div>
  )
}

/** The weather implied by the labelled items on screen. */
export function weatherFor(items = []) {
  const urgent = items.filter((item) => item.label === 'urgent').length
  if (urgent >= 3) return 'storm'
  if (urgent >= 1) return 'cloudy'
  return 'clear'
}
