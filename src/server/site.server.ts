import '@tanstack/react-start/server-only'

export function readWorkspaceInfo() {
  return {
    description: 'A little space for your next big idea.',
    inferenceConnected: Boolean(process.env.PHALA_API_KEY?.trim()),
  }
}
