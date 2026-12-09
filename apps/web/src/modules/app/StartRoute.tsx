import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { PageSpinner } from '~/components/PageSpinner';
import { useLanding } from '~/lib/landing';
import { paths } from '~/lib/paths';
import { useMemberAppearance } from '~/modules/appearance/useAppearance';
import { useNavApps } from '~/modules/navigation/apps';
import { usePlugins } from '~/modules/plugins/usePlugins';

const ToStartPage = ({ startPage, home }: { startPage: string; home: ReactNode }) => {
  const apps = useNavApps();
  const { loading } = usePlugins();
  const app = apps.find((candidate) => candidate.path === startPage);

  if (app) return <Navigate to={paths.app(app.path)} replace />;

  return loading ? <PageSpinner /> : home;
};

export const StartRoute = ({ home }: { home: ReactNode }) => {
  const { startPage } = useMemberAppearance();
  const landing = useLanding();

  if (!startPage || !landing) return home;

  return <ToStartPage startPage={startPage} home={home} />;
};
