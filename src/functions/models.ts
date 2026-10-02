import { createServerFn } from '@tanstack/react-start';

export const getPhalaModels = createServerFn({ method: 'GET' }).handler(async () => {
  const { readPhalaModels, defaultPhalaModel } = await import('../server/models.server');
  try {
    const models = await readPhalaModels();
    return {
      models,
      defaultModel: defaultPhalaModel(models),
      error: models.length ? null : 'No chat models are currently available. Please try again later.',
    };
  } catch {
    return { models: [], defaultModel: '', error: 'Unable to load models. Please retry.' };
  }
});
