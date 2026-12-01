import { useTranslation } from 'react-i18next';
import { Button, Popover, PopoverScoped, Spinner, ToggleGroup } from 'erxes-ui';
import {
  IconAdjustmentsHorizontal,
  IconLayoutKanban,
  IconTable,
  IconTimeline,
} from '@tabler/icons-react';
import { useAtom } from 'jotai';
import { tasksViewAtom } from '@/task/states/tasksViewState';
import { lazy, Suspense, useState } from 'react';
import { TaskDetailLink } from '@/task/components/TaskDetailLink';
import { useParams } from 'react-router-dom';
import { useTaskView } from '@/task/hooks/useTaskView';

const TasksRecordTable = lazy(() =>
  import('@/task/components/TasksRecordTable').then((mod) => ({
    default: mod.TasksRecordTable,
  })),
);

const TasksBoard = lazy(() =>
  import('@/task/components/TasksBoard').then((mod) => ({
    default: mod.TasksBoard,
  })),
);

const TasksTimeline = lazy(() =>
  import('@/task/components/timeline/TasksTimeline').then((mod) => ({
    default: mod.TasksTimeline,
  })),
);

export const TasksViewControl = () => {
  const { t } = useTranslation('operation');
  const { teamId } = useParams();
  const [, setView] = useAtom(tasksViewAtom);
  const view = useTaskView();
  const [isOpen, setIsOpen] = useState(false);

  return (
    <PopoverScoped open={isOpen} onOpenChange={setIsOpen}>
      <Popover.Trigger asChild>
        <Button variant="ghost">
          <IconAdjustmentsHorizontal />
          {t('view')}
        </Button>
      </Popover.Trigger>
      <Popover.Content>
        <ToggleGroup
          type="single"
          defaultValue="list"
          className={`grid gap-2 ${teamId ? 'grid-cols-3' : 'grid-cols-2'}`}
          value={view}
          onValueChange={(value) => {
            if (value !== 'list' && value !== 'grid' && value !== 'timeline')
              return;
            setView(value);
            setIsOpen(false);
          }}
        >
          <ToggleGroup.Item value="list" asChild>
            <Button
              variant="secondary"
              size="lg"
              className="h-11 flex-col gap-0"
            >
              <IconTable className="size-5!" />
              <span className="text-xs font-normal">{t('list')}</span>
            </Button>
          </ToggleGroup.Item>
          {teamId && (
            <ToggleGroup.Item value="grid" asChild>
              <Button
                variant="secondary"
                size="lg"
                className="h-11 flex-col gap-0"
              >
                <IconLayoutKanban className="size-5!" />
                <span className="text-xs font-normal">{t('board')}</span>
              </Button>
            </ToggleGroup.Item>
          )}
          <ToggleGroup.Item value="timeline" asChild>
            <Button
              variant="secondary"
              size="lg"
              className="h-11 flex-col gap-0"
            >
              <IconTimeline className="size-5!" />
              <span className="text-xs font-normal">
                {t('timeline', { defaultValue: 'Timeline' })}
              </span>
            </Button>
          </ToggleGroup.Item>
        </ToggleGroup>
      </Popover.Content>
    </PopoverScoped>
  );
};

interface TasksViewProps {
  isCreatedView?: boolean;
}

export const TasksView = ({ isCreatedView = false }: TasksViewProps) => {
  const view = useTaskView();

  return (
    <Suspense
      fallback={
        <div className="flex flex-1 items-center justify-center">
          <Spinner />
        </div>
      }
    >
      {view === 'timeline' ? (
        <TasksTimeline isCreatedView={isCreatedView} />
      ) : view === 'list' ? (
        <TasksRecordTable isCreatedView={isCreatedView} />
      ) : (
        <TasksBoard />
      )}
      <TaskDetailLink />
    </Suspense>
  );
};
