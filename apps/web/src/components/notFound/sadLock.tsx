import { cn } from "cn"
import './sadLock.css'

// The sleepy lock awake and upset: raised brows and a frown.
// Drawn inline so it follows the theme tokens instead of swapping images.
export default function SadLock({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 256 256"
      className={cn("sad-lock block", className)}
    >
      <g className="sad-lock__art">
        <path
          d="M73 111V78C73 43 94 25 128 25C162 25 183 45 183 78V111"
          fill="none"
          stroke="var(--foreground)"
          strokeWidth={32}
          strokeLinecap="round"
        />
        <path
          d="M29 130C30 112 42 103 64 100C101 94 161 95 196 101C217 105 228 116 230 136C233 157 231 189 226 207C222 224 210 232 189 235C153 241 97 240 63 235C42 232 30 220 28 201C25 181 26 151 29 130Z"
          fill="var(--brand)"
        />
        {/* Brows rise toward the middle, so the eyes read as worried. */}
        <path
          d="M72 146L110 134M148 134L186 146"
          fill="none"
          stroke="#0a0a0a"
          strokeWidth={11}
          strokeLinecap="round"
        />
        <ellipse className="sad-lock__eye" cx={94} cy={170} rx={10} ry={13} fill="#0a0a0a" />
        <ellipse className="sad-lock__eye" cx={164} cy={170} rx={10} ry={13} fill="#0a0a0a" />
        <path
          d="M106 216C114 203 142 203 150 216"
          fill="none"
          stroke="#0a0a0a"
          strokeWidth={10}
          strokeLinecap="round"
        />
      </g>
    </svg>
  )
}
