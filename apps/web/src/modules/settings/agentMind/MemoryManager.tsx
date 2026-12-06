import type { AgentMemory } from '@erxes/core-contract/agentMemory';
import { IconBrain, IconInfoCircle, IconPlus, IconTrash } from '@tabler/icons-react';
import { Badge, Button, IconTip, Spinner, Switch, useConfirm } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MemoryDialog } from './MemoryDialog';
import { MemoryEmpty, MemoryList } from './MemoryList';
import type { MemoryStore } from './mindStores';

export const MindToggle = ({
  label,
  tip,
  checked,
  count,
  disabled,
  onChange,
}: {
  label: string;
  tip: string;
  checked: boolean;
  count?: number | undefined;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) => (
  <label className="flex items-center justify-between gap-4 rounded-lg border px-3 py-2 text-sm">
    <span className="flex items-center gap-2">
      <IconBrain className="size-4 text-muted-foreground" />
      {label}
      <IconTip label={tip}>
        <span className="text-muted-foreground">
          <IconInfoCircle aria-hidden className="size-4" />
        </span>
      </IconTip>
      {count ? <Badge variant="muted">{count}</Badge> : null}
    </span>
    <Switch checked={checked} disabled={disabled} onCheckedChange={onChange} />
  </label>
);

const OffStrip = ({ busy, onTurnOn }: { busy: boolean; onTurnOn: () => void }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'mind' });

  return (
    <div className="flex items-center justify-between gap-3 rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">
      {t('memory-off', 'Memory is off')}
      <Button size="sm" variant="outline" disabled={busy} onClick={onTurnOn}>
        {t('turn-on', 'Turn on')}
      </Button>
    </div>
  );
};

export const MemoryManager = ({
  store,
  label,
  tip,
}: {
  store: MemoryStore;
  label: string;
  tip: string;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'mind' });
  const { confirm } = useConfirm();
  const [editing, setEditing] = useState<AgentMemory | null>(null);
  const [adding, setAdding] = useState(false);
  const rows = store.rows ?? [];
  const on = store.enabled ?? true;

  const close = () => {
    setEditing(null);
    setAdding(false);
  };

  const confirmed = (message: string, run: () => void) =>
    void confirm({
      message,
      options: { okLabel: t('delete', 'Delete'), variants: { ok: 'destructive' } },
    }).then(run);

  return (
    <div className="flex flex-col gap-3">
      <MindToggle
        label={label}
        tip={tip}
        checked={on}
        count={rows.length}
        disabled={store.busy || store.enabled === undefined}
        onChange={store.setEnabled}
      />
      {!on && <OffStrip busy={store.busy} onTurnOn={() => store.setEnabled(true)} />}
      {(on || rows.length > 0) && (
        <div className="flex items-center justify-end gap-2">
          {rows.length > 0 && (
            <Button
              variant="ghost"
              tone="destructive"
              disabled={store.busy}
              onClick={() => confirmed(t('clear-confirm', 'Forget everything?'), store.clear)}
            >
              <IconTrash />
              {t('clear', 'Clear all')}
            </Button>
          )}
          <Button variant="outline" disabled={store.busy} onClick={() => setAdding(true)}>
            <IconPlus />
            {t('add', 'Add')}
          </Button>
        </div>
      )}
      {store.loading ? (
        <Spinner className="mx-auto my-6" />
      ) : rows.length ? (
        <MemoryList
          rows={rows}
          busy={store.busy}
          onEdit={setEditing}
          onRemove={(memory) =>
            confirmed(t('remove-confirm', 'Forget “{{key}}”?', { key: memory.key }), () =>
              store.remove(memory.id),
            )
          }
        />
      ) : (
        on && <MemoryEmpty busy={store.busy} onPick={(content) => store.save({ content })} />
      )}
      <MemoryDialog
        open={adding || editing !== null}
        memory={editing}
        busy={store.busy}
        onClose={close}
        onSave={(draft) => store.save(draft, close)}
      />
    </div>
  );
};
