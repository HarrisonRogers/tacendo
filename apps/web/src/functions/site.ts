import { createServerFn } from '@tanstack/react-start';

export const getWorkspaceInfo = createServerFn({ method: 'GET' })
  .handler(async () => {
    const { readWorkspaceInfo } = await import('../server/site.server');
    return readWorkspaceInfo();
  });
