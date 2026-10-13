import { useTheme } from '../../theme/themeProvider'
import { canvasColors } from '../../../lib/theme'

// The composer's look, shared by the workspace and its skeleton so nothing
// moves when the skeleton is removed.
export function useComposerAppearance() {
  const { resolvedTheme } = useTheme()
  return {
    width: 704,
    background: 'var(--secondary)',
    color: 'var(--foreground)',
    menuBackground: 'var(--composer-menu)',
    // The spark canvas can't read CSS variables.
    sparkColor: canvasColors[resolvedTheme].brand,
    placeholder: 'Ask anything…',
    sources: [],
    commands: [],
  }
}
