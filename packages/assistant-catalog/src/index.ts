import {
  BASIC_FUNCTIONS,
  ButtonApi,
  CardApi,
  CheckBoxApi,
  ChoicePickerApi as BasicChoicePickerApi,
  ColumnApi,
  DateTimeInputApi,
  DividerApi,
  IconApi as BasicIconApi,
  ListApi,
  ModalApi,
  RowApi,
  SliderApi,
  TabsApi,
  TextApi,
  TextFieldApi as BasicTextFieldApi,
} from '@a2ui/web_core/catalogs/basic/v1';
import { spec } from '@a2ui/web_core/catalog';
import {
  Catalog,
  CommonSchemas,
  type ComponentApi,
  createFunctionImplementation,
} from '@a2ui/web_core/v1_0';
import { z } from 'zod';
import { AskApi, FileDropApi, OPTION_ICONS, PLAN_STATUSES, PlanApi } from './asking';
import {
  AgentCardApi,
  BadgeApi,
  CalloutApi,
  ChartApi,
  CONNECT_KINDS,
  ConnectApi,
  FlowApi,
  MemberPickerApi,
  RECORD_KINDS,
  RecordPickerApi,
  StatApi,
  SuggestionsApi,
  TableApi,
  VIDEO_ASPECTS,
  VideoApi,
} from './components';

export const BASIC_ICONS = [
  'accountCircle',
  'add',
  'arrowBack',
  'arrowForward',
  'attachFile',
  'calendarToday',
  'call',
  'camera',
  'check',
  'close',
  'delete',
  'download',
  'edit',
  'event',
  'error',
  'fastForward',
  'favorite',
  'favoriteOff',
  'folder',
  'help',
  'home',
  'info',
  'locationOn',
  'lock',
  'lockOpen',
  'mail',
  'menu',
  'moreVert',
  'moreHoriz',
  'notificationsOff',
  'notifications',
  'pause',
  'payment',
  'person',
  'phone',
  'photo',
  'play',
  'print',
  'refresh',
  'rewind',
  'search',
  'send',
  'settings',
  'share',
  'shoppingCart',
  'skipNext',
  'skipPrevious',
  'star',
  'starHalf',
  'starOff',
  'stop',
  'upload',
  'visibility',
  'visibilityOff',
  'volumeDown',
  'volumeMute',
  'volumeOff',
  'volumeUp',
  'warning',
] as const;

const IconApi = {
  name: BasicIconApi.name,
  schema: BasicIconApi.schema.extend({
    name: z.enum(BASIC_ICONS).describe('The named icon to display.'),
  }),
};

const TextFieldApi = {
  name: BasicTextFieldApi.name,
  schema: spec(
    BasicTextFieldApi.schema.extend({
      variant: z
        .enum(['longText', 'number', 'shortText'])
        .optional()
        .describe('The type of input field to display. Never ask for a password, key or token.'),
    }),
    { mixins: ['Checkable'] },
  ),
};

const ChoicePickerApi = {
  name: BasicChoicePickerApi.name,
  schema: spec(
    BasicChoicePickerApi.schema.extend({
      options: z
        .array(
          spec(
            z.object({
              label: CommonSchemas.DynamicString.describe(
                'REF:#/$defs/DynamicString|The text to display for this option.',
              ),
              value: z.string().describe('The stable value associated with this option.'),
              icon: z
                .string()
                .max(40)
                .optional()
                .describe(
                  `For displayStyle "cards": the icon that fits the option (prefer: ${OPTION_ICONS.join(', ')}).`,
                ),
              hint: z
                .string()
                .max(80)
                .optional()
                .describe(
                  'For displayStyle "cards": what the option covers, in two to five words.',
                ),
            }),
            { closure: 'additionalProperties' },
          ),
        )
        .describe('The list of available options to choose from.'),
      displayStyle: z
        .enum(['checkbox', 'chips', 'cards'])
        .optional()
        .describe(
          'cards for two to six options worth an icon and a hint, such as setup focuses; chips for short values, such as sizes or dates; checkbox for a long plain list.',
        ),
      other: z
        .boolean()
        .optional()
        .describe(
          'true adds a last choice where the member writes their own answer; their text joins the value.',
        ),
    }),
    { mixins: ['Checkable'] },
  ),
};

export {
  OPTION_ICONS,
  AskApi,
  FileDropApi,
  PlanApi,
  PLAN_STATUSES,
  RECORD_KINDS,
  CONNECT_KINDS,
  AgentCardApi,
  BadgeApi,
  CalloutApi,
  ChartApi,
  ConnectApi,
  FlowApi,
  MemberPickerApi,
  RecordPickerApi,
  StatApi,
  SuggestionsApi,
  TableApi,
  VIDEO_ASPECTS,
  VideoApi,
  ButtonApi,
  CardApi,
  CheckBoxApi,
  ChoicePickerApi,
  ColumnApi,
  DateTimeInputApi,
  DividerApi,
  IconApi,
  ListApi,
  ModalApi,
  RowApi,
  SliderApi,
  TabsApi,
  TextApi,
  TextFieldApi,
};

