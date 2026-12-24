import { orpc } from '@erxes/core-contract/client';
import { useQuery } from '@tanstack/react-query';
import { buttonVariants, cn } from 'erxes-ui';
import { Suspense } from 'react';
import { Link } from 'react-router-dom';
import { lazyNamed } from '~/lib/lazyNamed';
import { paths } from '~/lib/paths';
import { OrgLogoIcon } from '~/modules/auth/components/Logo';
import { useSession } from '~/modules/auth/session';
import { CoreTabTooltip } from './CoreTabTooltip';

/** Loaded only for members of several organisations: every route pays for the top bar. */
const OrganizationMenu = lazyNamed(() => import('./OrganizationMenu'), 'OrganizationMenu');

const OrganizationMark = () => (
  <span className="flex size-6 items-center justify-center rounded-md border border-border/60 bg-background shadow-xs [&>svg]:size-4!">
    <OrgLogoIcon className="text-primary-text" />
  </span>
);

const HomeLink = () => {
  const { organization } = useSession();

  return (
    <CoreTabTooltip label={organization.name}>
      <Link
        to={paths.home}
        aria-label={organization.name}
        className={cn(buttonVariants({ size: 'icon', variant: 'nav' }), 'relative shrink-0')}
      >
        <OrganizationMark />
      </Link>
    </CoreTabTooltip>
  );
};

/** The organisation's mark: home, or for a member of several here, the menu to open another. */
export const CoreTabOrganizations = () => {
  // Without the list (off, or it failed) the mark is the way home it always was.
  // It goes with the top bar, so whoever signs in next on this page gets their own.
  const { data, isError } = useQuery(
    orpc.auth.organizations.queryOptions({ input: {}, staleTime: Infinity, gcTime: 0 }),
  );

  if (isError || !data || data.data.length < 2) return <HomeLink />;

  return (
    <Suspense fallback={<HomeLink />}>
      <OrganizationMenu organizations={data.data}>
        <OrganizationMark />
      </OrganizationMenu>
    </Suspense>
  );
};
