import { useEffect, useRef, useState } from 'react'
import { Link } from '@tanstack/react-router'
import {
  motion,
  useMotionValue,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  useTransform,
  type MotionValue,
} from 'motion/react'
import { NAV_BOTTOM } from './promptNav'

// Keep these claims in sync with src/components/docs/securityDocs.tsx. The story
// must not describe the app as end-to-end encrypted: our server reads each request
// while it forwards it, and encrypted storage covers saved history only.
const CHAPTERS = [
  {
    kicker: 'On your device',
    title: 'It starts with you.',
    body: 'You type a message. Until you send it, it exists only in your browser.',
  },
  {
    kicker: 'In transit',
    title: 'Sealed before it leaves.',
    body: 'Every hop travels over HTTPS, the same encryption behind the padlock in your address bar. Nobody on the network in between can read it.',
  },
  {
    kicker: 'Our server',
    title: 'Passed along, never kept.',
    body: 'Our server opens the request only to check you’re signed in and forward it. It keeps no copy, and we don’t log what you write or what the model replies.',
  },
  {
    kicker: 'The model',
    title: 'Answered in a sealed room.',
    body: 'TEE models run on confidential computing hardware with isolated, encrypted memory, walled off even from the people running the machine. Incognito models are labelled, and go to their provider instead.',
  },
  {
    kicker: 'Storage',
    title: 'Saved as noise.',
    body: 'Chats stay in your browser by default. Turn on sync and each one is encrypted on your device first, so our database only ever holds ciphertext.',
  },
  {
    kicker: 'Your key',
    title: 'Only you can open it.',
    body: 'Your passkey or recovery key unlocks your history, and it’s decrypted on your device. We don’t hold that key, so we couldn’t read your chats if we tried.',
  },
]

const COUNT = CHAPTERS.length
// Scroll distance each chapter gets, in viewport heights. Each chapter's
// animation plays in the first three quarters and holds for the last, so every
// step stays on screen for a moment before the next one starts.
const CHAPTER_SCROLL = 100

// A sample chat, not real user data. The ciphertext is random base64 that the
// sample's characters are swapped for; it doesn't encrypt anything.
const SAMPLE_PROMPT = 'Help me word an email asking my manager for medical leave?'
const SAMPLE_REPLY = 'Sure. Keep it short: the dates, that it’s medical, and a handover plan.'
const CIPHER =
  'lSBkRz+T02Ok3RURD472ilZkZSrVrGvdlkrbNe3Y+cvjCqEbtJPLF9L/U6fdjy0UqdAVjMHlj4zGNd98/bW5yMS993jFi+Tx8RAEOiSgPrtLmDMcoS7O7EuWQTsDvw'

// Coprime with the sample's length, so the ciphertext doesn't visibly repeat.
const CIPHER_STEP = 25

const STATIONS = ['Your browser', 'Tacendo server', 'Inference gateway', 'Selected model']
// Where each hop between stations starts, in chapters, and how long it takes.
// The first reaches our server; the other two carry on to the model.
const HOPS = [2.075, 3, 3.27]
const HOP_LENGTH = 0.24
const STATION_GAP = 136

// Geometry is in the brand asset's 256-unit space (public/brand/sleepyLock*.svg),
// matching src/components/auth/lockScene.tsx.
const KEY_IN = -86

const clamp01 = (value: number) => Math.min(1, Math.max(0, value))
const smooth = (value: number) => value * value * (3 - 2 * value)
// Eased progress from 0 at `from` to 1 at `to`, measured in chapters.
const span = (at: number, from: number, to: number) => smooth(clamp01((at - from) / (to - from)))
// Rises over [a, b], holds at 1, then falls back over [c, d].
const hold = (at: number, a: number, b: number, c: number, d: number) =>
  Math.min(span(at, a, b), 1 - span(at, c, d))
// A single 0 → 1 → 0 arc over [from, to].
const arc = (at: number, from: number, to: number) =>
  Math.sin(Math.PI * clamp01((at - from) / (to - from)))
// Overshoots before settling, so the shackle springs open.
const springOut = (value: number) => {
  const x = clamp01(value) - 1
  return 1 + 2.7 * x ** 3 + 1.7 * x ** 2
}

// Blends the asset's sleepy eyes (0) into the unlocked lock's happy ones (1).
function eyesPath(happy: number) {
  const edge = 165 + 9 * happy
  const curve = 181 - 23 * happy
  return [77, 147].map(x => `M${x} ${edge}C${x + 7} ${curve} ${x + 26} ${curve} ${x + 34} ${edge}`).join('')
}

