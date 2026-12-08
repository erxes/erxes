import type { Appearance } from '@erxes/core-contract/authAppearance';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useMediaQuery, useToast } from 'erxes-ui';
import { useSession } from '~/modules/auth/session';

/** Below erxes-ui's mobile breakpoint, where app sidebars fold away too. */
const NARROW = '(max-width: 1023px)';

/** On a narrow screen a frame would take room the page needs. */
export const useNarrowScreen = () => useMediaQuery(NARROW);

/** The layout the app draws: Default on a narrow screen, the member's choice once it is wide. */
export const useShownLayout = (): Appearance['layout'] => {
  const { appearance } = useSession();

  return useNarrowScreen() ? 'default' : appearance.layout;
};

/**
 * The member's layout around the app, saved on their account so it follows them to every
 * device. A change shows at once everywhere the session is read; a failed save reloads it.
 */
export const useAppearance = () => {
  const { appearance } = useSession();
  const { toast } = useToast();
  const client = useQueryClient();
  const sessionKey = orpc.auth.me.queryKey();

  const put = (change: Partial<Appearance>) =>
    client.setQueryData(sessionKey, (session) =>
      session ? { ...session, appearance: { ...session.appearance, ...change } } : session,
    );

  const update = useMutation(
    orpc.auth.updateAppearance.mutationOptions({
      onMutate: put,
      onSuccess: put,
      onError: (error) => {
        void client.invalidateQueries({ queryKey: sessionKey });
        toast({ variant: 'destructive', title: messageOf(error) });
      },
    }),
  );

  return { appearance, setAppearance: (change: Partial<Appearance>) => update.mutate(change) };
};
