import { compactList } from '@/operation/utils/cursorList';
import { GET_TASKS } from '@/task/graphql/queries/getTasks';
import { GET_TRIAGES } from '@/triage/graphql/queries/getTriages';
import { useQuery } from '@apollo/client';
import { IconChecklist, IconUnlink } from '@tabler/icons-react';
import { AlertDialog, Button, Spinner } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { TaskItemRow, TriageRow } from '~/widgets/rows/TaskRow';
import {
  ContactWidgetSection,
  IContactWidgetProps,
  usePermissionCheck,
  useSidePanel,
} from 'ui-modules';
import {
  CONTACT_TASK_RECORDS_LIMIT,
  TASK_CONNECTION_CONTENT_TYPE,
} from './taskContactConnection';
import { useUnlinkTaskContact } from './useUnlinkTaskContact';

export const TasksContactSection = ({
  contentType,
  contentId,
  access,
}: Omit<IContactWidgetProps, 'module'>) => {
  const { t } = useTranslation('operation');
  const { openNewRecord } = useSidePanel();
  const { hasActionPermission } = usePermissionCheck();
  const canUnlink = access !== 'read' && hasActionPermission('taskUpdate');
  const contactField =
    contentType === 'core:company' ? 'companyId' : 'customerId';
  const contacts = { [contactField]: contentId };
  const { pendingTaskId, unlink } = useUnlinkTaskContact(
    contactField,
    contentId,
  );
  const tasksQuery = useQuery(GET_TASKS, {
    variables: { filter: { ...contacts, limit: CONTACT_TASK_RECORDS_LIMIT } },
  });
  const triagesQuery = useQuery(GET_TRIAGES, {
    variables: { filter: { ...contacts, limit: CONTACT_TASK_RECORDS_LIMIT } },
  });

  const triages = compactList(triagesQuery.data?.operationGetTriageList?.list);
  const tasks = compactList(tasksQuery.data?.getTasks?.list);
  const triagesById = new Map(triages.map((triage) => [triage._id, triage]));
  const tasksById = new Map(tasks.map((task) => [task._id, task]));

  return (
    <ContactWidgetSection
      icon={IconChecklist}
      label={t('tasks-and-triages', 'Tasks & triages')}
      ids={[...triagesById.keys(), ...tasksById.keys()]}
      loading={tasksQuery.loading || triagesQuery.loading}
      createLabel={t('connect-task', 'Connect task')}
      onCreate={() =>
        openNewRecord(
          TASK_CONNECTION_CONTENT_TYPE,
          { contentType, contentId },
          { stack: true },
        )
      }
      renderItem={(id) => {
        const triage = triagesById.get(id);
        const task = tasksById.get(id);

        if (triage) {
          return <TriageRow triage={triage} />;
        }

        if (!task) return null;
        if (!canUnlink) return <TaskItemRow task={task} />;
        const label =
          contactField === 'companyId'
            ? t(
                'unlink-task-from-company',
                'Unlink {{name}} from this company',
                { name: task.name },
              )
            : t(
                'unlink-task-from-customer',
                'Unlink {{name}} from this customer',
                { name: task.name },
              );
        return (
          <div className="flex items-center gap-1">
            <TaskItemRow task={task} />
            <AlertDialog key={`${contentType}/${contentId}`}>
              <AlertDialog.Trigger asChild>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="size-7 shrink-0 text-muted-foreground"
                  aria-label={label}
                  title={label}
                  disabled={pendingTaskId !== null}
                >
                  {pendingTaskId === id ? <Spinner /> : <IconUnlink />}
                </Button>
              </AlertDialog.Trigger>
              <AlertDialog.Content>
                <AlertDialog.Header>
                  <AlertDialog.Title>{label}</AlertDialog.Title>
                  <AlertDialog.Description>
                    {t(
                      'unlink-task-description',
                      'The task will stay in Tasks. You can connect it to this contact again.',
                    )}
                  </AlertDialog.Description>
                </AlertDialog.Header>
                <AlertDialog.Footer>
                  <AlertDialog.Cancel>
                    {t('cancel', 'Cancel')}
                  </AlertDialog.Cancel>
                  <AlertDialog.Action onClick={() => void unlink(id)}>
                    {t('unlink', 'Unlink')}
                  </AlertDialog.Action>
                </AlertDialog.Footer>
              </AlertDialog.Content>
            </AlertDialog>
          </div>
        );
      }}
    />
  );
};