// A stable pseudo-random order, so characters flip one by one rather than left to right.
const rank = (index: number) => ((index * 2654435761) >>> 0) / 2 ** 32

// Sample text that swaps into ciphertext as `sealed` goes from 0 to 1, and types
// itself out as `typed` does.
function CipherText({
  text,
  sealed,
  typed,
  offset = 0,
}: {
  text: string
  sealed: MotionValue<number>
  typed?: MotionValue<number>
  offset?: number
}) {
  const fullyTyped = useMotionValue(1)
  const shownShare = typed ?? fullyTyped
  const render = () => {
    const amount = sealed.get()
    const length = Math.ceil(shownShare.get() * text.length)
    // The ciphertext shimmers while it's changing, then holds still.
    const shimmer = amount > 0 && amount < 1 ? Math.floor(amount * 24) : 0
    let shown = ''
    let mask = ''
    for (let index = 0; index < length; index++) {
      const hidden = rank(index) < amount
      shown += hidden ? CIPHER[(index * CIPHER_STEP + offset + shimmer) % CIPHER.length] : text[index]
      mask += hidden ? '1' : '0'
    }
    return `${shown}\n${mask}`
  }
  const [frame, setFrame] = useState(render)
  const update = () => setFrame(render())
  useMotionValueEvent(sealed, 'change', update)
  useMotionValueEvent(shownShare, 'change', update)
  useEffect(update, [])

  const [shown, mask] = frame.split('\n')
  const runs: { text: string; hidden: boolean }[] = []
  for (let index = 0; index < shown.length; index++) {
    const hidden = mask[index] === '1'
    const last = runs.at(-1)
    if (last && last.hidden === hidden) last.text += shown[index]
    else runs.push({ text: shown[index], hidden })
  }
  const typing = typed !== undefined && shown.length < text.length && !mask.includes('1')

  return (
    <>
      {runs.map((run, index) => (
        <span key={index} className={run.hidden ? 'text-brand' : undefined}>
          {run.text}
        </span>
      ))}
      {typing && (
        <span className="ml-px inline-block h-[1.1em] w-px translate-y-[0.2em] animate-pulse bg-foreground motion-reduce:animate-none" />
      )}
    </>
  )
}

function ProgressSegment({ at, index }: { at: MotionValue<number>; index: number }) {
  const fill = useTransform(() => clamp01(at.get() - index))
  return (
    <span className="h-0.5 flex-1 overflow-hidden rounded-full bg-foreground/10">
      <motion.span style={{ scaleX: fill }} className="block size-full origin-left bg-brand" />
    </span>
  )
}

function Station({ station, index, name }: { station: MotionValue<number>; index: number; name: string }) {
  // Lights up as the lock reaches it.
  const lit = useTransform(() => clamp01(1 - Math.abs(station.get() - index)))
  const labelOpacity = useTransform(() => 0.45 + 0.55 * lit.get())
  return (
    <div
      className="absolute top-0 flex w-32 -translate-x-1/2 flex-col items-center gap-2"
      style={{ left: `calc(50% + ${index * STATION_GAP}px)` }}
    >
      <span className="relative grid size-3 place-items-center">
        <span className="absolute inset-0 rounded-full border border-foreground/25 bg-background" />
        <motion.span style={{ opacity: lit, scale: lit }} className="absolute inset-0 rounded-full bg-brand" />
      </span>
      <motion.span style={{ opacity: labelOpacity }} className="text-center text-xs font-medium text-foreground">
        {name}
      </motion.span>
    </div>
  )
}

