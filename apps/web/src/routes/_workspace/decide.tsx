import { createFileRoute } from '@tanstack/react-router';
import DecidePanel from '../../components/decide/decidePanel';
import { seo } from '../../lib/seo';

// Decision models: one typed question in, a probability-backed answer out.
// Shown in the workspace beside the chat sidebar.
export const Route = createFileRoute('/_workspace/decide')({
  staticData: { workspacePanel: true },
  head: () =>
    seo({
      title: 'Decide',
      description: 'Ask a question and get a fast yes/no, pick-one or rating answer from a decision model running in a TEE.',
      path: '/decide',
      noindex: true,
    }),
  component: DecidePanel,
});
