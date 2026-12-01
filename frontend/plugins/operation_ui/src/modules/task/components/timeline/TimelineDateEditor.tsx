import { useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { IconCalendar } from '@tabler/icons-react';
import { Button, Form, Popover } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { DateSelectTask } from '@/task/components/task-selects/DateSelectTask';
import type { ITask } from '@/task/types';
import {
  isScheduleOrdered,
  parseScheduleDate,
  sameScheduleDates,
  type ScheduleDates,
  type TimelineDates,
} from './timelineDates';

const dateSchema = z
  .object({ startDate: z.date().optional(), targetDate: z.date().optional() })
  .refine(
    ({ startDate, targetDate }) => isScheduleOrdered(startDate, targetDate),
    {
      path: ['targetDate'],
      message:
        'The due date and time must be on or after the start date and time.',
    },
  );

export interface TimelineDateEditorProps {
  task: ITask;
  disabled: boolean;
  save: (task: ITask, dates: ScheduleDates) => Promise<boolean>;
}

export const TimelineDateEditor = ({
  task,
  disabled,
  save,
}: TimelineDateEditorProps) => {
  const { t } = useTranslation('operation');
  const [open, setOpen] = useState(false);
  const form = useForm<z.infer<typeof dateSchema>>({
    resolver: zodResolver(dateSchema),
  });
  const openedDates = useRef<TimelineDates>({});
  const resetDates = () => {
    openedDates.current = {
      startDate: task.startDate,
      targetDate: task.targetDate,
    };
    form.reset({
      startDate: parseScheduleDate(task.startDate),
      targetDate: parseScheduleDate(task.targetDate),
    });
  };
  return (
    <Popover
      open={open}
      onOpenChange={(value) => {
        if (form.formState.isSubmitting) return;
        if (value) resetDates();
        setOpen(value);
      }}
    >
      <Popover.Trigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="size-7 shrink-0"
          disabled={disabled}
          aria-label={t('timeline-edit-task-dates', {
            defaultValue: 'Edit dates for {{name}}',
            name: task.name,
          })}
        >
          <IconCalendar className="size-4" />
        </Button>
      </Popover.Trigger>
      <Popover.Content className="w-72" align="start">
        <Form {...form}>
          <form
            className="space-y-3"
            onSubmit={form.handleSubmit(async (values) => {
              if (!sameScheduleDates(task, openedDates.current)) {
                resetDates();
                form.setError('root', {
                  message: t('timeline-dates-changed', {
                    defaultValue:
                      'These dates changed while you were editing. Review the updated dates and apply your changes again.',
                  }),
                });
                return;
              }
              const saved = await save(task, {
                startDate: values.startDate?.toISOString() ?? null,
                targetDate: values.targetDate?.toISOString() ?? null,
              });
              if (saved) setOpen(false);
            })}
          >
            <p className="truncate text-sm font-medium">{task.name}</p>
            {form.formState.errors.root && (
              <p role="alert" className="text-xs text-destructive">
                {form.formState.errors.root.message}
              </p>
            )}
            <fieldset
              disabled={disabled || form.formState.isSubmitting}
              className="space-y-3"
            >
              <Form.Field
                control={form.control}
                name="startDate"
                render={({ field }) => (
                  <Form.Item>
                    <Form.Label>{t('start-date')}</Form.Label>
                    <Form.Control>
                      <DateSelectTask.FormItem
                        value={field.value}
                        onValueChange={field.onChange}
                      />
                    </Form.Control>
                    <Form.Message />
                  </Form.Item>
                )}
              />
              <Form.Field
                control={form.control}
                name="targetDate"
                render={({ field }) => (
                  <Form.Item>
                    <Form.Label>{t('due-date')}</Form.Label>
                    <Form.Control>
                      <DateSelectTask.FormItem
                        value={field.value}
                        onValueChange={field.onChange}
                      />
                    </Form.Control>
                    <Form.Message />
                  </Form.Item>
                )}
              />
              <div className="flex justify-between gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    form.setValue('startDate', undefined);
                    form.setValue('targetDate', undefined);
                  }}
                >
                  {t('timeline-unschedule', { defaultValue: 'Clear dates' })}
                </Button>
                <Button type="submit" size="sm">
                  {t('save')}
                </Button>
              </div>
            </fieldset>
          </form>
        </Form>
      </Popover.Content>
    </Popover>
  );
};
