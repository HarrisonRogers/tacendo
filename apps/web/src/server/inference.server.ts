import '@tanstack/react-start/server-only';

// Selection and credentials stay on the server. An unavailable provider never
// silently falls back to the other provider.
export function readInferenceProvider() {
  if (process.env.NEAR_AI_ENABLED?.trim().toLowerCase() === 'true') {
    return {
      name: 'near' as const,
      baseURL: 'https://cloud-api.near.ai/v1',
      apiKey: process.env.NEAR_AI_API_KEY?.trim(),
      defaultModel: process.env.NEAR_AI_MODEL?.trim() || 'z-ai/glm-5.3-flash',
    };
  }
  return {
    name: 'phala' as const,
    baseURL: 'https://inference.phala.com/v1',
    apiKey: process.env.PHALA_API_KEY?.trim(),
    defaultModel: process.env.PHALA_MODEL?.trim() || 'moonshotai/kimi-k3',
  };
}

export type InferenceProvider = ReturnType<typeof readInferenceProvider>;
