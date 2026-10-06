# Tacendo Sleepy Lock

Clean vector versions of the selected Sleepy Lock concept. The mark keeps the
rounded, slightly uneven body and closed eyes. Colors match `src/styles.css`:
purple `#6d4ae8`, lavender `#b39dff`, near-black `#0a0a0a`, off-white `#fafafa`.

## Website assets

- `sleepyLockLight.svg` / `sleepyLockLight.png`: transparent light-theme mark.
- `sleepyLockDark.svg` / `sleepyLockDark.png`: transparent dark-theme mark.
- `appIconLight.svg` / `appIconLight.png`: purple tile with an off-white lock.
- `appIconDark.svg` / `appIconDark.png`: dark tile with a lavender lock.

The transparent PNG marks are 1024 × 1024. App-icon PNGs are 512 × 512.
SVGs scale to any size. Place the mark beside the site's existing live text
wordmark; text is intentionally not baked into the images.

Use `/brand/sleepyLockLight.svg` in light mode and
`/brand/sleepyLockDark.svg` when the application's `.dark` class is active.
Give images explicit width and height. Use `alt=""` when the adjacent text
already says Tacendo, or `alt="Tacendo"` when the mark stands alone.

## Browser and touch icons

The root route links `/favicon.svg`, `/favicon.ico`, `/favicon32.png`, and
`/appleTouchIcon.png`. The SVG favicon follows the browser's system color
scheme. ICO and PNG fallbacks use the purple tile for consistent contrast.
The ICO includes 16, 32, and 48 pixel versions. An additional 16 pixel PNG is
available at `/favicon16.png`. The Apple touch icon is 180 × 180.
