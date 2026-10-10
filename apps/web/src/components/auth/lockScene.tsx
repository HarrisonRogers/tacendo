import { useEffect, useImperativeHandle, type Ref } from 'react'
import { motion, MotionConfig, useAnimationControls, useReducedMotion, type Transition } from 'motion/react'

export type LockSceneHandle = {
  // Slides the key up into the lock and wakes it. Resolves once it's in.
  insert: () => Promise<void>
  // Shakes the lock, pulls the key back out, and lets it doze off again.
  withdraw: () => Promise<void>
  // Turns the key and springs the shackle open. Resolves once it has settled.
  unlock: () => Promise<void>
}

// Geometry is in the brand asset's 256-unit space (public/brand/sleepyLock*.svg).
// The key hangs below the lock and slides up behind the body, so the body hides
// the blade as it goes in through the bottom.
const KEY_IN = -86
const SLEEPY_EYES = ['M77 165C84 181 103 181 111 165', 'M147 165C154 181 173 181 181 165']
const HAPPY_EYES = ['M77 174C84 158 103 158 111 174', 'M147 174C154 158 173 158 181 174']
const EASE_OUT = [0.22, 1, 0.36, 1] as const
const breathe: Transition = { duration: 3.2, ease: 'easeInOut', repeat: Infinity, repeatType: 'mirror' }

