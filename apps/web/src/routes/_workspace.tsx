import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { useQuery } from 'convex/react';
import { useAuthActions } from '@convex-dev/auth/react';
import { Outlet, createFileRoute, useMatches, useParams } from '@tanstack/react-router';
import { z } from 'zod';
import { api } from '@convex/_generated/api';
import AuthGate from '../components/auth/authGate';
import CreditsDialog from '../components/billing/creditsDialog';
import BugReportDialog from '../components/feedback/bugReportDialog';
import Workspace, { type GuestAccess } from '../components/chat/workspace/workspace';
import WorkspaceSkeleton from '../components/chat/workspace/workspaceSkeleton';
import SettingsDialog from '../components/settings/settingsDialog';
import { toast } from '../components/ui/toast';
import type { WorkspaceAccount } from '../components/sidebar/sidebarAccount';
import VaultGate, { useSync } from '../components/vault/vaultGate';
import { resetAnalytics } from '../lib/analytics';
import {
  GUEST_HISTORY_ID,
  GUEST_MESSAGE_LIMIT,
  readGuestMessagesUsed,
  writeGuestMessagesUsed,
} from '../lib/guest';
import { seo } from '../lib/seo';
import { forgetVaultKey } from '../lib/vaultKeyStore';
import { disconnectWallet } from '../lib/wallet';
import { getWorkspaceInfo } from '../functions/site';
import { useAccessToken } from '../hooks/useAccessToken';
import { WorkspaceAccessProvider, type WorkspaceAccess } from '../hooks/useWorkspaceAccess';
import { useAccountDeviceHistory, useDeviceHistory } from '../hooks/useDeviceHistory';
import { useEncryptedHistory } from '../hooks/useEncryptedHistory';
import {
  useWorkspaceHistory,
  type WorkspaceHistory,
} from '../hooks/useWorkspaceHistory';

const chatSearchSchema = z.object({
  // A prompt from the home page, sent once the workspace is ready (as a free
  // message for a visitor without a wallet).
  prompt: z.string().optional().catch(undefined),
});

// Layout for the workspace: /chat (a new chat), /chat/$chatId (a saved chat)
// and pages shown beside the chat sidebar, such as /decide. The workspace
// stays mounted while switching between them and follows the URL's chat; a
// route with staticData.workspacePanel is shown in place of the chat.
export const Route = createFileRoute('/_workspace')({
  validateSearch: chatSearchSchema,
  ssr: 'data-only',
  loader: () => getWorkspaceInfo(),
  // Only on entering the workspace, not on every switch between chats.
  shouldReload: false,
  // Chats are private, so only the shared /chat card is shown, never a chat's ID.
  head: () => seo({ title: 'Chat', path: '/chat', noindex: true }),
  component: ChatWorkspace,
});

// The page shown in place of the chat, if the URL is one (e.g. /decide).
function useWorkspacePanel() {
  const open = useMatches({ select: matches => matches.some(match => match.staticData.workspacePanel) });
  return open ? <Outlet /> : undefined;
}

// Told whether the workspace underneath has loaded its saved chats.
const WorkspaceReadyContext = createContext<(ready: boolean) => void>(() => {});

// The page renders straight away. A visitor without a session can chat (a
// few free messages) without waiting on the network; with a session, the
// account, vault and saved chats load in stages underneath one skeleton,
// which stays up until the workspace is ready. Rendering a skeleton at each
// stage instead would remount it, and flash, every time a stage finished.
// The page fades in once, as a whole.
function ChatWorkspace() {
  const { description, catalog } = Route.useLoaderData();
  const { chatId } = useParams({ strict: false });
  const [ready, setReady] = useState(false);
  const panelOpen = useWorkspacePanel() !== undefined;
  return (
    <div className="chat-enter">
      <div>
        <WorkspaceReadyContext.Provider value={setReady}>
          <AuthGate
            loading={null}
            guest={connect => <GuestWorkspace onConnectWallet={connect} />}
          >
            <SignedInWorkspace />
          </AuthGate>
        </WorkspaceReadyContext.Provider>
        {!ready && <WorkspaceSkeleton description={description} chatOpen={Boolean(chatId)} panelOpen={panelOpen} catalog={catalog ?? undefined} />}
      </div>
    </div>
  );
}

// Chats follow the URL, and a prompt from the home page is cleared from it
// once handled.
function useChatNavigation() {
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
  return { chatId, openChat, clearPrompt };
}

const noAccessToken = async () => null;

