import { createServerFn } from '@tanstack/react-start';

export const getModels = createServerFn({ method: 'GET' }).handler(async () => {
  const { readModels, defaultModel } = await import('../server/models.server');
  const { readInferenceProvider } = await import('../server/inference.server');
  try {
    const provider = readInferenceProvider();
    const models = await readModels(provider);
    return {
      models,
      defaultModel: defaultModel(models, provider),
      error: models.length ? null : 'No chat models are currently available. Please try again later.',
    };
  } catch {
    return { models: [], defaultModel: '', error: 'Unable to load models. Please retry.' };
  }
});