export default function LockScene({ ref }: { ref?: Ref<LockSceneHandle> }) {
  const reduceMotion = useReducedMotion()
  const lock = useAnimationControls()
  const shackle = useAnimationControls()
  const key = useAnimationControls()
  const keyTurn = useAnimationControls()
  const sleepyEyes = useAnimationControls()
  const openEyes = useAnimationControls()
  const gaze = useAnimationControls()
  const snores = useAnimationControls()
  const glow = useAnimationControls()

  const doze = () => {
    if (reduceMotion) return
    void lock.start({ scale: 1.025, transition: breathe })
    void key.start({ y: [0, -8], transition: { ...breathe, duration: 2.4 } })
    void glow.start({ opacity: [0.35, 0.55], scale: 1, transition: breathe })
    void snores.start(i => ({
      opacity: [0, 1, 0],
      x: [0, 8, 16],
      y: [0, -22, -44],
      transition: { duration: 3, ease: 'easeOut', repeat: Infinity, delay: (i as number) * 1.5 },
    }))
  }

  useEffect(() => {
    // Only on mount; later dozes follow withdraw().
    doze()
  }, [])

  useImperativeHandle(ref, () => ({
    insert: async () => {
      void snores.start({ opacity: 0, transition: { duration: 0.2 } })
      void lock.start({ scale: 1, transition: { duration: 0.3 } })
      await key.start({ y: 10, transition: { duration: 0.18, ease: 'easeOut' } })
      await key.start({ y: KEY_IN, transition: { duration: 0.5, ease: EASE_OUT } })
      // The lock jolts awake as the key lands.
      void lock.start({ y: [0, -6, 0], transition: { duration: 0.35, ease: 'easeOut' } })
      void glow.start({ opacity: 0.7, scale: 1.1, transition: { duration: 0.6 } })
      void sleepyEyes.start({ opacity: 0, transition: { duration: 0.12 } })
      await openEyes.start({ opacity: 1, scaleY: 1, transition: { duration: 0.25, ease: 'easeOut' } })
      // Glances down at the key, then waits on the wallet looking around.
      await gaze.start({ x: 0, y: 6, transition: { duration: 0.25 } })
      if (!reduceMotion) {
        void gaze.start({
          x: [0, -9, -9, 9, 9, 0],
          y: [6, 0, 0, 0, 0, 0],
          transition: { duration: 4.5, ease: 'easeInOut', times: [0, 0.2, 0.4, 0.6, 0.8, 1], repeat: Infinity },
        })
        void glow.start({ opacity: [0.55, 0.8], transition: { ...breathe, duration: 1.4 } })
      }
    },

    withdraw: async () => {
      await gaze.start({ x: 0, y: 0, transition: { duration: 0.2 } })
      await lock.start({ rotate: [0, -7, 7, -5, 5, -2, 0], transition: { duration: 0.55, ease: 'easeInOut' } })
      await key.start({ y: 0, transition: { duration: 0.45, ease: EASE_OUT } })
      void openEyes.start({ opacity: 0, scaleY: 0.08, transition: { duration: 0.25 } })
      await sleepyEyes.start({ opacity: 1, transition: { duration: 0.25, delay: 0.1 } })
      doze()
    },

    unlock: async () => {
      void glow.start({ opacity: 0.8, transition: { duration: 0.2 } })
      await gaze.start({ x: 0, y: 0, transition: { duration: 0.2 } })
      // Edge-on reads as a quarter turn, since the key is flat.
      await keyTurn.start({ scaleX: 0.16, transition: { duration: 0.4, ease: 'easeInOut' } })
      await lock.start({ y: [0, 3, 0], transition: { duration: 0.12 } })
      void openEyes.start({ opacity: 0, transition: { duration: 0.15 } })
      void sleepyEyes.start(i => ({
        d: HAPPY_EYES[i as number],
        opacity: 1,
        transition: { duration: 0.2 },
      }))
      void glow.start({ opacity: 1, scale: 1.6, transition: { duration: 0.9, ease: EASE_OUT } })
      void lock.start({ y: [0, -14, 0], scale: [1, 1.05, 1], transition: { duration: 0.55, ease: 'easeOut' } })
      await shackle.start({ y: -32, rotate: -9, transition: { type: 'spring', stiffness: 420, damping: 11 } })
      await new Promise(resolve => setTimeout(resolve, reduceMotion ? 0 : 450))
    },
  }))

  return (
    // Reduced motion makes the moves instant but keeps the fades.
    <MotionConfig reducedMotion="user">
      <div className="relative mx-auto aspect-[256/434] w-40 sm:w-48">
        {/* Centered on the lock body, which sits 40% of the way down. */}
        <div aria-hidden="true" className="pointer-events-none absolute top-[40%] left-1/2 aspect-square w-[150%] -translate-1/2">
          <motion.div
            initial={{ opacity: 0.35 }}
            animate={glow}
            className="size-full rounded-full bg-[radial-gradient(closest-side,color-mix(in_oklab,var(--brand)_45%,transparent),transparent)] blur-2xl"
          />
        </div>
        <svg viewBox="0 -44 256 434" className="relative block size-full overflow-visible" aria-hidden="true" focusable="false">
          <g fill="var(--muted-foreground)" className="font-heading" fontSize="26" fontWeight="600">
            {[0, 1].map(i => (
              <motion.text key={i} custom={i} x={212} y={92} initial={{ opacity: 0 }} animate={snores}>
                z
              </motion.text>
            ))}
          </g>

          <motion.g animate={key} initial={{ y: 0 }}>
            <motion.g animate={keyTurn} initial={{ scaleX: 1 }} fill="var(--foreground)">
              <g transform="translate(128 266)">
                <rect x={-6} y={0} width={12} height={72} rx={6} />
                <rect x={4} y={12} width={14} height={9} rx={2} />
                <rect x={4} y={28} width={10} height={8} rx={2} />
                <rect x={-11} y={60} width={22} height={8} rx={3} />
                <path
                  fillRule="evenodd"
                  d="M0 68a24 24 0 1 1 0 48a24 24 0 1 1 0-48ZM0 84a8 8 0 1 0 0 16a8 8 0 1 0 0-16Z"
                />
              </g>
            </motion.g>
          </motion.g>

          <motion.g animate={lock} initial={{ y: 0, scale: 1, rotate: 0 }} style={{ originY: 0.7 }}>
            {/* The left leg runs on behind the body so it stays seated when the shackle lifts. */}
            <motion.path
              animate={shackle}
              initial={{ y: 0, rotate: 0 }}
              style={{ originX: 0, originY: 1 }}
              d="M73 150V78C73 43 94 25 128 25C162 25 183 45 183 78V111"
              fill="none"
              stroke="var(--foreground)"
              strokeWidth={32}
              strokeLinecap="round"
            />
            <path
              fill="var(--brand)"
              d="M29 130C30 112 42 103 64 100C101 94 161 95 196 101C217 105 228 116 230 136C233 157 231 189 226 207C222 224 210 232 189 235C153 241 97 240 63 235C42 232 30 220 28 201C25 181 26 151 29 130Z"
            />
            <g fill="none" stroke="#0a0a0a" strokeWidth={13} strokeLinecap="round">
              {SLEEPY_EYES.map((d, i) => (
                <motion.path key={i} custom={i} animate={sleepyEyes} initial={{ d, opacity: 1 }} d={d} />
              ))}
            </g>
            <motion.g animate={gaze} initial={{ x: 0, y: 0 }} fill="#0a0a0a">
              {[94, 164].map(cx => (
                <motion.ellipse
                  key={cx}
                  cx={cx}
                  cy={168}
                  rx={10}
                  ry={14}
                  animate={openEyes}
                  initial={{ opacity: 0, scaleY: 0.08 }}
                />
              ))}
            </motion.g>
          </motion.g>
        </svg>
      </div>
    </MotionConfig>
  )
}