// A visitor who hasn't connected a wallet. Their chats are saved on this
// device and move to their account when they sign in here (see
// useAccountDeviceHistory). The count of free messages kept in this browser
// only decides what's shown; /api/chat enforces the limit itself.
function GuestWorkspace({ onConnectWallet }: { onConnectWallet: () => void }) {
  const { description, inferenceConnected, catalog } = Route.useLoaderData();
  const { prompt } = Route.useSearch();
  const { chatId, openChat, clearPrompt } = useChatNavigation();
  const onReadyChange = useContext(WorkspaceReadyContext);
  const device = useDeviceHistory(GUEST_HISTORY_ID);
  const history = useWorkspaceHistory(device, undefined);
  const [used, setUsed] = useState(readGuestMessagesUsed);
  const onResponse = useCallback((status: number) => {
    // 200: the server counted the message. 401: it says they're out.
    if (status === 200) setUsed(writeGuestMessagesUsed(readGuestMessagesUsed() + 1));
    else if (status === 401) setUsed(writeGuestMessagesUsed(GUEST_MESSAGE_LIMIT));
  }, []);
  const guest = useMemo<GuestAccess>(
    () => ({ messagesLeft: GUEST_MESSAGE_LIMIT - used, onResponse, onConnectWallet }),
    [used, onResponse, onConnectWallet],
  );
  const access = useMemo<WorkspaceAccess>(
    () => ({ getAccessToken: noAccessToken, onConnectWallet }),
    [onConnectWallet],
  );
  const panel = useWorkspacePanel();
  return (
    <WorkspaceAccessProvider value={access}>
      <Workspace
        description={description}
        inferenceConnected={inferenceConnected}
        initialCatalog={catalog ?? undefined}
        getAccessToken={noAccessToken}
        history={history}
        guest={guest}
        enter={false}
        onReadyChange={onReadyChange}
        initialPrompt={panel ? undefined : prompt}
        onInitialPromptHandled={clearPrompt}
        chatId={chatId}
        onOpenChat={openChat}
        panel={panel}
      />
    </WorkspaceAccessProvider>
  );
}

function SignedInWorkspace() {
  const user = useQuery(api.users.queries.current.get);
  if (!user) return null;
  // Keyed so switching accounts never reuses another account's unlocked key.
  return (
    <VaultGate key={user._id} userId={user._id} fallback={null}>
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
  const device = useAccountDeviceHistory(userId);
  const synced = useEncryptedHistory();
  const history = useWorkspaceHistory(device, synced);
  return <SignedInWorkspaceView address={address} history={history} />;
}

function DeviceWorkspace({ address }: { address: string }) {
  const { userId, status, openSync } = useSync();
  const device = useAccountDeviceHistory(userId);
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
  const { description, inferenceConnected, catalog } = Route.useLoaderData();
  const { prompt } = Route.useSearch();
  const { chatId, openChat, clearPrompt } = useChatNavigation();
  const onReadyChange = useContext(WorkspaceReadyContext);
  const getAccessToken = useAccessToken();
  const { signOut: endSession } = useAuthActions();
  const { userId, status, openSync, promptSync, lock, setReplyRunning } = useSync();
  // Already loaded by SignedInWorkspace; this shares its subscription.
  const user = useQuery(api.users.queries.current.get);
  const credit = useQuery(api.billing.queries.account.get);
  // Held for as long as the workspace is open, so /decide reads the model
  // list from this subscription instead of loading it on every visit.
  useQuery(api.models.queries.catalog.decisionModels);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const openSettings = useCallback(() => setSettingsOpen(true), []);
  const [creditsOpen, setCreditsOpen] = useState(false);
  const openCredits = useCallback(() => setCreditsOpen(true), []);
  const [bugReportOpen, setBugReportOpen] = useState(false);
  const openBugReport = useCallback(() => setBugReportOpen(true), []);
  const available = credit?.availableUsdNanos;
  const panel = useWorkspacePanel();
  const access = useMemo<WorkspaceAccess>(
    () => ({ getAccessToken, onTopUp: openCredits }),
    [getAccessToken, openCredits],
  );

  const signOut = useCallback(async () => {
    // Signing out leaves a new chat as a visitor; this account's chats can't
    // be opened from there.
    openChat(null, true);
    // Signing back in shouldn't unlock synced chats without the passkey.
    await forgetVaultKey(userId).catch(() => {});
    await endSession().catch(() => {});
    // Disconnect the wallet too, so the next sign-in asks which wallet to use.
    // Some wallets ignore programmatic disconnects; the session still ends.
    await disconnectWallet();
    // Account-specific toasts don't apply once signed out.
    toast.close();
    resetAnalytics();
  }, [openChat, userId, endSession]);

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
    <WorkspaceAccessProvider value={access}>
      <Workspace
        enter={false}
        onReadyChange={onReadyChange}
        description={description}
        inferenceConnected={inferenceConnected}
        initialCatalog={catalog ?? undefined}
        getAccessToken={getAccessToken}
        account={account}
        history={history}
        defaultModel={user?.defaultModel}
        outOfCredit={available !== undefined && available <= 0n}
        creditLoading={credit === undefined}
        initialPrompt={panel ? undefined : prompt}
        onInitialPromptHandled={clearPrompt}
        onTopUp={openCredits}
        onReplyDone={promptSync}
        onReplyRunningChange={setReplyRunning}
        chatId={chatId}
        onOpenChat={openChat}
        panel={panel}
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
    </WorkspaceAccessProvider>
  );
}
