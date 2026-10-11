import { useCallback, useMemo, useState } from 'react';
import { useQuery } from 'convex/react';
import { useAuthActions } from '@convex-dev/auth/react';
import { createFileRoute, useParams } from '@tanstack/react-router';
import { z } from 'zod';
import { api } from '@convex/_generated/api';
import AuthGate from '../components/auth/authGate';
import CreditsDialog from '../components/billing/creditsDialog';
import BugReportDialog from '../components/feedback/bugReportDialog';
import Workspace from '../components/chat/workspace';
import SettingsDialog from '../components/settings/settingsDialog';
import { toast } from '../components/ui/toast';
import type { WorkspaceAccount } from '../components/sidebar/sidebarAccount';
import VaultGate, { useSync } from '../components/vault/vaultGate';
import { resetAnalytics } from '../lib/analytics';
import { seo } from '../lib/seo';
import { forgetVaultKey } from '../lib/vaultKeyStore';
import { disconnectWallet } from '../lib/wallet';
import { getWorkspaceInfo } from '../functions/site';
import { useAccessToken } from '../hooks/useAccessToken';
import { useDeviceHistory } from '../hooks/useDeviceHistory';
import { useEncryptedHistory } from '../hooks/useEncryptedHistory';
import {
  useWorkspaceHistory,
  type WorkspaceHistory,
} from '../hooks/useWorkspaceHistory';

const chatSearchSchema = z.object({
  // A prompt from the home page, sent once the workspace is ready. It stays in
  // the URL through sign-in, which happens in a modal on this page.
  prompt: z.string().optional().catch(undefined),
});

// Layout for /chat (a new chat) and /chat/$chatId (a saved chat). The
// workspace stays mounted while switching chats and follows the URL's chat.
export const Route = createFileRoute('/chat')({
  validateSearch: chatSearchSchema,
  ssr: 'data-only',
  loader: () => getWorkspaceInfo(),
  // Only on entering /chat, not on every switch between chats.
  shouldReload: false,
  // Chats are private, so only the shared /chat card is shown, never a chat's ID.
  head: () => seo({ title: 'Chat', path: '/chat', noindex: true }),
  component: ProtectedWorkspace,
});

function ProtectedWorkspace() {
  return (
    <AuthGate>
      <SignedInWorkspace />
    </AuthGate>
  );
}

function SignedInWorkspace() {
  const user = useQuery(api.users.queries.current.get);
  if (!user) return <main className="h-dvh bg-background" aria-busy />;
  // Keyed so switching accounts never reuses another account's unlocked key.
  return (
    <VaultGate key={user._id} userId={user._id}>
      <HistoryWorkspace address={user.walletAddress} />
    </VaultGate>
  );
}

// Separate components so locking or unlocking remounts the workspace,
// discarding decrypted synced chats and any open conversation.
function HistoryWorkspace({ address }: { address: string }) {
  const { status } = useSync();
  return status === 'unlocked' ? (
    <SyncedWorkspace address={address} />
  ) : (
    <DeviceWorkspace address={address} />
  );
}

function SyncedWorkspace({ address }: { address: string }) {
  const { userId } = useSync();
  const device = useDeviceHistory(userId);
  const synced = useEncryptedHistory();
  const history = useWorkspaceHistory(device, synced);
  return <SignedInWorkspaceView address={address} history={history} />;
}

function DeviceWorkspace({ address }: { address: string }) {
  const { userId, status, openSync } = useSync();
  const device = useDeviceHistory(userId);
  const history = useWorkspaceHistory(
    device,
    undefined,
    status === 'locked' ? openSync : undefined,
  );
  return <SignedInWorkspaceView address={address} history={history} />;
}

function SignedInWorkspaceView({
  address,
  history,
}: {
  address: string;
  history: WorkspaceHistory;
}) {
  const { description, inferenceConnected } = Route.useLoaderData();
  const { prompt } = Route.useSearch();
  const navigate = Route.useNavigate();
  // The chat ID is random and reveals nothing about the chat. The page title
  // stays generic so chat titles don't end up in browser history.
  const { chatId } = useParams({ strict: false });
  const openChat = useCallback(
    (id: string | null, replace = false) => {
      void (id
        ? navigate({ to: '/chat/$chatId', params: { chatId: id }, search: {}, replace })
        : navigate({ to: '/chat', search: {}, replace }));
    },
    [navigate],
  );
  // Replaced rather than pushed, so going back or reloading doesn't send it again.
  const clearPrompt = useCallback(
    () => openChat(chatId ?? null, true),
    [openChat, chatId],
  );
  const getAccessToken = useAccessToken();
  const { signOut: endSession } = useAuthActions();
  const { userId, status, openSync, promptSync, lock } = useSync();
  // Already loaded by SignedInWorkspace; this shares its subscription.
  const user = useQuery(api.users.queries.current.get);
  const credit = useQuery(api.billing.queries.account.get);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const openSettings = useCallback(() => setSettingsOpen(true), []);
  const [creditsOpen, setCreditsOpen] = useState(false);
  const openCredits = useCallback(() => setCreditsOpen(true), []);
  const [bugReportOpen, setBugReportOpen] = useState(false);
  const openBugReport = useCallback(() => setBugReportOpen(true), []);
  const available = credit?.availableUsdNanos;

  const signOut = useCallback(async () => {
    // Signing back in shouldn't unlock synced chats without the passkey.
    await forgetVaultKey(userId).catch(() => {});
    await endSession().catch(() => {});
    // Disconnect the wallet too, so the next sign-in asks which wallet to use.
    // Some wallets ignore programmatic disconnects; the session still ends.
    await disconnectWallet();
    // Account-specific toasts don't apply once signed out.
    toast.close();
    resetAnalytics();
  }, [userId, endSession]);

  const account = useMemo<WorkspaceAccount>(
    () => ({
      address,
      onSignOut: signOut,
      sync: { status, onAction: status === 'unlocked' ? lock : openSync },
      onOpenSettings: openSettings,
      onReportBug: openBugReport,
      credits: { available, onOpen: openCredits },
    }),
    [
      address,
      signOut,
      status,
      lock,
      openSync,
      openSettings,
      openBugReport,
      available,
      openCredits,
    ],
  );

  return (
    <>
      <Workspace
        description={description}
        inferenceConnected={inferenceConnected}
        getAccessToken={getAccessToken}
        account={account}
        history={history}
        defaultModel={user?.defaultModel}
        outOfCredit={available !== undefined && available <= 0n}
        creditLoading={credit === undefined}
        initialPrompt={prompt}
        onInitialPromptHandled={clearPrompt}
        onTopUp={openCredits}
        onReplyDone={promptSync}
        chatId={chatId}
        onOpenChat={openChat}
      />
      <SettingsDialog
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        savedModel={user?.defaultModel ?? null}
      />
      <CreditsDialog
        open={creditsOpen}
        onOpenChange={setCreditsOpen}
        walletAddress={address}
        userId={userId}
      />
      <BugReportDialog
        open={bugReportOpen}
        getAccessToken={getAccessToken}
        onOpenChange={setBugReportOpen}
      />
    </>
  );
}
