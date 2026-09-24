import { createServerFn } from '@tanstack/react-start';

export const getSiteInfo = createServerFn({ method: 'GET' }).handler(
  async () => {
    const { readSiteInfo } = await import('../server/site.server');
    return readSiteInfo();
  },
);

export const getWorkspaceInfo = createServerFn({ method: 'GET' })
  .handler(async () => {
    const { readWorkspaceInfo } = await import('../server/site.server');
    return readWorkspaceInfo();
  });
