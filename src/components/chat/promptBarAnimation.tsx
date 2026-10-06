import './promptBarAnimation.css'

type PromptBarAnimationProps = {
  state: 'idle' | 'typing' | 'thinking'
}

export default function PromptBarAnimation({ state }: PromptBarAnimationProps) {
  return (
    <svg
      className="prompt-bar-animation"
      data-state={state}
      viewBox="0 0 360 320"
      aria-hidden="true"
      focusable="false"
    >
      <g className="prompt-bar-animation__character">
        {/* Keep the silhouette and face of the existing sleepy lock. */}
        <g transform="translate(52 10)">
          <path
            d="M73 111V78C73 43 94 25 128 25C162 25 183 45 183 78V111"
            fill="none" stroke="var(--pba-outline)" strokeWidth={32} strokeLinecap="round"
          />
          <path
            d="M29 130C30 112 42 103 64 100C101 94 161 95 196 101C217 105 228 116 230 136C233 157 231 189 226 207C222 224 210 232 189 235C153 241 97 240 63 235C42 232 30 220 28 201C25 181 26 151 29 130Z"
            fill="var(--pba-brand)"
          />
          <path
            className="prompt-bar-animation__sleepy-eyes"
            d="M77 165C84 181 103 181 111 165M147 165C154 181 173 181 181 165"
            fill="none" stroke="#0a0a0a" strokeWidth={13} strokeLinecap="round"
          />
          <g className="prompt-bar-animation__open-eyes" fill="#0a0a0a">
            <ellipse cx={94} cy={168} rx={10} ry={14} />
            <ellipse cx={164} cy={168} rx={10} ry={14} />
          </g>
        </g>
      </g>

      <g className="prompt-bar-animation__computer" stroke="var(--pba-computer-outline)" strokeWidth={4} strokeLinejoin="round">
        {/* A thin bezel, lit display, hinge, and keyboard deck make the laptop readable at mascot size. */}
        <rect x={82} y={201} width={196} height={76} rx={7} fill="var(--pba-laptop)" />
        <rect x={92} y={211} width={176} height={55} rx={3} fill="#141c2c" stroke="none" />
        <circle cx={180} cy={206} r={2} fill="var(--pba-computer-outline)" stroke="none" />
        <path d="M102 219H258V230H102Z" fill="#27364b" stroke="none" />
        <path d="M111 241L118 247L111 253M128 253H144" fill="none" stroke="#b39dff" strokeWidth={4} strokeLinecap="round" />
        <path d="M82 277H278L300 303H60Z" fill="var(--pba-laptop)" />
        <path d="M61 303H299L293 310H67Z" fill="var(--pba-computer-edge)" />
        <path d="M89 277H271" strokeWidth={3} />
        <g fill="var(--pba-computer-outline)" stroke="none">
          {Array.from({ length: 9 }, (_, column) => (
            <g key={column}>
              <rect x={102 + column * 17} y={281} width={13} height={4} rx={1} />
              <rect x={98 + column * 18} y={287} width={14} height={4} rx={1} />
            </g>
          ))}
        </g>
        <path d="M157 294H203L207 299H153Z" fill="none" strokeWidth={2} />
      </g>

      <g className="prompt-bar-animation__typing-arms" fill="none" stroke="var(--pba-outline)" strokeWidth={10} strokeLinecap="round" strokeLinejoin="round">
        <g className="prompt-bar-animation__left-arm">
          <path d="M88 199C45 215 39 258 121 282" />
          <path d="M121 282L137 282M127 282L131 272" />
        </g>
        <g className="prompt-bar-animation__right-arm">
          <path d="M272 199C315 215 321 258 239 282" />
          <path d="M239 282L223 282M233 282L229 272" />
        </g>
      </g>

      <g className="prompt-bar-animation__thinking-arm" fill="none" stroke="var(--pba-outline)" strokeWidth={12} strokeLinecap="round" strokeLinejoin="round">
        <path d="M273 207C330 239 339 168 309 153L296 147" />
        {/* The extended index finger taps the side of the lock. */}
        <path d="M296 147L284 122M296 147L287 146" />
      </g>
    </svg>
  )
}
