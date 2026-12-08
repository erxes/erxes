import type { Appearance } from '@erxes/core-contract/authAppearance';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useMediaQuery, useToast } from 'erxes-ui';
import { useSession } from '~/modules/auth/session';

/** Below erxes-ui's mobile breakpoint, where app sidebars fold away too. */
const NARROW = '(max-width: 1023px)';

/** What a member who never chose sees, and what a session from an older API falls back to. */
const DEFAULT_APPEARANCE: Appearance = {
  layout: 'default',
  navPosition: 'start',
  frameColor: 'indigo',
  animate: true,
};

/** The member's choices with the defaults filled in, so a session without them still draws. */
export const useMemberAppearance = (): Appearance => ({
  ...DEFAULT_APPEARANCE,
  ...useSession().appearance,
});

/** On a narrow screen a frame would take room the page needs. */
export const useNarrowScreen = () => useMediaQuery(NARROW);

/** The layout the app draws: Default on a narrow screen, the member's choice once it is wide. */
export const useShownLayout = (): Appearance['layout'] => {
  const { layout } = useMemberAppearance();

  return useNarrowScreen() ? 'default' : layout;
};

/**
 * The member's layout around the app, saved on their account so it follows them to every
 * device. A change shows at once everywhere the session is read. Once the last save settles,
 * the session is read again, so a failed save or replies arriving out of order end on what
 * the account holds.
 */
export const useAppearance = () => {
  const appearance = useMemberAppearance();
  const { toast } = useToast();
  const client = useQueryClient();
  const sessionKey = orpc.auth.me.queryKey();
  const mutationKey = orpc.auth.updateAppearance.mutationKey();

  const update = useMutation(
    orpc.auth.updateAppearance.mutationOptions({
      // A session read already on its way may predate this save: drop it before showing the
      // change, and the read after the last save settles brings the account's state.
      onMutate: async (change) => {
        await client.cancelQueries({ queryKey: sessionKey });
        client.setQueryData(sessionKey, (session) =>
          session ? { ...session, appearance: { ...session.appearance, ...change } } : session,
        );
      },
      onError: (error) => toast({ variant: 'destructive', title: messageOf(error) }),
      onSettled: () =>
        client.isMutating({ mutationKey }) > 1
          ? undefined
          : client.invalidateQueries({ queryKey: sessionKey }),
    }),
  );

  return { appearance, setAppearance: (change: Partial<Appearance>) => update.mutate(change) };
};
