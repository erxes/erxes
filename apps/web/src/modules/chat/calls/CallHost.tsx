import { useSession } from '~/modules/auth/session';
import { CallWindow } from './CallWindow';
import { useCurrentCall, useLiveCalls } from './currentCall';
import { IncomingCall } from './IncomingCall';

/** Over every page: a call ringing for the member, and the window of the one they are in. */
export const CallHost = () => {
  const { user } = useSession();
  const live = useLiveCalls().data?.data ?? [];
  const current = useCurrentCall();

  const ringing = live.find(
    (call) =>
      call.id !== current?.call.id &&
      call.people.some((person) => person.id === user.id && person.state === 'ringing'),
  );

  return (
    <>
      {current && (
        <CallWindow
          key={current.call.id}
          current={current}
          live={live.find((call) => call.id === current.call.id)}
        />
      )}
      {ringing && <IncomingCall key={ringing.id} call={ringing} />}
    </>
  );
};
