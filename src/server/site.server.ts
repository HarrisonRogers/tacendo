import '@tanstack/react-start/server-only'

export function readSiteInfo() {
  return {
    name: 'Private AI',
    stage: 'Foundation',
    features: ['File-based routes', 'Typed server functions', 'Streaming SSR'],
  }
}

export function readWorkspaceInfo(mode: 'write' | 'explore' | 'code') {
  const descriptions = {
    write: 'A little space for your next big idea.',
    explore: 'Follow a question somewhere new.',
    code: 'Make room for your next creation.',
  }
  return { mode, description: descriptions[mode], inferenceConnected: Boolean(process.env.PHALA_API_KEY?.trim()) }
}
