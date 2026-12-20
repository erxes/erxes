import type { StockLocation } from '@erxes/core-contract';
import { isApiError, messageOf, orpc } from '@erxes/core-contract/client';
import {
  IconArchive,
  IconBuildingWarehouse,
  IconDots,
  IconEdit,
  IconPlus,
  IconRestore,
} from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AppBreadcrumb,
  Badge,
  Button,
  DropdownMenu,
  Empty,
  Label,
  PageContainer,
  PageHeader,
  ScrollArea,
  Switch,
  useToast,
} from 'erxes-ui';
import { useId, useState } from 'react';
import { QueryState } from '~/components/QueryState';
import { paths } from '~/lib/paths';
import { useCanManageProducts } from '../useProducts';
import { useStockT } from './i18n';
import { type LocationDialogTarget, StockLocationDialog } from './StockLocationDialog';
import { samePlace, usePlaceName } from './useStock';

/** Archives an empty location or restores one; a location holding stock says so. */
const useLocationStatus = () => {
  const t = useStockT();
  const { toast } = useToast();
  const client = useQueryClient();
  const onSuccess = () => void client.invalidateQueries({ queryKey: orpc.stockLocations.key() });

  const onError = (error: Error) =>
    toast({
      variant: 'destructive',
      title: t('locations.archive-failed'),
      description: isApiError(error, 'LOCATION_IN_USE')
        ? t('locations.in-use', { count: error.data.count })
        : messageOf(error),
    });

  const archive = useMutation(orpc.stockLocations.archive.mutationOptions({ onSuccess, onError }));

  const restore = useMutation(
    orpc.stockLocations.restore.mutationOptions({
      onSuccess,
      onError: (error) =>
        toast({
          variant: 'destructive',
          title: t('locations.save-failed'),
          description: messageOf(error),
        }),
    }),
  );

  return (location: StockLocation) =>
    location.archivedAt ? restore.mutate({ id: location.id }) : archive.mutate({ id: location.id });
};

const LocationRow = ({
  location,
  manage,
  onEdit,
}: {
  location: StockLocation;
  manage: boolean;
  onEdit: (location: StockLocation) => void;
}) => {
  const t = useStockT();
  const toggle = useLocationStatus();
  const archived = location.archivedAt !== null;

  return (
    <li className="flex h-10 items-center gap-2 px-3 text-sm hover:bg-muted/50">
      {location.code && (
        <span className="shrink-0 font-mono text-xs text-muted-foreground">{location.code}</span>
      )}
      <span className="min-w-0 flex-1 truncate">{location.name}</span>
      {archived && <Badge variant="secondary">{t('locations.archived')}</Badge>}
      {manage && (
        <DropdownMenu>
          <DropdownMenu.Trigger
            render={<Button variant="ghost" size="icon" aria-label={t('locations.actions')} />}
          >
            <IconDots />
          </DropdownMenu.Trigger>
          <DropdownMenu.Content align="end">
            <DropdownMenu.Item onClick={() => onEdit(location)}>
              <IconEdit /> {t('locations.edit')}
            </DropdownMenu.Item>
            <DropdownMenu.Item onClick={() => toggle(location)}>
              {archived ? <IconRestore /> : <IconArchive />}
              {archived ? t('locations.restore') : t('locations.archive')}
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu>
      )}
    </li>
  );
};

/** The locations by place, in the order core lists them (places together, then by name). */
const byPlace = (locations: StockLocation[]) =>
  locations.reduce<StockLocation[][]>((groups, location) => {
    const last = groups.at(-1);

    if (last?.[0] && samePlace(last[0], location)) last.push(location);
    else groups.push([location]);

    return groups;
  }, []);

const NoLocations = ({ manage, onAdd }: { manage: boolean; onAdd: () => void }) => {
  const t = useStockT();

  return (
    <Empty>
      <Empty.Header>
        <Empty.Media variant="icon">
          <IconBuildingWarehouse />
        </Empty.Media>
        <Empty.Title>{t('locations.empty-title')}</Empty.Title>
        <Empty.Description>
          {manage ? t('locations.empty-description') : t('locations.empty-ask')}
        </Empty.Description>
      </Empty.Header>
      {manage && (
        <Empty.Content>
          <Button onClick={onAdd}>
            <IconPlus />
            {t('locations.add')}
          </Button>
        </Empty.Content>
      )}
    </Empty>
  );
};

/**
 * Products › Settings › Stock locations: the shelves, bins and rooms in each branch and
 * department. Every member sees them; products.manage adds, changes and archives them.
 */
export const StockLocationsPage = () => {
  const t = useStockT();
  const manage = useCanManageProducts();
  const placeName = usePlaceName();
  const archivedId = useId();
  const [showArchived, setShowArchived] = useState(false);
  const [target, setTarget] = useState<LocationDialogTarget | null>(null);

  const locations = useQuery(
    orpc.stockLocations.list.queryOptions({ input: { archived: showArchived } }),
  );

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb
            items={[
              {
                label: t('locations.title'),
                to: paths.products.stockLocations,
                icon: IconBuildingWarehouse,
              },
            ]}
          />
        </PageHeader.Start>
        <PageHeader.End>
          <div className="flex items-center gap-2">
            <Switch id={archivedId} checked={showArchived} onCheckedChange={setShowArchived} />
            <Label htmlFor={archivedId}>{t('locations.show-archived')}</Label>
          </div>
          {manage && (
            <Button onClick={() => setTarget({ mode: 'add' })}>
              <IconPlus />
              {t('locations.add')}
            </Button>
          )}
        </PageHeader.End>
      </PageHeader>
      <ScrollArea className="flex-auto">
        <QueryState
          query={locations}
          className="py-12"
          isEmpty={({ data }) => !data.length}
          empty={<NoLocations manage={manage} onAdd={() => setTarget({ mode: 'add' })} />}
        >
          {({ data }) => (
            <div className="m-3 flex flex-col gap-4">
              {byPlace(data).map((group) => (
                <section key={group[0]?.id} className="flex flex-col gap-1.5">
                  <h3 className="px-1 text-sm font-medium text-muted-foreground">
                    {group[0] && placeName(group[0])}
                  </h3>
                  <ul className="divide-y rounded-lg border">
                    {group.map((location) => (
                      <LocationRow
                        key={location.id}
                        location={location}
                        manage={manage}
                        onEdit={(edited) => setTarget({ mode: 'edit', location: edited })}
                      />
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </QueryState>
      </ScrollArea>
      <StockLocationDialog target={target} onClose={() => setTarget(null)} />
    </PageContainer>
  );
};
