// Lets a new chat be kept on this device instead of synced. Sits in the gap
// above the composer, opposite its lock.
export default function KeepOnDeviceToggle({ checked, onChange }: { checked: boolean, onChange: (checked: boolean) => void }) {
  return (
    <div className="relative h-0">
      <label className="absolute top-1.5 left-3 flex items-center gap-2 text-xs text-muted-foreground">
        <input
          type="checkbox"
          checked={checked}
          onChange={event => onChange(event.target.checked)}
          className="size-3.5 accent-brand"
        />
        Keep this chat on this device only
      </label>
    </div>
  )
}
