import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * The window scene: a small window whose sky reflects how bad the week is.
 *
 *   clear   — nothing urgent
 *   cloudy  — one or two urgent
 *   storm   — three or more urgent
 *
 * Drawn as SVG rather than layered CSS gradients so the clouds are real shapes and
 * can move at different speeds (parallax). All animation is CSS and stops under
 * prefers-reduced-motion.
 *
 * The bird can be picked up: click him, then arrow keys walk him along the sill and
 * space/up makes him jump. Click again (or Escape) to put him back down.
 */

const RAIN_DROPS = Array.from({ length: 46 }, (_, index) => {
  const x = (index * 47) % 340
  const y = -24 + ((index * 29) % 60)
  const length = 12 + (index % 5) * 4
  const duration = 620 + (index % 9) * 70
  const delay = -((index * 137) % 1200)
  return { key: index, x, y, length, duration: `${duration}ms`, delay: `${delay}ms` }
})

const CLOUD_PATH_A = 'M14 56c0-8 7-13 14-13 3-7 11-10 18-8 7 2 10 8 10 13 8 0 13 4 13 10H14z'
const CLOUD_PATH_B = 'M54 92c0-10 8-16 17-16 4-8 13-12 22-9 7 2 11 9 11 16 8 0 15 4 15 11H54z'

const BIRD_WIDTH = 50
const WALK_SPEED = 130 // pixels per second
const EDGE = 6

// The bird stops just short of the plant rather than walking through it. The SVG
// boxes have a little empty padding on each side, so the boundary is pulled in a
// few pixels past the nominal edge to make the gap look right.
const PLANT_WIDTH = 42
const PLANT_RIGHT = 14
const PLANT_PADDING = 7
const PLANT_GAP = 0
// The bird's own drawing is inset a few pixels from its box, so the box width
// overstates where his body ends.
const BIRD_BODY_WIDTH = BIRD_WIDTH - 4

function ClearSky() {
  return (
    <svg viewBox="0 0 336 124" preserveAspectRatio="none" role="presentation">
      <defs>
        <linearGradient id="skyClear" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#b4dff5" />
          <stop offset="55%" stopColor="#9ccbe4" />
          <stop offset="100%" stopColor="#7ab4d6" />
        </linearGradient>
        <radialGradient id="sunClear" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0%" stopColor="#fffdf2" stopOpacity="0.95" />
          <stop offset="55%" stopColor="#fff2cc" stopOpacity="0.32" />
          <stop offset="100%" stopColor="#fff2cc" stopOpacity="0" />
        </radialGradient>
      </defs>

      <rect width="336" height="124" fill="url(#skyClear)" />
      <circle cx="268" cy="30" r="44" fill="url(#sunClear)" />
      <circle cx="268" cy="30" r="12" fill="#fffdf0" />

      <g className="sky-layer far" fill="#ffffff" opacity="0.95">
        <path d={CLOUD_PATH_A} />
        <path d="M180 40c0-6 5-10 11-10 3-5 9-7 14-5 5 1 8 6 8 10 6 0 10 3 10 8h-43z" opacity="0.8" />
      </g>
      <g className="sky-layer near" fill="#ffffff" opacity="0.98">
        <path d={CLOUD_PATH_B} />
        <path d="M228 84c0-7 6-12 13-12 3-6 10-9 16-7 5 2 8 7 8 12 6 0 10 3 10 8h-47z" opacity="0.85" />
      </g>

      <rect y="104" width="336" height="20" fill="#5f9cc0" opacity="0.4" />
    </svg>
  )
}

function CloudySky() {
  return (
    <svg viewBox="0 0 336 124" preserveAspectRatio="none" role="presentation">
      <defs>
        <linearGradient id="skyCloudy" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#c2d3df" />
          <stop offset="55%" stopColor="#9fb3c4" />
          <stop offset="100%" stopColor="#7d92a6" />
        </linearGradient>
      </defs>

      <rect width="336" height="124" fill="url(#skyCloudy)" />
      <circle cx="258" cy="28" r="30" fill="#e8eef2" opacity="0.3" />

      <g className="sky-layer far" fill="#dbe5ec" opacity="0.9">
        <path d="M-8 48c0-9 7-15 15-15 4-8 12-11 20-9 8 2 11 8 11 15 9 0 14 4 14 9H-8z" />
        <path d="M110 34c0-7 6-12 12-12 3-6 10-9 16-7 6 2 9 7 9 12 6 0 11 3 11 7h-48z" opacity="0.85" />
        <path d="M214 40c0-8 7-13 14-13 4-7 11-9 18-7 6 2 9 7 9 13 7 0 12 3 12 7h-53z" opacity="0.75" />
      </g>
      <g className="sky-layer near" fill="#eef4f8" opacity="0.95">
        <path d="M22 82c0-11 9-18 19-18 5-9 15-13 25-10 8 2 12 10 12 18 9 0 16 4 16 10H22z" />
        <path d="M164 90c0-9 8-15 16-15 4-8 12-11 20-9 7 2 10 9 10 15 8 0 13 4 13 9h-59z" />
      </g>
      <g className="sky-layer mid" fill="#c9d6e0" opacity="0.7">
        <path d="M92 66c0-7 6-12 13-12 3-6 10-8 16-6 5 2 8 6 8 12 6 0 10 3 10 6H92z" />
      </g>

      <rect y="102" width="336" height="22" fill="#5f7488" opacity="0.45" />
    </svg>
  )
}

