import { createServerFn } from '@tanstack/react-start';
import { workspaceSearchSchema } from '../lib/search';

export const getSiteInfo = createServerFn({ method: 'GET' }).handler(
  async () => {
    const { readSiteInfo } = await import('../server/site.server');
    return readSiteInfo();
  },
);

export const getWorkspaceInfo = createServerFn({ method: 'GET' })
  .validator(workspaceSearchSchema)
  .handler(async ({ data }) => {
    const { readWorkspaceInfo } = await import('../server/site.server');
    return readWorkspaceInfo(data.mode);
  });
