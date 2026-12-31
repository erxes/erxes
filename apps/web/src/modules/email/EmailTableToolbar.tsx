import {
  IconColumnInsertLeft,
  IconColumnInsertRight,
  IconColumnRemove,
  IconRowInsertBottom,
  IconRowInsertTop,
  IconRowRemove,
  IconTableOff,
} from '@tabler/icons-react';
import {
  addColumnAfter,
  addColumnBefore,
  addRowAfter,
  addRowBefore,
  deleteColumn,
  deleteRow,
  deleteTable,
} from '@tiptap/pm/tables';
import type { Command } from '@tiptap/pm/state';
import { useCurrentEditor, useEditorState } from '@tiptap/react';
import { Button, IconTip } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { cellBackground, isRepeatedRow } from './emailTable';
import { TableBackground } from './TableBackground';

const useActions = () => {
  const { t } = useTranslation('broadcasts', { keyPrefix: 'table' });

  return [
    { label: t('row-above', 'Row above'), Icon: IconRowInsertTop, command: addRowBefore },
    { label: t('row-below', 'Row below'), Icon: IconRowInsertBottom, command: addRowAfter },
    { label: t('delete-row', 'Delete row'), Icon: IconRowRemove, command: deleteRow },
    {
      label: t('column-left', 'Column left'),
      Icon: IconColumnInsertLeft,
      command: addColumnBefore,
    },
    {
      label: t('column-right', 'Column right'),
      Icon: IconColumnInsertRight,
      command: addColumnAfter,
    },
    { label: t('delete-column', 'Delete column'), Icon: IconColumnRemove, command: deleteColumn },
    { label: t('delete', 'Delete table'), Icon: IconTableOff, command: deleteTable },
  ];
};

/** Rows, columns and backgrounds of the table the cursor is in; nothing outside one. */
export const EmailTableToolbar = () => {
  const { t } = useTranslation('broadcasts', { keyPrefix: 'table' });
  const { editor } = useCurrentEditor();
  const actions = useActions();

  const background = useEditorState({
    editor,
    selector: ({ editor: current }) => (current?.isEditable ? cellBackground(current.state) : null),
  });

  const repeated = useEditorState({
    editor,
    selector: ({ editor: current }) => current !== null && isRepeatedRow(current.state),
  });

  if (!editor || background === null) return null;

  const run = (command: Command) => {
    command(editor.state, editor.view.dispatch);
    editor.view.focus();
  };

  return (
    <div className="pointer-events-none sticky bottom-0 z-10 flex justify-center py-2">
      <div
        role="toolbar"
        aria-label={t('label', 'Table')}
        className="pointer-events-auto flex flex-wrap items-center gap-1 rounded-md border bg-background p-1 shadow-sm"
      >
        {actions.map(({ label, Icon, command }) => (
          <IconTip key={label} label={label}>
            <Button
              variant="ghost"
              size="icon"
              aria-label={label}
              // The editor keeps its selection, which the command reads.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => run(command)}
            >
              <Icon />
            </Button>
          </IconTip>
        ))}
        <TableBackground value={background} run={run} />
        {repeated && (
          <p className="w-full px-2 pb-1 text-center text-xs text-muted-foreground">
            {t('repeats', 'This row repeats for every item in the list')}
          </p>
        )}
      </div>
    </div>
  );
};
