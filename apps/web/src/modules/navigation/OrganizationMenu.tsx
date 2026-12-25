import { messageOf, orpc } from '@erxes/core-contract/client';
import { useMutation } from '@tanstack/react-query';
import { Button, DropdownMenu, useToast } from 'erxes-ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { paths } from '~/lib/paths';
import { useSession } from '~/modules/auth/session';
import { useCoreTabSide } from './coreTabSide';
import { CoreTabTooltip } from './CoreTabTooltip';

/** Home, and the member's organisations on this server: picking one opens it, signed in. */
export const OrganizationMenu = ({
  organizations,
  children,
}: {
  organizations: { id: string; name: string }[];
  children: ReactNode;
}) => {
  const { organization } = useSession();
  const { t } = useTranslation('organization');
  const { toast } = useToast();
  const side = useCoreTabSide();

  const switchTo = useMutation(
    orpc.auth.switchOrganization.mutationOptions({
      onSuccess: ({ url }) => window.location.assign(url),
      onError: (error) =>
        toast({
          variant: 'destructive',
          title: t('switch-failed'),
          description: messageOf(error),
        }),
    }),
  );

  return (
    <DropdownMenu>
      <CoreTabTooltip label={organization.name}>
        <DropdownMenu.Trigger
          render={
            <Button
              aria-label={t('switch-organization')}
              className="relative shrink-0"
              size="icon"
              variant="nav"
            />
          }
        >
          {children}
        </DropdownMenu.Trigger>
      </CoreTabTooltip>
      <DropdownMenu.Content align="start" className="w-56 min-w-56!" side={side} sideOffset={8}>
        <DropdownMenu.LinkItem render={<Link to={paths.home} />}>{t('home')}</DropdownMenu.LinkItem>
        <DropdownMenu.Separator />
        <DropdownMenu.RadioGroup
          value={organization.id}
          onValueChange={(organizationId: string) => switchTo.mutate({ organizationId })}
        >
          {organizations.map(({ id, name }) => (
            <DropdownMenu.RadioItem key={id} value={id} disabled={switchTo.isPending}>
              <span className="truncate">{name}</span>
            </DropdownMenu.RadioItem>
          ))}
        </DropdownMenu.RadioGroup>
      </DropdownMenu.Content>
    </DropdownMenu>
  );
};
