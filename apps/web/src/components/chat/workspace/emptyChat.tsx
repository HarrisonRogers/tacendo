export default function EmptyChat({ description }: { description: string }) {
  return (
    <div className="mx-auto flex min-h-0 w-full max-w-2xl flex-1 flex-col items-center justify-center overflow-y-auto px-6 py-12 text-center">
      <p className="mb-4 text-xs tracking-[0.2em] text-muted-foreground/75 uppercase">A fresh conversation</p>
      <h1 className="font-heading text-3xl font-medium tracking-tight sm:text-4xl">What’s on your mind?</h1>
      <p className="mt-4 text-muted-foreground">{description}</p>
    </div>
  )
}
