import { createServerFn } from '@tanstack/react-start';
import { bugReportForm } from '../lib/bugReport';
import { supportForm } from '../lib/support';

// Requires the caller's access token in the Authorization header.
export const sendBugReport = createServerFn({ method: 'POST' })
  .validator((data) => bugReportForm.parse(data))
  .handler(async ({ data }) => {
    const { sendBugReport } = await import('../server/feedback.server');
    return sendBugReport(data);
  });

export const sendSupportRequest = createServerFn({ method: 'POST' })
  .validator((data) => supportForm.parse(data))
  .handler(async ({ data }) => {
    const { sendSupportRequest } = await import('../server/feedback.server');
    return sendSupportRequest(data);
  });
