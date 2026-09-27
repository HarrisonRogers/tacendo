import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';

const codeInput = z.object({ code: z.string().max(256) });
const unlockInput = codeInput.extend({ password: z.string().max(256) });

export const checkPreviewCode = createServerFn({ method: 'GET' })
  .validator((data) => codeInput.parse(data))
  .handler(async ({ data }) => {
    const { isPreviewCode } = await import('../server/preview.server');
    return { valid: isPreviewCode(data.code) };
  });

export const unlockPreview = createServerFn({ method: 'POST' })
  .validator((data) => unlockInput.parse(data))
  .handler(async ({ data }) => {
    const { unlockPreview } = await import('../server/preview.server');
    return { info: unlockPreview(data.code, data.password) };
  });