export const ASSISTANT_CATALOG_ID = 'https://erxes.io/a2ui/catalogs/assistant/v1.json';

export const ASSISTANT_PROTOCOL = '1.0';

export const ASSISTANT_COMPONENT_APIS: ComponentApi[] = [
  TextApi,
  RowApi,
  ColumnApi,
  ListApi,
  CardApi,
  TabsApi,
  DividerApi,
  IconApi,
  ModalApi,
  ButtonApi,
  TextFieldApi,
  CheckBoxApi,
  ChoicePickerApi,
  DateTimeInputApi,
  SliderApi,
  StatApi,
  BadgeApi,
  TableApi,
  ChartApi,
  MemberPickerApi,
  RecordPickerApi,
  CalloutApi,
  FlowApi,
  SuggestionsApi,
  ConnectApi,
  AskApi,
  PlanApi,
  FileDropApi,
  AgentCardApi,
  VideoApi,
];

const INSTRUCTIONS = `Lay a surface out with Column and Row; put related content in a Card.

Chat word budget: aim for 1–10 simple words by default and never exceed 100 visible words total (prose outside <a2ui> plus visible words rendered inside A2UI components; A2UI component syntax does not count). Let Stats, Charts, short Tables, Badges, Flows, Videos and controls carry structure with 1–3 word labels and compact values. Never write prose paragraphs, bullet essays, source disclaimers, or instructions telling the member how to tap buttons or chips. If the member genuinely needs a report or document over 100 words, deliver it with createArtifact and still reply in 1–10 simple words (max 100).

Text renders Markdown. A record reference such as [[ref:k2Xp9aQ0vB7LmN4rT]] inside a Text or a Table cell shows as a live link with the record's current name, so write the reference in place of the name.

Use Stat for headline numbers, Table for records or figures in columns, Chart for a trend or a split, Badge for a status, Icon for compact visual anchors, Slider for bounded numeric ranges, Modal for optional detail views behind a trigger button, and Video to play a video created by renderVideo (pass its viewPath). Use Flow to show an automation, workflow or plan as steps, Callout for something missing or blocking (with a Button that fixes it when you can), RecordPicker or MemberPicker when the answer is a record or a team member, and an AgentCard for each AI employee you hire, schedule or hand work to.

Put a question to the member in an Ask, never a Card: its inputs go in its child and its Buttons in action and skip, so the Buttons are not part of the child. A ChoicePicker with displayStyle "cards" gives each option an icon and a short hint, and other=true lets the member write their own answer. Show the steps of a longer task you take with the member in a Plan.

An input keeps what the member enters at the data path it is bound to. Initialise every bound path. A Button's Event(name, context) sends the click to you as the member's next message, with the context's values read at that moment: pass each input's path in the context. The member sees those values under their message, so give options values they can read, such as "sms" or "this_quarter". openPage(path) opens a workspace page instead.

To join text with a bound value, use formatString("Hello \${/user/name}"); there are no operators such as +.

Give a validation check its own message; do not add a Text for the error.

Never collect a password, API key or token with a TextField: what the member types there reaches you. Use Connect, which saves it to the vault without you seeing it.`;

const UNWANTED = new Set(['openUrl']);

const OPEN_PAGE = {
  name: 'openPage',
  returnType: 'void',
  requiresUserActivation: true,
  description:
    'Opens a page of the workspace in the app, such as a list page. Takes a path that starts with "/" and that a [Page context] line or a tool gave you; never guess one. To open a record, write its reference in a Text instead.',
  schema: z.object({
    path: z
      .string()
      .regex(/^\/(?!\/)[^\s]*$/)
      .describe('The workspace path, such as "/contacts/customers".'),
  }),
} as const;

export const assistantCatalog = <T extends ComponentApi>(
  components: readonly T[],
  openPage: (path: string) => void,
): Catalog<T> =>
  new Catalog<T>(
    ASSISTANT_CATALOG_ID,
    ASSISTANT_PROTOCOL,
    components,
    [
      ...BASIC_FUNCTIONS.filter(({ name }) => !UNWANTED.has(name)),
      createFunctionImplementation(OPEN_PAGE, ({ path }) => openPage(path)),
    ],
    { instructions: INSTRUCTIONS, declaredProtocolVersion: ASSISTANT_PROTOCOL },
  );
