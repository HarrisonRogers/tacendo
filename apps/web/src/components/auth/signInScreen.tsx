import type { Ref } from 'react';
import { Link } from '@tanstack/react-router';
import { motion } from 'motion/react';
import { HugeiconsIcon } from '@hugeicons/react';
import { Key01Icon } from '@hugeicons/core-free-icons';
import LockScene, { type LockSceneHandle } from './lockScene';
import SiteFooter from '../ui/siteFooter';

export type SignInStage =
  | 'idle'
  | 'opening'
  | 'wallet'
  | 'verifying'
  | 'unlocking'
  | 'unlocked';

const status: Record<SignInStage, string> = {
  idle: 'Your wallet is your key. No email, no password.',
  opening: 'Opening your wallet…',
  wallet: 'Choose a wallet, then approve the sign-in message.',
  verifying: 'Checking your signature…',
  unlocking: 'Unlocked.',
  unlocked: 'Unlocked.',
};

const EASE_OUT = [0.22, 1, 0.36, 1] as const;

type SignInScreenProps = {
  stage: SignInStage;
  error: string | null;
  onSignIn: () => void;
  // Returns to the page underneath, while no sign-in is in progress.
  onClose?: () => void;
  lockRef: Ref<LockSceneHandle>;
};

// Full-screen sign-in. It sits above the workspace so that, once the lock
// opens, it can fade away to reveal the chat underneath.
export default function SignInScreen({
  stage,
  error,
  onSignIn,
  onClose,
  lockRef,
}: SignInScreenProps) {
  const busy = stage !== 'idle';
  const opened = stage === 'unlocking' || stage === 'unlocked';

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.7, ease: 'easeInOut' } }}
      transition={{ duration: 0.5 }}
      className="fixed inset-0 z-40 flex flex-col overflow-y-auto bg-background text-foreground"
    >
      <header className="flex shrink-0 items-center px-5 py-4 sm:px-8">
        <Link
          to="/"
          className="font-heading text-lg font-medium tracking-tight"
        >
          Tacendo
        </Link>
      </header>
      <main className="mx-auto flex w-full max-w-sm flex-1 flex-col items-center justify-center px-6 py-8 text-center">
        <motion.h1
          animate={{ opacity: opened ? 0 : 1, y: opened ? -8 : 0 }}
          transition={{ duration: 0.4, ease: EASE_OUT }}
          className="relative z-10 mb-4 font-heading text-3xl font-medium tracking-tight sm:text-4xl"
        >
          Unlock Tacendo
        </motion.h1>
        <motion.div
          exit={{
            scale: 1.35,
            opacity: 0,
            transition: { duration: 0.7, ease: [0.4, 0, 1, 1] },
          }}
        >
          <LockScene ref={lockRef} />
        </motion.div>
        <motion.div
          animate={{ opacity: opened ? 0 : 1, y: opened ? 8 : 0 }}
          transition={{ duration: 0.4, ease: EASE_OUT }}
          className="mt-2 flex w-full flex-col items-center"
        >
          <p
            role="status"
            className="min-h-10 text-sm text-balance text-muted-foreground"
          >
            {status[stage]}
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={onSignIn}
            className="mt-6 inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-brand px-6 text-sm font-medium text-brand-foreground transition-[transform,opacity] hover:-translate-y-px focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring active:translate-y-px disabled:pointer-events-none disabled:opacity-60"
          >
            <HugeiconsIcon
              icon={Key01Icon}
              className="size-4"
              strokeWidth={2}
            />
            {busy ? 'Check your wallet' : 'Sign in with Solana'}
          </button>
          {onClose && (
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="mt-3 h-10 rounded-full px-5 text-sm text-muted-foreground transition-opacity hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-0"
            >
              Not now
            </button>
          )}
          {error && (
            <p
              role="alert"
              className="mt-4 text-sm text-red-700 dark:text-red-200"
            >
              {error}
            </p>
          )}
          <p className="mt-5 text-[11px] leading-relaxed text-muted-foreground/80">
            By signing in, you agree to our{' '}
            <Link
              to="/terms"
              className="underline underline-offset-2 hover:text-foreground"
            >
              Terms & conditions
            </Link>
            . Read our{' '}
            <Link
              to="/privacy"
              className="underline underline-offset-2 hover:text-foreground"
            >
              Privacy policy
            </Link>{' '}
            for how your information is handled.
          </p>
        </motion.div>
      </main>
      <SiteFooter />
    </motion.div>
  );
}
