import '@tanstack/react-start/server-only'
import { readInferenceProvider } from './inference.server'

export function readWorkspaceInfo() {
  return {
    description: 'A little space for your next big idea.',
    inferenceConnected: Boolean(readInferenceProvider().apiKey),
  }
}
