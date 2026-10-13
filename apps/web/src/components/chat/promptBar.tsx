import React, {
  isValidElement,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import {
  animate,
  useMotionValue,
  useMotionValueEvent,
  useReducedMotion,
} from 'motion/react';
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react';
import {
  ArrowDown01Icon,
  Attachment01Icon,
  Calendar03Icon,
  Cancel01Icon,
  ChartLineData01Icon,
  File02Icon,
  HelpCircleIcon,
  LockIcon,
  Mail01Icon,
  Mic01Icon,
  PlusSignIcon,
  SparklesIcon,
  Tick02Icon,
} from '@hugeicons/core-free-icons';
import { Skeleton } from '@/components/ui/skeleton';
import PromptBarAnimation from './promptBarAnimation';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/animate-ui/components/animate/tooltip';
export interface PromptBarSource {
  key: string;
  name: string;
  description?: string;
  icon?: ReactNode | IconSvgElement;
  attach?: boolean;
}

export interface PromptBarCommand {
  key: string;
  name: string;
  description?: string;
}

export interface PromptBarModel {
  key: string;
  name: string;
  tag?: string;
  icon?: ReactNode | IconSvgElement;
  company?: string;
  privacy?: 'Private TEE' | 'Attested TEE' | 'Incognito';
  /** USD per million tokens. */
  inputPrice?: number | null;
  outputPrice?: number | null;
  /** Listed so it can be seen, but can't be chosen. */
  locked?: boolean;
}

export interface PromptBarAttachment {
  id: string;
  name: string;
  mediaType: string;
  /** Shown as a thumbnail for images. */
  url: string;
}

export interface PromptBarSendDetail {
  attachments: PromptBarAttachment[];
  model?: PromptBarModel;
  effort?: string;
}

export interface PromptBarProps {
  placeholder?: string;
  /** Text the composer starts with, e.g. a prompt typed on the home page. */
  defaultDraft?: string;
  sources?: PromptBarSource[];
  commands?: PromptBarCommand[];
  models?: PromptBarModel[];
  /** Shows a skeleton in place of the model picker. */
  modelsLoading?: boolean;
  defaultModel?: string;
  selectedModel?: string;
  onModelChange?: (model: string) => void;
  /** Shown beside locked models, in place of their tag. */
  lockedLabel?: string;
  efforts?: string[];
  reasoningAutomatic?: boolean;
  defaultEffort?: string;
  selectedEffort?: string;
  onEffortChange?: (effort: string) => void;
  busy?: boolean;
  /** Keeps the lock thinking until the reply starts producing text. */
  thinking?: boolean;
  sendDisabled?: boolean;
  /** Return false to keep the draft, e.g. when it can't be sent yet. */
  onSend?: (text: string, detail: PromptBarSendDetail) => void | boolean;
  onStop?: () => void;
  /**
   * Prepares files picked, pasted or dropped into the composer, given the ones
   * already attached. Without it, files can't be attached.
   */
  onAttachFiles?: (
    files: File[],
    current: PromptBarAttachment[],
  ) => Promise<PromptBarAttachment[]>;
  /** File types the file picker offers, as an input `accept` list. */
  accept?: string;
  /** Label for the attach button. */
  attachLabel?: string;
  onDictate?: () => string | void | Promise<string | void>;
  background?: string;
  color?: string;
  menuBackground?: string;
  sparkColor?: string;
  sparkBoost?: number;
  width?: number;
  radius?: number;
  maxRows?: number;
  morphDuration?: number;
  squash?: number;
  tilt?: number;
  pressScale?: number;
  className?: string;
}

type Row = {
  key: string;
  name: string;
  description?: string;
  tag?: string;
  icon?: ReactNode | IconSvgElement;
  attach?: boolean;
  company?: string;
  inputPrice?: number | null;
  outputPrice?: number | null;
  locked?: boolean;
};
type Token = { kind: 'at' | 'slash'; query: string; start: number };
type Latest = Pick<
  PromptBarProps,
  'onSend' | 'onStop' | 'onAttachFiles' | 'onDictate' | 'onEffortChange'
>;
type Spark = {
  x: number;
  y: number;
  r: number;
  vy: number;
  sway: number;
  phase: number;
  life: number;
  span: number;
};

interface SendGlyphProps {
  busy: boolean;
  morphDuration: number;
  squash: number;
  tilt: number;
}

const ARROW_UP = [
  12, 4.5, 18.5, 11, 14.25, 11, 14.25, 19.5, 9.75, 19.5, 9.75, 11, 5.5, 11,
];
const SQUARE = [12, 6, 18, 6, 18, 12, 18, 18, 6, 18, 6, 12, 6, 6];
const EASE_IN_OUT: [number, number, number, number] = [0.77, 0, 0.175, 1];
const LINE = 22;
const EDGE = 11;

const DEFAULT_SOURCES: PromptBarSource[] = [
  {
    key: 'files',
    name: 'Photos & files',
    description: 'Upload from this device',
    icon: Attachment01Icon,
    attach: true,
  },
  {
    key: 'sales',
    name: 'Sales data',
    description: 'Revenue and churn',
    icon: ChartLineData01Icon,
  },
  {
    key: 'docs',
    name: 'Documents',
    description: 'Specs, notes, briefs',
    icon: File02Icon,
  },
  {
    key: 'mail',
    name: 'Mail',
    description: 'Read and draft mail',
    icon: Mail01Icon,
  },
  {
    key: 'calendar',
    name: 'Calendar',
    description: 'Events and availability',
    icon: Calendar03Icon,
  },
];
const DEFAULT_COMMANDS: PromptBarCommand[] = [
  {
    key: 'summarize',
    name: '/summarize',
    description: 'Digest the thread so far',
  },
  { key: 'compare', name: '/compare', description: 'Two options side by side' },
  { key: 'draft', name: '/draft', description: 'Write a first version' },
  {
    key: 'explain',
    name: '/explain',
    description: 'A plain-language walkthrough',
  },
  { key: 'tasks', name: '/tasks', description: 'Turn this into a to-do list' },
];
const DEFAULT_MODELS: PromptBarModel[] = [
  { key: 'nova-3', name: 'Nova 3', tag: 'Flagship' },
  { key: 'nova-mini', name: 'Nova Mini', tag: 'Fast' },
  { key: 'nova-2', name: 'Nova 2', tag: 'Legacy' },
];
const DEFAULT_EFFORTS = ['Low', 'Medium', 'High', 'Extra', 'Max'];

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const pathAt = (a: number[], b: number[], t: number) => {
  let d = '';
  for (let i = 0; i < a.length; i += 2) {
    d += `${i ? 'L' : 'M'}${mix(a[i], b[i], t).toFixed(2)} ${mix(a[i + 1], b[i + 1], t).toFixed(2)}`;
  }
  return `${d}Z`;
};

const parseToken = (draft: string): Token | null => {
  const m = /(^|\s)([@/])([\w-]*)$/.exec(draft);
  if (!m) return null;
  return {
    kind: m[2] === '@' ? 'at' : 'slash',
    query: m[3].toLowerCase(),
    start: m.index + m[1].length,
  };
};

const renderIcon = (icon: ReactNode | IconSvgElement, size: number) =>
  isValidElement(icon) ? (
    icon
  ) : (
    <HugeiconsIcon
      icon={icon as IconSvgElement}
      size={size}
      strokeWidth={1.8}
    />
  );

function SendGlyph({ busy, morphDuration, squash, tilt }: SendGlyphProps) {
  const reduce = useReducedMotion();
  const svgRef = useRef<SVGSVGElement>(null);
  const pathRef = useRef<SVGPathElement>(null);
  const dir = useRef(busy ? 1 : -1);
  const t = useMotionValue(busy ? 1 : 0);

  useEffect(() => {
    const target = busy ? 1 : 0;
    dir.current = busy ? 1 : -1;
    if (t.get() === target) return undefined;
    const controls = animate(
      t,
      target,
      reduce
        ? { duration: 0 }
        : { duration: morphDuration / 1000, ease: EASE_IN_OUT },
    );
    return () => controls.stop();
  }, [busy, morphDuration, reduce, t]);

  useMotionValueEvent(t, 'change', (v) => {
    pathRef.current?.setAttribute('d', pathAt(ARROW_UP, SQUARE, v));
    const goo = reduce ? 0 : Math.sin(v * Math.PI);
    const sx = 1 - squash * goo;
    if (svgRef.current) {
      svgRef.current.style.transform = goo
        ? `rotate(${dir.current * tilt * goo}deg) scale(${sx}, ${1 / sx})`
        : '';
    }
  });

  return (
    <svg
      ref={svgRef}
      className="block h-4 w-4 origin-center"
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="currentColor"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinejoin="round"
    >
      <path ref={pathRef} d={pathAt(ARROW_UP, SQUARE, t.get())} />
    </svg>
  );
}

const STYLE = `
@keyframes prompt-bar-pop { from { opacity: 0; transform: translateY(4px) scale(0.98); } }
@keyframes prompt-bar-eq { 0%, 100% { transform: scaleY(0.35); } 50% { transform: scaleY(1); } }
`;

const priceFormatter = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 4,
});
const isTeeModel = (model: PromptBarModel) =>
  model.privacy === 'Private TEE' || model.privacy === 'Attested TEE';

