import type { Role } from '@erxes/core-contract';
import {
  IconChevronRight,
  IconLock,
  IconPlus,
  IconShieldHalf,
  IconSearch,
} from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { AppBreadcrumb, Button, InputGroup, PageContainer, PageHeader, ScrollArea } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { QueryState } from '~/components/QueryState';
import { orpc } from '@erxes/core-contract/client';
import { paths } from '~/lib/paths';
import { useCan } from '~/modules/auth/session';
import { RoleEditor } from './RoleEditor';
import { rolesQuery, useRoleText } from './useRoles';

const NEW_ROLE: Role = {
  key: '',
  name: '',
  description: null,
  permissions: [],
  grantablePermissions: [],
  builtin: false,
  editable: true,
  members: 0,
};

const grid =
  'grid grid-cols-[minmax(0,1fr)_18%_17%_23%_1rem] items-center gap-1 px-2 text-center sm:px-4';

const RoleSearch = ({ query, onQuery }: { query: string; onQuery: (value: string) => void }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'roles' });

  return (
    <InputGroup className="max-w-sm">
      <InputGroup.Addon>
        <IconSearch />
      </InputGroup.Addon>
      <InputGroup.Input
        type="search"
        aria-label={t('search-roles')}
        placeholder={t('search-roles')}
        value={query}
        onChange={(event) => onQuery(event.target.value)}
      />
    </InputGroup>
  );
};

const RoleList = ({ roles, onSelect }: { roles: Role[]; onSelect: (key: string) => void }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'roles' });
  const roleText = useRoleText();
  const can = useCan();
  const [query, setQuery] = useState('');

  const visible = roles
    .map(roleText)
    .filter((role) => role.name.toLowerCase().includes(query.trim().toLowerCase()));

  const count = (actions: string[]) => (actions.includes('*') ? t('filter-all') : actions.length);

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-xl font-semibold">{t('title')}</h1>
          <p className="text-sm text-muted-foreground">{t('intro')}</p>
        </div>
        {can('roles.manage') && (
          <Button onClick={() => onSelect('')}>
            <IconPlus />
            {t('create')}
          </Button>
        )}
      </div>
      {roles.length > 7 && <RoleSearch query={query} onQuery={setQuery} />}
      <div className="divide-y overflow-hidden rounded-lg border">
        <div className={grid + ' bg-muted/50 py-3 text-xs font-medium text-muted-foreground'}>
          <span className="text-left">{t('role')}</span>
          <span>{t('people')}</span>
          <span>{t('can-do')}</span>
          <span>{t('can-give')}</span>
        </div>
        {visible.map((role) => (
          <button
            type="button"
            className={
              grid +
              ' w-full py-4 text-sm tabular-nums hover:bg-muted/50 focus-visible:ring-inset focus-visible:ring-2'
            }
            key={role.key}
            onClick={() => onSelect(role.key)}
          >
            <span className="min-w-0 text-left">
              <span className="flex items-center gap-2 font-medium">
                <span className="wrap-anywhere">{role.name}</span>
                {!role.editable && (
                  <IconLock
                    className="size-3.5 shrink-0 text-muted-foreground"
                    aria-label={t('fixed')}
                  />
                )}
              </span>
              {role.description && (
                <span className="mt-1 hidden wrap-anywhere text-xs text-muted-foreground sm:block">
                  {role.description}
                </span>
              )}
            </span>
            <span>{role.members}</span>
            <span>{count(role.permissions)}</span>
            <span>{count(role.grantablePermissions)}</span>
            <IconChevronRight aria-hidden className="size-4 text-muted-foreground" />
          </button>
        ))}
        {!visible.length && (
          <p className="p-6 text-center text-sm text-muted-foreground">{t('no-roles-found')}</p>
        )}
      </div>
    </div>
  );
};

export const RolesSettingsPage = () => {
  const { t } = useTranslation('settings', { keyPrefix: 'roles' });
  const roles = useQuery(rolesQuery());
  const catalog = useQuery(orpc.roles.permissions.queryOptions());
  const [selected, setSelected] = useState<string | null>(null);
  const role = selected === '' ? NEW_ROLE : roles.data?.data.find((item) => item.key === selected);

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb
            items={[{ label: t('title'), to: paths.settings.roles, icon: IconShieldHalf }]}
          />
        </PageHeader.Start>
      </PageHeader>
      <ScrollArea className="min-h-0 flex-1" fitWidth key={selected ?? 'list'}>
        <div className="mx-auto w-full max-w-4xl px-3 pt-5 pb-6 sm:px-8 sm:pt-8">
          <QueryState query={roles}>
            {({ data }) =>
              role ? (
                <QueryState query={catalog}>
                  {(permissions) => (
                    <RoleEditor
                      role={role}
                      catalog={permissions.data}
                      onClose={() => setSelected(null)}
                      onSaved={setSelected}
                    />
                  )}
                </QueryState>
              ) : (
                <RoleList roles={data} onSelect={setSelected} />
              )
            }
          </QueryState>
        </div>
      </ScrollArea>
    </PageContainer>
  );
};
