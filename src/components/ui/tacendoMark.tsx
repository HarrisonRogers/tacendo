import { cn } from "cn"

export default function TacendoMark({ className }: { className?: string }) {
  return (
    <span aria-hidden="true" className={cn("inline-flex size-7 shrink-0", className)}>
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
  )
}
