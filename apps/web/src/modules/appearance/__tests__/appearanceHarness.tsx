import { SessionProvider, useSessionQuery } from '~/modules/auth/session';
import { useAppearance } from '../useAppearance';

/** The member's layout and frame, and buttons that change them. */
const Picker = () => {
  const { appearance, setAppearance } = useAppearance();

  return (
    <div>
      <output>{`${appearance.layout} ${appearance.frameColor}`}</output>
      <button type="button" onClick={() => setAppearance({ layout: 'notch' })}>
        Notch
      </button>
      <button type="button" onClick={() => setAppearance({ frameColor: 'forest' })}>
        Forest
      </button>
      <button type="button" onClick={() => setAppearance({ frameColor: 'plum' })}>
        Plum
      </button>
    </div>
  );
};

/** The signed-in app: the session read once, every page drawn from it. */
export const AppearanceApp = () => {
  const { data } = useSessionQuery();

  return data ? (
    <SessionProvider session={data}>
      <Picker />
    </SessionProvider>
  ) : null;
};
