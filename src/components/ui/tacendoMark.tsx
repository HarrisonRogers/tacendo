export default function TacendoMark() {
  return (
    <span aria-hidden="true" className="inline-flex size-7 shrink-0">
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
