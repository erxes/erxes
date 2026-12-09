import { CommonSchemas } from '@a2ui/web_core/v1_0';
import { z } from 'zod';

export const OPTION_ICONS = [
  'users',
  'user-plus',
  'building',
  'store',
  'package',
  'cart',
  'receipt',
  'cash',
  'card',
  'chart',
  'mail',
  'message',
  'phone',
  'megaphone',
  'send',
  'bolt',
  'robot',
  'sparkles',
  'calendar',
  'clock',
  'import',
  'tag',
  'star',
  'heart',
  'briefcase',
  'headset',
  'ticket',
  'truck',
  'world',
  'plug',
  'settings',
  'school',
] as const;

export const AskApi = {
  name: 'Ask',
  schema: z
    .object({
      title: CommonSchemas.DynamicString.describe(
        'The question in one short line, such as "What should we set up first?".',
      ),
      child: CommonSchemas.ComponentId.describe(
        'REF:#/$defs/ComponentId|The id of the one input that answers it, or of a Column of up to three inputs and Callouts.',
      ),
      action: CommonSchemas.ComponentId.describe(
        "REF:#/$defs/ComponentId|The id of the primary Button whose Event carries every input's path.",
      ),
      step: z
        .number()
        .int()
        .min(1)
        .max(8)
        .optional()
        .describe("This question's place in a short series, from 1."),
      steps: z
        .number()
        .int()
        .min(2)
        .max(8)
        .optional()
        .describe('How many questions the series has, when you ask more than one in turn.'),
      skip: CommonSchemas.ComponentId.describe(
        'REF:#/$defs/ComponentId|The id of a borderless Button that goes on without an answer, such as "Skip".',
      ).optional(),
    })
    .describe(
      'A question to the member: the title, its inputs, and the buttons in a footer. When its only input is a single-choice ChoicePicker, a pick sends the answer at once and the primary Button stays hidden. Once answered it folds to one line.',
    ),
};

export const PLAN_STATUSES = ['done', 'current', 'todo'] as const;

const PlanStep = z.object({
  title: z.string().max(40).describe('The step in two to four words, such as "Inbox channels".'),
  status: z
    .enum(PLAN_STATUSES)
    .describe('done once built, current for the one being asked or built now, todo for the rest.'),
  note: z
    .string()
    .max(40)
    .optional()
    .describe(
      'For a done step: what the member chose, in a few words, such as "Email, Messenger".',
    ),
});

export const PlanApi = {
  name: 'Plan',
  schema: z
    .object({
      steps: z.array(PlanStep).min(2).max(8).describe('Every step of the plan, in order.'),
    })
    .describe(
      'A plan of steps you will take with the member, each with its status. Write it again whenever a status changes.',
    ),
};

export const FileDropApi = {
  name: 'FileDrop',
  schema: z
    .object({
      label: CommonSchemas.DynamicString.describe(
        'What to drop, in a few words, such as "Your customer list".',
      ).optional(),
    })
    .describe(
      'A drop zone for files the member sends you with the next Button press, such as a customer list to import. Put it in an Ask.',
    ),
};