function StormSky() {
  return (
    <svg viewBox="0 0 336 124" preserveAspectRatio="none" role="presentation">
      <defs>
        <linearGradient id="skyStorm" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#7b8794" />
          <stop offset="55%" stopColor="#5f6b78" />
          <stop offset="100%" stopColor="#4f5862" />
        </linearGradient>
        <linearGradient id="rainStorm" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#dfe7ee" stopOpacity="0" />
          <stop offset="45%" stopColor="#dfe7ee" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#dfe7ee" stopOpacity="0" />
        </linearGradient>
      </defs>

      <rect width="336" height="124" fill="url(#skyStorm)" />
      <rect y="86" width="336" height="38" fill="#8d99a6" opacity="0.25" />

      <g className="sky-layer far" fill="#4b5561" opacity="0.95">
        <path d="M-14 44c0-11 9-19 19-19 5-10 16-14 27-11 9 3 14 11 14 19 11 0 18 5 18 11H-14z" />
        <path d="M142 28c0-9 8-15 17-15 4-8 13-11 22-9 8 2 12 9 12 16 9 0 15 4 15 9h-66z" opacity="0.9" />
        <path d="M244 42c0-9 7-15 15-15 4-8 12-11 20-8 7 2 11 8 11 14 8 0 13 4 13 9h-59z" opacity="0.85" />
      </g>
      <g className="sky-layer near" fill="#3a424c" opacity="0.95">
        <path d="M6 80c0-12 10-20 21-20 5-10 17-14 27-11 9 3 14 11 14 19 10 0 18 5 18 12H6z" />
        <path d="M182 92c0-10 8-17 17-17 5-8 14-11 22-9 7 2 11 9 11 16 8 0 14 4 14 10h-64z" />
      </g>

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
    </svg>
  )
}

/** The bird on the sill: round chick, cream belly, tiny flipper wings. */
function Bird({ left, picked, jumping, walking, onPick }) {
  return (
    <svg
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
function Plant() {
  return (
    <svg className="scene-plant" viewBox="0 0 30 34" aria-hidden="true">
      {/* three bold leaves, base at the pot mouth */}
      <path d="M15 22.6C10 20.6 6 15.6 5 9.6 10 10.6 14 15.6 15 22.6z" fill="#2f7d4f" />
      <path d="M15 22.6C20 20.6 24 15.6 25 9.6 20 10.6 16 15.6 15 22.6z" fill="#2f7d4f" />
      <path d="M15 22.6C12 14.6 12 6.6 15 1.6 18 6.6 18 14.6 15 22.6z" fill="#52b070" />
      <path d="M15 22.6C14 16.6 15 10.6 18 6.6 18.5 12.6 17 18.6 15 22.6z" fill="#3f9a5f" />

      {/* taller pot: cream rim, terracotta body, woven texture */}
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

const SKIES = { clear: ClearSky, cloudy: CloudySky, storm: StormSky }

export default function WindowScene({ weather = 'clear' }) {
  const Sky = SKIES[weather] ?? ClearSky
  const showBird = weather !== 'clear'

  const sceneRef = useRef(null)
  const [picked, setPicked] = useState(false)
  const [left, setLeft] = useState(14)
  const [jumping, setJumping] = useState(false)
  const [walking, setWalking] = useState(false)
  const direction = useRef(0)

  const maxLeft = useCallback(() => {
    const width = sceneRef.current?.offsetWidth ?? 336
    const plantEdge = width - PLANT_RIGHT - PLANT_WIDTH + PLANT_PADDING - PLANT_GAP
    return Math.max(EDGE, Math.min(width - BIRD_WIDTH - EDGE, plantEdge - BIRD_BODY_WIDTH))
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
    <div className="scene" aria-hidden={!picked} ref={sceneRef}>
      <div className="scene-glass">
        <Sky />
      </div>
      <div className="scene-sill">
        <div className="scene-sill-face" />
        <div className="scene-sill-lip" />
        <div className="scene-sill-drip" />
      </div>
      <Plant />
      {showBird ? (
        <Bird
          left={left}
          picked={picked}
          jumping={jumping}
          walking={walking}
          onPick={() => setPicked((value) => !value)}
        />
      ) : null}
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