export default function LockStory() {
  const sectionRef = useRef<HTMLElement>(null)
  const reduceMotion = useReducedMotion()
  const { scrollYProgress } = useScroll({ target: sectionRef, offset: ['start start', 'end end'] })
  // Everything below is a function of how far through the story the page is,
  // measured in chapters. The function form keeps it on the main thread, so the
  // values hold once the section scrolls out of view.
  const at = useTransform(() => scrollYProgress.get() * COUNT)

  // The copy leads the picture slightly, so it's in place as each beat plays.
  const chapterAt = (progress: number) => Math.min(COUNT - 1, Math.floor(progress * COUNT + 0.15))
  const [active, setActive] = useState(0)
  useMotionValueEvent(scrollYProgress, 'change', progress => setActive(chapterAt(progress)))
  useEffect(() => setActive(chapterAt(scrollYProgress.get())), [scrollYProgress])

  // 1. The prompt types itself out, then seals and drops into the lock.
  const typed = useTransform(() => clamp01((at.get() - 0.03) / 0.645))
  const sending = useTransform(() => span(at.get(), 1, 1.225))
  const drop = useTransform(() => span(at.get(), 1.225, 1.525))
  const sendY = useTransform(() => drop.get() * 120)
  const sendScale = useTransform(() => 1 - 0.8 * drop.get())
  const sendOpacity = useTransform(() => 1 - span(at.get(), 1.375, 1.525))

  // The shackle closes over it, and springs open again at the end.
  const shackleOpen = useTransform(() => 1 - span(at.get(), 1.45, 1.6) + springOut((at.get() - 5.45) / 0.18))
  const shackleY = useTransform(() => -32 * shackleOpen.get())
  const shackleRotate = useTransform(() => -9 * shackleOpen.get())

  // 2. The lock hops between stations.
  const station = useTransform(() => HOPS.reduce((sum, start) => sum + span(at.get(), start, start + HOP_LENGTH), 0))
  const railX = useTransform(() => -station.get() * STATION_GAP)
  const railOpacity = useTransform(() => hold(at.get(), 1.85, 2, 3.9, 4))

  // 3. It's sealed into the TEE.
  const teeOpacity = useTransform(() => hold(at.get(), 3.45, 3.675, 3.92, 4.03))
  const teeScale = useTransform(() => 1.15 - 0.15 * span(at.get(), 3.45, 3.675))

  // 4. The saved chat appears as ciphertext, and 5. decrypts once the key turns.
  const storedOpacity = useTransform(() => span(at.get(), 4, 4.3))
  const storedY = useTransform(() => 16 * (1 - storedOpacity.get()))
  const stored = useTransform(() => 1 - span(at.get(), 5.48, 5.72))
  const databaseOpacity = useTransform(() => hold(at.get(), 4.15, 4.375, 4.88, 4.96))
  const deviceOpacity = useTransform(() => span(at.get(), 5.63, 5.75))

  const keyOpacity = useTransform(() => span(at.get(), 4.95, 5.045))
  const keyY = useTransform(() => KEY_IN * span(at.get(), 5, 5.225))
  const keyTurn = useTransform(() => 1 - 0.84 * span(at.get(), 5.27, 5.405))

  // The lock settles as the shackle shuts, hops between stations, and jumps
  // when it's unlocked.
  const lockY = useTransform(() => {
    const value = at.get()
    const hops = HOPS.reduce((sum, start) => sum + arc(value, start, start + HOP_LENGTH), 0)
    return 5 * arc(value, 1.57, 1.72) - 16 * hops - 14 * arc(value, 5.45, 5.675)
  })
  const lockScale = useTransform(() => 1 + 0.05 * arc(at.get(), 5.45, 5.675))

  // Asleep while you type, awake for the trip, eyes shut inside the TEE and while
  // guarding the ciphertext, then happy once you unlock it.
  const eyesOpen = useTransform(() =>
    Math.max(hold(at.get(), 1, 1.12, 3.6, 3.72), hold(at.get(), 5.075, 5.18, 5.45, 5.54)),
  )
  const openEyesOpacity = useTransform(() => clamp01(eyesOpen.get() * 3))
  const openEyesScale = useTransform(() => 0.08 + 0.92 * eyesOpen.get())
  const lidsOpacity = useTransform(() => 1 - openEyesOpacity.get())
  const lids = useTransform(() => eyesPath(span(at.get(), 5.45, 5.57)))
  // Looks up at the message, ahead while travelling, and down at the key.
  const gazeX = useTransform(() => 9 * Math.max(hold(at.get(), 2, 2.075, 2.3, 2.42), hold(at.get(), 2.95, 3, 3.48, 3.6)))
  const gazeY = useTransform(
    () => -6 * hold(at.get(), 1.075, 1.18, 1.45, 1.57) + 6 * hold(at.get(), 5.12, 5.195, 5.3, 5.375),
  )
  const snoreOpacity = useTransform(() => Math.max(1 - span(at.get(), 0.95, 1.045), hold(at.get(), 4.3, 4.525, 4.95, 5.03)))

  const glowOpacity = useTransform(
    () => 0.35 + 0.3 * hold(at.get(), 3.45, 3.675, 3.92, 4.03) + 0.5 * span(at.get(), 5.45, 5.6),
  )
  const glowScale = useTransform(() => 1 + 0.4 * span(at.get(), 5.45, 5.675))

  return (
    <section
      ref={sectionRef}
      // The hero's hint and the navbar's "How it works" link land at the start of the story.
      id="how-it-works"
      aria-labelledby="lock-story-heading"
      className="relative"
      style={{ height: `${COUNT * CHAPTER_SCROLL + 100}vh` }}
    >
      <h2 id="lock-story-heading" className="sr-only">
        How a message stays private
      </h2>
      <div className="sticky top-0 flex h-dvh flex-col justify-center pb-6" style={{ paddingTop: NAV_BOTTOM }}>
        <div className="grid items-center gap-6 md:grid-cols-2 md:gap-12">
          <div className="order-2 md:order-1">
            <div aria-hidden="true" className="mb-6 flex max-w-sm gap-1.5 md:mb-8">
              {CHAPTERS.map((chapter, index) => (
                <ProgressSegment key={chapter.title} at={at} index={index} />
              ))}
            </div>
            {/* Every chapter is in the DOM for screen readers; they're stacked in one
                cell so the column keeps the tallest one's height. */}
            <ol className="grid">
              {CHAPTERS.map((chapter, index) => (
                <li
                  key={chapter.title}
                  aria-current={index === active ? 'step' : undefined}
                  className={`[grid-area:1/1] transition-[opacity,translate] duration-500 ease-out motion-reduce:transition-none ${
                    index === active
                      ? 'translate-y-0 opacity-100'
                      : `pointer-events-none opacity-0 ${index < active ? '-translate-y-4' : 'translate-y-4'}`
                  }`}
                >
                  <p className="font-mono text-xs text-brand">
                    {String(index + 1).padStart(2, '0')} · {chapter.kicker}
                  </p>
                  <h3 className="mt-3 font-heading text-3xl leading-[1.1] font-semibold tracking-tight text-balance sm:text-5xl">
                    {chapter.title}
                  </h3>
                  <p className="mt-4 max-w-md text-[15px] leading-relaxed text-muted-foreground sm:text-lg">
                    {chapter.body}
                  </p>
                </li>
              ))}
            </ol>
            <Link
              to="/docs"
              hash="limits"
              className="mt-6 inline-flex min-h-11 items-center text-sm font-medium text-link underline decoration-link-underline underline-offset-4"
            >
              Tacendo isn’t end-to-end encrypted. Here’s what we don’t claim.
            </Link>
          </div>

          {/* Decorative: the chapters tell the same story in words. */}
          <div aria-hidden="true" className="order-1 mx-auto flex w-full max-w-sm flex-col items-center md:order-2">
            <div className="relative h-32 w-full sm:h-36">
              <motion.div
                style={{ y: sendY, scale: sendScale, opacity: sendOpacity }}
                className="absolute inset-x-0 bottom-0 flex origin-bottom flex-col"
              >
                <p className="ml-auto max-w-[85%] rounded-[18px_18px_6px_18px] bg-foreground/7 px-4 py-2.5 text-[13px] leading-relaxed [overflow-wrap:anywhere] sm:text-sm">
                  <CipherText text={SAMPLE_PROMPT} sealed={sending} typed={typed} />
                </p>
              </motion.div>
              <motion.div
                style={{ y: storedY, opacity: storedOpacity }}
                className="absolute inset-x-0 bottom-0 flex flex-col gap-2"
              >
                <p className="ml-auto max-w-[85%] rounded-[18px_18px_6px_18px] border border-dashed border-brand/30 px-4 py-2 text-[13px] leading-relaxed [overflow-wrap:anywhere] sm:text-sm">
                  <CipherText text={SAMPLE_PROMPT} sealed={stored} />
                </p>
                <p className="max-w-[92%] text-[13px] leading-relaxed text-foreground/80 [overflow-wrap:anywhere] sm:text-sm">
                  <CipherText text={SAMPLE_REPLY} sealed={stored} offset={41} />
                </p>
              </motion.div>
            </div>

            <div className="relative mt-2 aspect-[256/434] w-28 sm:w-36 md:w-44 lg:w-52">
              {/* Centered on the lock body, which sits 40% of the way down. */}
              <div className="pointer-events-none absolute top-[40%] left-1/2 aspect-square w-[160%] -translate-1/2">
                <motion.div
                  style={{ opacity: glowOpacity, scale: glowScale }}
                  className="size-full rounded-full bg-[radial-gradient(closest-side,color-mix(in_oklab,var(--brand)_45%,transparent),transparent)] blur-2xl"
                />
              </div>

              <motion.div
                style={{ opacity: teeOpacity, scale: teeScale }}
                className="absolute top-[3%] -right-[22%] -left-[22%] h-[64%] rounded-[2rem] border border-brand/45 bg-brand/6"
              >
                <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 rounded-full border border-brand/45 bg-background px-2.5 py-0.5 font-mono text-[10px] whitespace-nowrap text-brand">
                  TEE · isolated memory
                </span>
              </motion.div>

              <svg viewBox="0 -44 256 434" className="relative block size-full overflow-visible" focusable="false">
                <motion.g style={{ opacity: snoreOpacity }} fill="var(--muted-foreground)" className="font-heading" fontSize="26" fontWeight="600">
                  {[0, 1].map(index => (
                    <motion.text
                      key={index}
                      x={212}
                      y={92}
                      initial={{ opacity: reduceMotion && index === 0 ? 1 : 0 }}
                      animate={
                        reduceMotion
                          ? undefined
                          : {
                              opacity: [0, 1, 0],
                              x: [0, 8, 16],
                              y: [0, -22, -44],
                              transition: { duration: 3, ease: 'easeOut', repeat: Infinity, delay: index * 1.5 },
                            }
                      }
                    >
                      z
                    </motion.text>
                  ))}
                </motion.g>

                <motion.g style={{ y: keyY, opacity: keyOpacity }}>
                  <motion.g style={{ scaleX: keyTurn }} fill="var(--foreground)">
                    <g transform="translate(128 266)">
                      <rect x={-6} y={0} width={12} height={72} rx={6} />
                      <rect x={4} y={12} width={14} height={9} rx={2} />
                      <rect x={4} y={28} width={10} height={8} rx={2} />
                      <rect x={-11} y={60} width={22} height={8} rx={3} />
                      <path fillRule="evenodd" d="M0 68a24 24 0 1 1 0 48a24 24 0 1 1 0-48ZM0 84a8 8 0 1 0 0 16a8 8 0 1 0 0-16Z" />
                    </g>
                  </motion.g>
                </motion.g>

                <motion.g style={{ y: lockY, scale: lockScale, originY: 0.7 }}>
                  {/* The left leg runs on behind the body so it stays seated when the shackle lifts. */}
                  <motion.path
                    style={{ y: shackleY, rotate: shackleRotate, originX: 0, originY: 1 }}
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
                  <motion.path
                    d={lids}
                    style={{ opacity: lidsOpacity }}
                    fill="none"
                    stroke="#0a0a0a"
                    strokeWidth={13}
                    strokeLinecap="round"
                  />
                  <motion.g style={{ x: gazeX, y: gazeY, opacity: openEyesOpacity }} fill="#0a0a0a">
                    {[94, 164].map(cx => (
                      <motion.ellipse key={cx} cx={cx} cy={168} rx={10} ry={14} style={{ scaleY: openEyesScale }} />
                    ))}
                  </motion.g>
                </motion.g>
              </svg>

              {/* Below the lock body, in the space the key hangs in until the end. */}
              <motion.div
                style={{ opacity: railOpacity }}
                className="absolute top-[70%] left-1/2 h-14 w-[min(22rem,calc(100vw-2rem))] -translate-x-1/2 overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_25%,black_75%,transparent)]"
              >
                <motion.div style={{ x: railX }} className="absolute inset-0">
                  <span
                    className="absolute top-1.5 h-px bg-foreground/20"
                    style={{ left: '50%', width: (STATIONS.length - 1) * STATION_GAP }}
                  />
                  {STATIONS.map((name, index) => (
                    <Station key={name} station={station} index={index} name={name} />
                  ))}
                </motion.div>
              </motion.div>

              <motion.p
                style={{ opacity: databaseOpacity }}
                className="absolute top-[72%] left-1/2 -translate-x-1/2 rounded-full border border-border bg-background px-3 py-1 font-mono text-[11px] whitespace-nowrap text-muted-foreground"
              >
                In our database
              </motion.p>
              <motion.p
                style={{ opacity: deviceOpacity }}
                className="absolute top-[84%] left-1/2 -translate-x-1/2 rounded-full border border-brand/35 bg-background px-3 py-1 font-mono text-[11px] whitespace-nowrap text-brand"
              >
                Decrypted on your device
              </motion.p>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
