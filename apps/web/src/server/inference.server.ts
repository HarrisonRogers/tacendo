import '@tanstack/react-start/server-only';

// Selection and credentials stay on the server. An unavailable provider never
// silently falls back to the other provider. The model catalog is read by
// Convex (convex/models), which needs the same NEAR_AI_ENABLED.
export function readInferenceProvider() {
  if (process.env.NEAR_AI_ENABLED?.trim().toLowerCase() === 'true') {
    return {
      name: 'near' as const,
      baseURL: 'https://cloud-api.near.ai/v1',
      apiKey: process.env.NEAR_AI_API_KEY?.trim(),
    };
  }
  return {
    name: 'phala' as const,
    baseURL: 'https://inference.phala.com/v1',
    apiKey: process.env.PHALA_API_KEY?.trim(),
  };
}

export type InferenceProvider = ReturnType<typeof readInferenceProvider>;