const formatPrice = (price?: number | null) =>
  price == null ? '—' : priceFormatter.format(price);

const PromptBar: React.FC<PromptBarProps> = ({
  placeholder = 'Ask anything',
  defaultDraft = '',
  sources = DEFAULT_SOURCES,
  commands = DEFAULT_COMMANDS,
  models = DEFAULT_MODELS,
  modelsLoading = false,
  defaultModel = '',
  selectedModel,
  onModelChange,
  lockedLabel = 'Locked',
  efforts = DEFAULT_EFFORTS,
  reasoningAutomatic = false,
  defaultEffort = '',
  selectedEffort,
  onEffortChange,
  busy = false,
  thinking = busy,
  sendDisabled = false,
  onSend,
  onStop,
  onAttachFiles,
  accept,
  attachLabel = 'Attach images or files',
  onDictate,
  background = '#27272a',
  color = '#f5f5f5',
  menuBackground = '#323236',
  sparkColor = '#b39dff',
  sparkBoost = 1,
  width = 400,
  radius = 16,
  maxRows = 5,
  morphDuration = 240,
  squash = 0.12,
  tilt = 8,
  pressScale = 0.96,
  className = '',
}) => {
  const reduce = useReducedMotion();
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const glowRef = useRef<HTMLSpanElement>(null);
  const sparkRef = useRef<HTMLCanvasElement>(null);
  const typing = useRef({ energy: 0, strokes: 0 });
  const boost = useRef(sparkBoost);
  boost.current = sparkBoost;
  const rowRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const lastOpen = useRef<string | null>(null);
  const dictation = useRef(0);
  const latest = useRef<Latest>({});
  latest.current = { onSend, onStop, onAttachFiles, onDictate, onEffortChange };

  const [draft, setDraft] = useState(defaultDraft);
  const [attachments, setAttachments] = useState<PromptBarAttachment[]>([]);
  // Files still being prepared; sending waits for them.
  const [attaching, setAttaching] = useState(0);
  const [modelKey, setModelKey] = useState(defaultModel);
  const [plusOpen, setPlusOpen] = useState(false);
  const [modelOpen, setModelOpen] = useState(false);
  const [storedModelView, setModelView] = useState<
    'cheapest' | 'company' | 'private'
  >('cheapest');
  const [effortOpen, setEffortOpen] = useState(false);
  const [storedEffortIndex, setEffortIndex] = useState(() => {
    const i = efforts.indexOf(defaultEffort);
    return i >= 0 ? i : Math.max(0, Math.floor((efforts.length - 1) / 2));
  });
  const [dismissed, setDismissed] = useState(false);
  const [active, setActive] = useState(0);
  const [listening, setListening] = useState(false);
  const [pressed, setPressed] = useState(false);

  const model =
    models.find((m) => m.key === (selectedModel ?? modelKey)) ?? models[0];
  // The Privacy view only filters something when a non-TEE model is listed.
  const hasNonTeeModels = models.some((model) => !isTeeModel(model));
  const modelViews: (typeof storedModelView)[] = hasNonTeeModels
    ? ['cheapest', 'company', 'private']
    : ['cheapest', 'company'];
  const modelView =
    storedModelView === 'private' && !hasNonTeeModels
      ? 'cheapest'
      : storedModelView;
  const orderedModels = useMemo(
    () =>
      models
        .filter((model) => modelView !== 'private' || isTeeModel(model))
        .sort((a, b) => {
          if (modelView === 'company') {
            return (
              (a.company ?? 'Other').localeCompare(b.company ?? 'Other') ||
              a.name.localeCompare(b.name)
            );
          }
          // Models that can be chosen come first.
          return (
            Number(Boolean(a.locked)) - Number(Boolean(b.locked)) ||
            (a.inputPrice ?? Infinity) - (b.inputPrice ?? Infinity) ||
            (a.outputPrice ?? Infinity) - (b.outputPrice ?? Infinity) ||
            a.name.localeCompare(b.name)
          );
        }),
    [models, modelView],
  );
  const effortIndex =
    selectedEffort === undefined
      ? Math.min(storedEffortIndex, Math.max(0, efforts.length - 1))
      : Math.max(0, efforts.indexOf(selectedEffort));
  const parsedToken = dismissed ? null : parseToken(draft);
  const token =
    parsedToken?.kind === 'at' && sources.length === 0
      ? null
      : parsedToken?.kind === 'slash' && commands.length === 0
        ? null
        : parsedToken;
  const open = plusOpen
    ? 'at'
    : (token?.kind ??
      (modelOpen && models.length && !modelsLoading
        ? 'model'
        : effortOpen && efforts.length
          ? 'effort'
          : null));
  const query = plusOpen ? '' : (token?.query ?? '');
  const list = useMemo<Row[]>(() => {
    if (open === 'at')
      return sources.filter((s) => s.name.toLowerCase().includes(query));
    if (open === 'slash')
      return commands.filter((c) =>
        c.name.replace(/^\//, '').toLowerCase().startsWith(query),
      );
    if (open === 'model') return orderedModels;
    return [];
  }, [open, query, sources, commands, orderedModels]);
  const cursor = Math.min(active, Math.max(0, list.length - 1));
  const canSend =
    !sendDisabled &&
    attaching === 0 &&
    (draft.trim().length > 0 || attachments.length > 0);
  const armed = busy || canSend;
  const level = efforts[effortIndex] ?? '';
  const maxed = efforts.length > 1 && effortIndex === efforts.length - 1;

  const focusInput = () => inputRef.current?.focus({ preventScroll: true });
  const closeMenus = useCallback(() => {
    setPlusOpen(false);
    setModelOpen(false);
    setEffortOpen(false);
  }, []);

  useLayoutEffect(() => {
    const glow = glowRef.current;
    if (!glow || !open) return;
    const row = rowRefs.current[cursor];
    if (!row) {
      glow.style.opacity = '0';
      return;
    }
    if (open === 'model') row.scrollIntoView({ block: 'nearest' });
    const fresh = lastOpen.current !== open;
    lastOpen.current = open;
    if (fresh) glow.style.transition = 'none';
    glow.style.top = `${row.offsetTop}px`;
    glow.style.height = `${row.offsetHeight}px`;
    glow.style.opacity = '1';
    if (fresh) {
      void glow.offsetHeight;
      glow.style.transition = '';
    }
  }, [open, cursor, list]);
  useEffect(() => {
    if (!open) lastOpen.current = null;
  }, [open]);

  useEffect(() => {
    if (!plusOpen && !modelOpen && !effortOpen) return undefined;
    const onDown = (e: globalThis.PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) closeMenus();
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [plusOpen, modelOpen, effortOpen, closeMenus]);

  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = '0px';
    const max = LINE * maxRows;
    el.style.height = `${Math.min(el.scrollHeight, max)}px`;
    el.style.overflowY = el.scrollHeight > max ? 'auto' : 'hidden';
  }, [draft, maxRows]);

  useEffect(
    () => () => {
      dictation.current += 1;
    },
    [],
  );

  useEffect(() => {
    const canvas = sparkRef.current;
    if (!maxed || reduce || !canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;
    typing.current.strokes = 0;
    let raf = 0;
    let last = performance.now();
    let w = 0;
    let h = 0;
    let due = 0;
    let speed = 1;
    let pulse = 0;
    const parts: Spark[] = [];
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      w = rect.width;
      h = rect.height;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const spawn = (burst: boolean) => {
      parts.push({
        x: Math.random() * w,
        y: burst ? h * (0.2 + Math.random() * 0.8) : h + 3,
        r: 0.9 + Math.random() * 1.1,
        vy: -(7 + Math.random() * 9),
        sway: (Math.random() - 0.5) * 10,
        phase: Math.random() * Math.PI * 2,
        life: burst ? Math.random() * 1.2 : 0,
        span: 2.4 + Math.random() * 2.4,
      });
    };
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const typed = typing.current;
      const gain = boost.current;
      typed.energy *= Math.exp(-dt / 0.8);
      pulse *= Math.exp(-dt / 0.16);
      if (typed.strokes > 0) {
        typed.strokes = 0;
        if (gain > 0) pulse = 1;
      }
      const energy = typed.energy * gain;
      speed += (1 + energy * 6 - speed) * (1 - Math.exp(-dt / 0.15));
      due += dt;
      while (due > 0.14) {
        due -= 0.14;
        if (parts.length < 30) spawn(false);
      }
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = sparkColor;
      ctx.shadowColor = sparkColor;
      ctx.shadowBlur = 6 + energy * 10 + pulse * 6;
      for (let i = parts.length - 1; i >= 0; i -= 1) {
        const p = parts[i];
        p.life += dt;
        if (p.life > p.span) {
          parts.splice(i, 1);
          continue;
        }
        const k = p.life / p.span;
        const twinkle =
          0.7 + 0.3 * Math.sin((now / 160) * (1 + energy) + p.phase);
        p.y += p.vy * dt * speed;
        if (p.y < -4) {
          p.y = h + 3;
          p.x = Math.random() * w;
        }
        const edge = Math.min(
          1,
          Math.max(0, p.y / 14),
          Math.max(0, (h - p.y) / 14),
        );
        ctx.globalAlpha =
          Math.min(1, Math.sin(k * Math.PI) * (0.9 + energy * 0.25) * twinkle) *
          edge;
        ctx.beginPath();
        ctx.arc(
          p.x + Math.sin((now / 900) * (1 + energy * 0.8) + p.phase) * p.sway,
          p.y,
          p.r * twinkle * (1 + energy * 0.35),
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
      raf = requestAnimationFrame(tick);
    };
    resize();
    for (let i = 0; i < 26; i += 1) spawn(true);
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      ctx.clearRect(0, 0, w, h);
    };
  }, [maxed, reduce, sparkColor]);

  const setEffort = (i: number) => {
    if (!efforts.length) return;
    const next = Math.max(0, Math.min(efforts.length - 1, i));
    if (next === effortIndex) return;
    setEffortIndex(next);
    latest.current.onEffortChange?.(efforts[next]);
  };
  const effortFromPointer = (e: PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const k =
      (e.clientX - rect.left - EDGE) / Math.max(1, rect.width - 2 * EDGE);
    setEffort(Math.round(k * (efforts.length - 1)));
  };
  const onEffortKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const step =
      e.key === 'ArrowRight' || e.key === 'ArrowUp'
        ? 1
        : e.key === 'ArrowLeft' || e.key === 'ArrowDown'
          ? -1
          : 0;
    if (step) {
      e.preventDefault();
      setEffort(effortIndex + step);
    } else if (e.key === 'Home') {
      e.preventDefault();
      setEffort(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      setEffort(efforts.length - 1);
    } else if (e.key === 'Escape') {
      setEffortOpen(false);
      focusInput();
    }
  };
  const stepAt = (i: number) =>
    `calc(${EDGE}px + (100% - ${EDGE * 2}px) * ${i / Math.max(1, efforts.length - 1)})`;
  const fillAt = (i: number) =>
    i === efforts.length - 1 ? '100%' : `calc(${stepAt(i)} + 7px)`;

  const pick = (row: Row) => {
    if (open === 'model') {
      if (row.locked) return;
      setModelKey(row.key);
      onModelChange?.(row.key);
      setModelOpen(false);
      focusInput();
      return;
    }
    const head = token ? draft.slice(0, token.start) : draft;
    if (row.attach) {
      setDraft(head);
      fileRef.current?.click();
    } else if (open === 'at') {
      setDraft(`${head}@${row.name} `);
    } else {
      setDraft(`${head}${row.name} `);
    }
    setPlusOpen(false);
    setDismissed(false);
    focusInput();
  };

  const addFiles = (files: File[]) => {
    const prepare = latest.current.onAttachFiles;
    if (!files.length || !prepare) return;
    setAttaching((n) => n + 1);
    prepare(files, attachments)
      .then(
        (added) => {
          if (added.length) setAttachments((a) => [...a, ...added]);
        },
        () => {},
      )
      .finally(() => setAttaching((n) => n - 1));
  };

  const send = () => {
    if (!canSend || busy) return;
    if (
      latest.current.onSend?.(draft.trim(), {
        attachments,
        model,
        effort: level || undefined,
      }) === false
    )
      return;
    setDraft('');
    setAttachments([]);
    setDismissed(false);
    closeMenus();
    focusInput();
  };

  const toggleListen = () => {
    if (listening) {
      dictation.current += 1;
      setListening(false);
      return;
    }
    const seq = ++dictation.current;
    setListening(true);
    Promise.resolve(latest.current.onDictate?.()).then(
      (text) => {
        if (seq !== dictation.current) return;
        setListening(false);
        if (text) setDraft((d) => (d.trim() ? `${d.trimEnd()} ${text}` : text));
        focusInput();
      },
      () => {
        if (seq === dictation.current) setListening(false);
      },
    );
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (open === 'model' && !list.length && e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      return;
    }
    if (open && list.length) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        setActive(
          (cursor + (e.key === 'ArrowDown' ? 1 : list.length - 1)) %
            list.length,
        );
        return;
      }
      if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Tab') {
        e.preventDefault();
        pick(list[cursor]);
        return;
      }
    }
    if (e.key === 'Escape') {
      if (open) {
        e.preventDefault();
        setDismissed(true);
        closeMenus();
      }
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send();
    }
  };

  const down = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 || !armed) return;
    setPressed(true);
  };
  const up = () => setPressed(false);

  return (
    <div
      ref={rootRef}
      className={`prompt-bar-composer group relative mt-7 text-[14px] leading-[22px] [width:min(var(--pb-w),100%)] [color:var(--pb-ink)]${className ? ` ${className}` : ''}`}
      data-busy={busy ? '' : undefined}
      data-max={maxed ? '' : undefined}
      onDragOver={(e) => {
        if (onAttachFiles && e.dataTransfer.types.includes('Files'))
          e.preventDefault();
      }}
      onDrop={(e) => {
        if (!onAttachFiles || !e.dataTransfer.files.length) return;
        e.preventDefault();
        addFiles(Array.from(e.dataTransfer.files));
        focusInput();
      }}
      style={
        {
          '--pb-bg': background,
          '--pb-ink': color,
          '--pb-menu': menuBackground,
          '--pb-w': `${width}px`,
          '--pb-radius': `${radius}px`,
          '--pb-spark': sparkColor,
          '--pb-press': pressScale,
        } as CSSProperties
      }
    >
      <style>{STYLE}</style>
      <PromptBarAnimation
        state={
          busy
            ? thinking
              ? 'thinking'
              : 'typing'
            : draft.trim()
              ? 'typing'
              : 'idle'
        }
      />
      {open ? (
        <div
          className="absolute inset-x-0 bottom-[calc(100%+8px)] z-[2] origin-bottom rounded-xl p-1 shadow-[0_10px_30px_-10px_rgba(0,0,0,0.35),0_1px_2px_rgba(0,0,0,0.08)] [animation:prompt-bar-pop_180ms_cubic-bezier(0.23,1,0.32,1)_both] [background:var(--pb-menu)] data-[kind=model]:right-auto data-[kind=model]:w-[360px] data-[kind=model]:max-w-full data-[kind=model]:origin-bottom-left data-[kind=effort]:right-auto data-[kind=effort]:w-[248px] data-[kind=effort]:origin-bottom-left data-[kind=effort]:px-3.5 data-[kind=effort]:pt-3 data-[kind=effort]:pb-3.5 motion-reduce:[animation:none]"
          role={open === 'effort' || open === 'model' ? 'dialog' : 'listbox'}
          aria-label={
            open === 'at'
              ? 'Sources'
              : open === 'slash'
                ? 'Commands'
                : open === 'model'
                  ? 'Models'
                  : 'Effort'
          }
          data-kind={open}
        >
          {open === 'model' ? (
            <div className="px-2 pt-2 pb-2.5">
              <div
                role="group"
                aria-label="Organize models"
                className="flex gap-1 rounded-lg p-1 [background:color-mix(in_srgb,var(--pb-ink)_5%,transparent)]"
              >
                {modelViews.map((view) => (
                  <button
                    key={view}
                    type="button"
                    aria-pressed={modelView === view}
                    className="flex-1 rounded-md px-3 py-1.5 text-xs font-medium outline-none aria-pressed:shadow-sm aria-pressed:[background:color-mix(in_srgb,var(--pb-ink)_10%,transparent)] focus-visible:ring-1 focus-visible:ring-current"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setModelView(view);
                      setActive(0);
                      focusInput();
                    }}
                  >
                    {view === 'cheapest'
                      ? 'Cheapest'
                      : view === 'company'
                        ? 'Company'
                        : 'Privacy'}
                  </button>
                ))}
              </div>
              <p className="mt-2 px-1 text-[11px] leading-4 [color:color-mix(in_srgb,var(--pb-ink)_55%,transparent)]">
                {modelView === 'private'
                  ? 'TEE models only · Lowest input price first · USD / 1M tokens'
                  : modelView === 'cheapest'
                    ? 'Lowest input price first · USD / 1M tokens'
                    : 'Input / output prices · USD / 1M tokens'}
              </p>
            </div>
          ) : null}
          {open === 'effort' ? (
            <>
              <div className="flex items-center gap-2 text-[13px] leading-[18px]">
                <span className="[color:color-mix(in_srgb,var(--pb-ink)_55%,transparent)]">
                  Reasoning
                </span>
                <span className="font-medium">{level}</span>
                <span
                  className="ml-auto inline-flex [color:color-mix(in_srgb,var(--pb-ink)_55%,transparent)]"
                  title="Higher effort can think longer and use more tokens before answering"
                >
                  <HugeiconsIcon
                    icon={HelpCircleIcon}
                    size={14}
                    strokeWidth={1.8}
                  />
                </span>
              </div>
              <div className="mt-3 flex justify-between text-[12px] leading-4 [color:color-mix(in_srgb,var(--pb-ink)_55%,transparent)]">
                <span>Faster</span>
                <span>More thinking</span>
              </div>
              <div
                className="relative mt-2 h-[22px] cursor-pointer touch-none rounded-[11px] outline-none select-none [background:color-mix(in_srgb,var(--pb-ink)_8%,transparent)]"
                role="slider"
                tabIndex={0}
                aria-label="Reasoning effort"
                aria-valuemin={0}
                aria-valuemax={efforts.length - 1}
                aria-valuenow={effortIndex}
                aria-valuetext={level}
                style={
                  {
                    '--pb-effort-x': stepAt(effortIndex),
                    '--pb-effort-fill': fillAt(effortIndex),
                  } as CSSProperties
                }
                onPointerDown={(e) => {
                  if (e.button !== 0) return;
                  try {
                    e.currentTarget.setPointerCapture(e.pointerId);
                  } catch {}
                  e.currentTarget.focus({ preventScroll: true });
                  effortFromPointer(e);
                }}
                onPointerMove={(e) => {
                  if (e.buttons & 1) effortFromPointer(e);
                }}
                onKeyDown={onEffortKey}
              >
                <span className="absolute inset-y-0 left-0 rounded-[11px] [width:var(--pb-effort-fill)] [background:color-mix(in_srgb,var(--pb-ink)_18%,transparent)] [transition:width_220ms_cubic-bezier(0.23,1,0.32,1),background-color_300ms_ease] group-data-[max]:[background:color-mix(in_srgb,var(--pb-spark)_35%,transparent)] motion-reduce:[transition:background-color_300ms_ease]" />
                {efforts.map((label, i) => (
                  <i
                    key={label}
                    className="absolute top-1/2 -mt-0.5 -ml-0.5 h-1 w-1 rounded-full [background:color-mix(in_srgb,var(--pb-ink)_30%,transparent)]"
                    style={{ left: stepAt(i) }}
                  />
                ))}
                <span className="absolute -top-[3px] -ml-[7px] h-7 w-3.5 rounded-[7px] shadow-[0_2px_6px_rgba(0,0,0,0.25)] [left:var(--pb-effort-x)] [background:var(--pb-ink)] [transition:left_220ms_cubic-bezier(0.23,1,0.32,1),background-color_300ms_ease] group-data-[max]:[background:var(--pb-spark)] motion-reduce:[transition:background-color_300ms_ease]" />
              </div>
            </>
          ) : (
            <div
              role={open === 'model' ? 'listbox' : undefined}
              aria-label={open === 'model' ? 'Models' : undefined}
              className={
                open === 'model'
                  ? 'relative max-h-[min(320px,40dvh)] overflow-y-auto overscroll-contain'
                  : undefined
              }
            >
              <span
                ref={glowRef}
                className="pointer-events-none absolute inset-x-1 rounded-lg opacity-0 [background:color-mix(in_srgb,var(--pb-ink)_8%,transparent)] [transition:top_220ms_cubic-bezier(0.23,1,0.32,1),height_220ms_cubic-bezier(0.23,1,0.32,1),opacity_150ms_ease] motion-reduce:[transition:opacity_150ms_ease]"
                aria-hidden="true"
              />
              {list.map((row, i) => (
                <React.Fragment key={row.key}>
                  {open === 'model' &&
                  modelView === 'company' &&
                  (i === 0 || row.company !== list[i - 1].company) ? (
                    <div
                      role="presentation"
                      className="px-2 pt-3 pb-1.5 text-[11px] font-semibold tracking-wide [color:color-mix(in_srgb,var(--pb-ink)_55%,transparent)]"
                    >
                      {row.company ?? 'Other'}
                    </div>
                  ) : null}
                  <button
                    ref={(el) => {
                      rowRefs.current[i] = el;
                    }}
                    type="button"
                    role="option"
                    aria-selected={
                      open === 'model' ? row.key === model?.key : i === cursor
                    }
                    title={open === 'model' ? row.key : undefined}
                    aria-disabled={row.locked || undefined}
                    className={`group/row relative z-[1] flex w-full cursor-pointer items-center aria-disabled:cursor-not-allowed gap-2.5 rounded-lg border-0 bg-transparent px-2 text-left text-inherit outline-none [font:inherit] [-webkit-tap-highlight-color:transparent] ${open === 'model' ? 'min-h-12 py-2 focus-visible:[background:color-mix(in_srgb,var(--pb-ink)_8%,transparent)]' : 'h-9'}`}
                    onMouseDown={(e) => e.preventDefault()}
                    onPointerEnter={() => setActive(i)}
                    onClick={() => pick(row)}
                  >
                    {open === 'at' ? (
                      <span className="inline-flex w-5 flex-none justify-center [color:color-mix(in_srgb,var(--pb-ink)_70%,transparent)]">
                        {renderIcon(row.icon, 15)}
                      </span>
                    ) : null}
                    {open === 'model' && row.icon ? (
                      <span className="inline-flex w-5 flex-none items-center justify-center group-aria-disabled/row:opacity-45 [color:color-mix(in_srgb,var(--pb-ink)_85%,transparent)]">
                        {renderIcon(row.icon, 18)}
                      </span>
                    ) : null}
                    {open === 'model' ? (
                      <span className="min-w-0 flex-1 group-aria-disabled/row:opacity-45">
                        <span className="block truncate text-[13px] font-medium leading-5">
                          {row.name}
                        </span>
                        <span className="block text-[11px] leading-4 tabular-nums [color:color-mix(in_srgb,var(--pb-ink)_55%,transparent)]">
                          {row.inputPrice == null && row.outputPrice == null
                            ? 'Price unavailable'
                            : `In ${formatPrice(row.inputPrice)} · Out ${formatPrice(row.outputPrice)}`}
                        </span>
                      </span>
                    ) : (
                      <span className="flex-none text-[13px] font-medium">
                        {row.name}
                      </span>
                    )}
                    {row.description ? (
                      <span className="min-w-0 flex-auto truncate text-[12px] [color:color-mix(in_srgb,var(--pb-ink)_55%,transparent)]">
                        {row.description}
                      </span>
                    ) : null}
                    {open === 'model' ? (
                      <>
                        {row.locked ? (
                          <span className="ml-auto inline-flex flex-none items-center gap-1 text-[11px] [color:color-mix(in_srgb,var(--pb-ink)_55%,transparent)]">
                            <HugeiconsIcon
                              icon={LockIcon}
                              size={12}
                              strokeWidth={2}
                            />
                            {lockedLabel}
                          </span>
                        ) : (
                          <span className="ml-auto flex-none text-[11px] [color:color-mix(in_srgb,var(--pb-ink)_55%,transparent)]">
                            {row.tag}
                          </span>
                        )}
                        <span
                          className="inline-flex w-4 flex-none justify-center opacity-0 data-[on]:opacity-100"
                          data-on={row.key === model?.key ? '' : undefined}
                        >
                          <HugeiconsIcon
                            icon={Tick02Icon}
                            size={13}
                            strokeWidth={2.5}
                          />
                        </span>
                      </>
                    ) : null}
                  </button>
                </React.Fragment>
              ))}
              {list.length === 0 ? (
                <div className="flex h-9 items-center px-2 text-[12px] [color:color-mix(in_srgb,var(--pb-ink)_55%,transparent)]">
                  {open === 'model' && modelView === 'private'
                    ? 'No private models are currently available.'
                    : `No matches for “${query}”`}
                </div>
              ) : null}
            </div>
          )}
        </div>
      ) : null}

      <div
        className="relative isolate flex cursor-text flex-col gap-2 p-3 [background:var(--pb-bg)] [border-radius:var(--pb-radius)] before:pointer-events-none before:absolute before:inset-0 before:-z-10 before:rounded-[inherit] before:opacity-0 before:content-[''] before:[background:radial-gradient(140%_120%_at_0%_100%,color-mix(in_srgb,var(--pb-spark)_26%,transparent),transparent_62%)] before:[transition:opacity_500ms_ease] data-[max]:before:opacity-100"
        role="presentation"
        data-max={maxed ? '' : undefined}
        onPointerDown={(e) => {
          if (e.target === e.currentTarget || e.target === inputRef.current)
            closeMenus();
        }}
        onClick={focusInput}
      >
        <canvas
          ref={sparkRef}
          className="pointer-events-none absolute inset-0 -z-10 h-full w-full rounded-[inherit]"
          aria-hidden="true"
        />
        {attachments.length > 0 || attaching > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {attachments.map((file) => (
              <span
                key={file.id}
                className="inline-flex h-[26px] items-center gap-1.5 rounded-lg pr-1 pl-2 text-[12px] [animation:prompt-bar-pop_200ms_cubic-bezier(0.23,1,0.32,1)_both] [background:color-mix(in_srgb,var(--pb-ink)_8%,transparent)] motion-reduce:[animation:none]"
              >
                {file.mediaType.startsWith('image/') ? (
                  <img
                    src={file.url}
                    alt=""
                    className="-ml-1 h-[18px] w-[18px] rounded-[5px] object-cover"
                  />
                ) : (
                  <HugeiconsIcon icon={File02Icon} size={12} strokeWidth={2} />
                )}
                <span className="max-w-[144px] truncate">{file.name}</span>
                <button
                  type="button"
                  className="inline-grid h-[18px] w-[18px] cursor-pointer place-items-center rounded-[5px] border-0 bg-transparent p-0 text-inherit opacity-60 outline-none [transition:opacity_120ms_ease,background-color_120ms_ease] hover:opacity-100 hover:[background:color-mix(in_srgb,var(--pb-ink)_10%,transparent)]"
                  aria-label={`Remove ${file.name}`}
                  onClick={() =>
                    setAttachments((a) =>
                      a.filter((other) => other.id !== file.id),
                    )
                  }
                >
                  <HugeiconsIcon
                    icon={Cancel01Icon}
                    size={10}
                    strokeWidth={2.5}
                  />
                </button>
              </span>
            ))}
            {attaching > 0 ? (
              <Skeleton
                role="status"
                aria-label="Preparing files"
                className="h-[26px] w-20 rounded-lg [background:color-mix(in_srgb,var(--pb-ink)_8%,transparent)]"
              />
            ) : null}
          </div>
        ) : null}

        <textarea
          ref={inputRef}
          className="block w-full resize-none border-0 bg-transparent p-0 text-[14px] leading-[22px] text-inherit outline-none [font:inherit] [overflow-wrap:anywhere] placeholder:[color:color-mix(in_srgb,var(--pb-ink)_45%,transparent)] [@media(pointer:coarse)]:text-[16px]"
          rows={1}
          value={draft}
          placeholder={listening ? 'Listening…' : placeholder}
          aria-label="Prompt"
          onChange={(e) => {
            setDraft(e.target.value);
            typing.current.energy = Math.min(1.6, typing.current.energy + 0.22);
            typing.current.strokes = Math.min(4, typing.current.strokes + 1);
            setDismissed(false);
            closeMenus();
            setActive(0);
          }}
          onFocus={closeMenus}
          onKeyDown={onKeyDown}
          onPaste={(e) => {
            // Copied text can carry an image of itself (e.g. from a
            // spreadsheet); paste it as text.
            const files = Array.from(e.clipboardData.files);
            if (
              !files.length ||
              !onAttachFiles ||
              e.clipboardData.types.includes('text/plain')
            )
              return;
            e.preventDefault();
            addFiles(files);
          }}
        />

        <TooltipProvider openDelay={1000}>
          <div className="flex items-center gap-1">
            {onAttachFiles ? (
              <input
                ref={fileRef}
                type="file"
                multiple
                accept={accept}
                hidden
                tabIndex={-1}
                onChange={(e) => {
                  addFiles(Array.from(e.target.files ?? []));
                  e.target.value = '';
                }}
              />
            ) : null}
            {sources.length > 0 || onAttachFiles ? (
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    className="inline-grid h-7 w-7 flex-none cursor-pointer touch-manipulation place-items-center rounded-lg border-0 bg-transparent p-0 outline-none select-none [color:color-mix(in_srgb,var(--pb-ink)_60%,transparent)] [font:inherit] [-webkit-tap-highlight-color:transparent] [transition:background-color_150ms_ease,color_150ms_ease,transform_160ms_cubic-bezier(0.23,1,0.32,1)] active:[transform:scale(0.94)] data-[on]:[background:color-mix(in_srgb,var(--pb-ink)_8%,transparent)] data-[on]:[color:var(--pb-ink)] motion-reduce:active:[transform:none] [@media(hover:hover)_and_(pointer:fine)]:hover:[background:color-mix(in_srgb,var(--pb-ink)_8%,transparent)] [@media(hover:hover)_and_(pointer:fine)]:hover:[color:var(--pb-ink)]"
                    aria-label={
                      sources.length > 0 ? 'Add files and sources' : attachLabel
                    }
                    aria-expanded={sources.length > 0 ? plusOpen : undefined}
                    data-on={plusOpen ? '' : undefined}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setModelOpen(false);
                      setEffortOpen(false);
                      if (sources.length === 0) {
                        fileRef.current?.click();
                        return;
                      }
                      // Focus first: the textarea's onFocus closes menus.
                      focusInput();
                      setActive(0);
                      setPlusOpen(!plusOpen);
                    }}
                  >
                    <HugeiconsIcon
                      icon={PlusSignIcon}
                      size={16}
                      strokeWidth={2}
                    />
                  </button>
                </TooltipTrigger>
                <TooltipContent hidden={plusOpen}>
                  {sources.length > 0 ? 'Add files and sources' : attachLabel}
                </TooltipContent>
              </Tooltip>
            ) : null}
            {modelsLoading ? (
              <Skeleton
                role="status"
                aria-label="Loading models"
                className="mx-1 h-5 w-28 flex-none rounded-md [background:color-mix(in_srgb,var(--pb-ink)_10%,transparent)]"
              />
            ) : models.length > 0 ? (
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    className="inline-flex h-7 flex-none cursor-pointer touch-manipulation items-center gap-1 rounded-lg border-0 bg-transparent px-2 text-[12px] font-medium outline-none select-none [color:color-mix(in_srgb,var(--pb-ink)_70%,transparent)] [font:inherit] [-webkit-tap-highlight-color:transparent] [transition:background-color_150ms_ease,color_150ms_ease] data-[on]:[background:color-mix(in_srgb,var(--pb-ink)_8%,transparent)] data-[on]:[color:var(--pb-ink)] [@media(hover:hover)_and_(pointer:fine)]:hover:[background:color-mix(in_srgb,var(--pb-ink)_8%,transparent)] [@media(hover:hover)_and_(pointer:fine)]:hover:[color:var(--pb-ink)] data-[max]:[color:var(--pb-spark)]! "
                    aria-label="Choose model"
                    style={{
                      maxWidth: 'calc(100% - 48px)',
                      minWidth: 0,
                      flexShrink: 1,
                    }}
                    aria-expanded={modelOpen}
                    data-on={modelOpen ? '' : undefined}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      focusInput();
                      setPlusOpen(false);
                      setEffortOpen(false);
                      setActive(Math.max(0, orderedModels.indexOf(model)));
                      setModelOpen(!modelOpen);
                    }}
                  >
                    {model.icon ? (
                      <span className="mr-1 inline-flex shrink-0 items-center justify-center">
                        {renderIcon(model.icon, 18)}
                      </span>
                    ) : null}
                    <span className="truncate">{model.name}</span>
                    <HugeiconsIcon
                      className="shrink-0"
                      icon={ArrowDown01Icon}
                      size={12}
                      strokeWidth={2.4}
                    />
                  </button>
                </TooltipTrigger>
                <TooltipContent hidden={modelOpen}>Choose model</TooltipContent>
              </Tooltip>
            ) : null}
            {efforts.length > 0 ? (
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    className="inline-flex h-7 flex-none cursor-pointer touch-manipulation items-center gap-1 rounded-lg border-0 bg-transparent px-2 text-[12px] font-medium outline-none select-none [color:color-mix(in_srgb,var(--pb-ink)_70%,transparent)] [font:inherit] [-webkit-tap-highlight-color:transparent] [transition:background-color_150ms_ease,color_150ms_ease] data-[on]:[background:color-mix(in_srgb,var(--pb-ink)_8%,transparent)] data-[on]:[color:var(--pb-ink)] [@media(hover:hover)_and_(pointer:fine)]:hover:[background:color-mix(in_srgb,var(--pb-ink)_8%,transparent)] [@media(hover:hover)_and_(pointer:fine)]:hover:[color:var(--pb-ink)] data-[max]:[color:var(--pb-spark)]! "
                    aria-label={`Choose reasoning: ${level}`}
                    aria-expanded={effortOpen}
                    data-on={effortOpen ? '' : undefined}
                    data-max={maxed ? '' : undefined}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      focusInput();
                      setPlusOpen(false);
                      setModelOpen(false);
                      setEffortOpen(!effortOpen);
                    }}
                  >
                    <HugeiconsIcon
                      icon={SparklesIcon}
                      size={13}
                      strokeWidth={2}
                    />
                    <span>{level}</span>
                  </button>
                </TooltipTrigger>
                <TooltipContent hidden={effortOpen}>
                  Reasoning effort
                </TooltipContent>
              </Tooltip>
            ) : reasoningAutomatic ? (
              <Tooltip>
                <TooltipTrigger asChild>
                  <span
                    tabIndex={0}
                    className="inline-flex h-7 items-center gap-1 px-2 text-[12px] [color:color-mix(in_srgb,var(--pb-ink)_55%,transparent)]"
                  >
                    <HugeiconsIcon
                      icon={SparklesIcon}
                      size={13}
                      strokeWidth={2}
                    />
                    Automatic
                  </span>
                </TooltipTrigger>
                <TooltipContent>
                  Reasoning uses this model’s defaults. The catalog does not
                  advertise adjustable effort.
                </TooltipContent>
              </Tooltip>
            ) : null}
            <span className="flex-auto" />
            {onDictate ? (
              <button
                type="button"
                className="inline-grid h-7 w-7 flex-none cursor-pointer touch-manipulation place-items-center rounded-lg border-0 bg-transparent p-0 outline-none select-none [color:color-mix(in_srgb,var(--pb-ink)_60%,transparent)] [font:inherit] [-webkit-tap-highlight-color:transparent] [transition:background-color_150ms_ease,color_150ms_ease,transform_160ms_cubic-bezier(0.23,1,0.32,1)] active:[transform:scale(0.94)] data-[on]:[background:color-mix(in_srgb,var(--pb-ink)_8%,transparent)] data-[on]:[color:var(--pb-ink)] motion-reduce:active:[transform:none] [@media(hover:hover)_and_(pointer:fine)]:hover:[background:color-mix(in_srgb,var(--pb-ink)_8%,transparent)] [@media(hover:hover)_and_(pointer:fine)]:hover:[color:var(--pb-ink)]"
                aria-label={listening ? 'Stop dictation' : 'Dictate'}
                aria-pressed={listening}
                data-on={listening ? '' : undefined}
                onMouseDown={(e) => e.preventDefault()}
                onClick={toggleListen}
              >
                {listening ? (
                  <span
                    className="flex h-3.5 items-center gap-[2.5px] [&>i]:block [&>i]:h-full [&>i]:w-[2.5px] [&>i]:origin-center [&>i]:rounded-full [&>i]:bg-current [&>i]:[animation:prompt-bar-eq_900ms_ease-in-out_infinite] [&>i:nth-child(2)]:[animation-delay:150ms] [&>i:nth-child(3)]:[animation-delay:300ms]"
                    aria-hidden="true"
                  >
                    <i />
                    <i />
                    <i />
                  </span>
                ) : (
                  <HugeiconsIcon icon={Mic01Icon} size={15} strokeWidth={2} />
                )}
              </button>
            ) : null}
            <button
              type="button"
              className="relative inline-grid h-7 w-7 flex-none cursor-pointer touch-manipulation place-items-center rounded-lg border-0 p-0 outline-none select-none [background:color-mix(in_srgb,var(--pb-ink)_12%,var(--pb-bg))] [color:color-mix(in_srgb,var(--pb-ink)_55%,var(--pb-bg))] [font:inherit] [-webkit-tap-highlight-color:transparent] [transition:background-color_200ms_ease,color_200ms_ease,transform_160ms_cubic-bezier(0.23,1,0.32,1)] disabled:cursor-default data-[armed]:[background:var(--pb-ink)] data-[armed]:[color:var(--pb-bg)] data-[pressed]:[transform:scale(var(--pb-press))] motion-reduce:data-[pressed]:[transform:none]"
              disabled={!armed}
              aria-label={busy ? 'Stop' : 'Send'}
              data-armed={armed ? '' : undefined}
              data-pressed={pressed ? '' : undefined}
              onMouseDown={(e) => e.preventDefault()}
              onPointerDown={down}
              onPointerUp={up}
              onPointerCancel={up}
              onPointerLeave={up}
              onClick={() => {
                if (busy) latest.current.onStop?.();
                else send();
              }}
            >
              <SendGlyph
                busy={busy}
                morphDuration={morphDuration}
                squash={squash}
                tilt={tilt}
              />
            </button>
          </div>
        </TooltipProvider>
      </div>
    </div>
  );
};

export default PromptBar;
