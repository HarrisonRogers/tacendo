import { cn } from "cn"
import './tacendoMark.css'

type TacendoMarkProps = {
  className?: string
  animateOnHover?: boolean
  // Leave unset beside the wordmark; provide a label when the mark stands alone.
  label?: string
}

export default function TacendoMark({ className, animateOnHover = true, label }: TacendoMarkProps) {
  return (
    <span
      aria-hidden={label ? undefined : true}
      role={label ? 'img' : undefined}
      aria-label={label}
      data-animate={animateOnHover ? 'true' : undefined}
      className={cn("tacendo-mark relative inline-flex size-7 shrink-0", className)}
    >
      <span className="tacendo-mark__art relative block size-full">
        {/* Clip two copies of the existing asset so the shackle can tug separately. */}
        {(['shackle', 'body'] as const).map(part => (
          <span key={part} className={`tacendo-mark__${part} pointer-events-none absolute inset-0 size-full`}>
            <img
              src="/brand/sleepyLockLight.svg"
              alt=""
              width={28}
              height={28}
              className="block size-full dark:hidden"
            />
            <img
              src="/brand/sleepyLockDark.svg"
              alt=""
              width={28}
              height={28}
              className="hidden size-full dark:block"
            />
          </span>
        ))}
        <svg
          aria-hidden="true"
          focusable="false"
          viewBox="0 0 256 256"
          className="pointer-events-none absolute inset-0 size-full"
        >
          <g className="tacendo-mark__open-eyes">
            {/* Keep the covers fixed while only the open eyes look around. */}
            <rect x={68} y={155} width={52} height={32} fill="var(--brand)" />
            <rect x={138} y={155} width={52} height={32} fill="var(--brand)" />
            <g className="tacendo-mark__gaze" fill="#0a0a0a">
              <ellipse className="tacendo-mark__eye" cx={94} cy={168} rx={10} ry={14} />
              <ellipse className="tacendo-mark__eye" cx={164} cy={168} rx={10} ry={14} />
            </g>
          </g>
        </svg>
      </span>
    </span>
  )
}
