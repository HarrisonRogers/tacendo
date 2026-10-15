import { createServerFn } from '@tanstack/react-start';

export const getWorkspaceInfo = createServerFn({ method: 'GET' })
  .handler(async () => {
    const [{ readWorkspaceInfo }, { readListedCatalog }] = await Promise.all([
      import('../server/site.server'),
      import('../server/models.server'),
    ]);
    // Sent with the page so the models show without waiting on sign-in.
    return { ...readWorkspaceInfo(), catalog: await readListedCatalog() };
  });
