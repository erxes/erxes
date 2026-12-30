// The public API of erxes-ui. Plugin UIs import these names from the host through
// Module Federation, so removing one breaks them at runtime (see the plugin-contract skill).

export { Accordion } from './components/accordion';

export { AlertDialog } from './components/alert-dialog';

export { Alert } from './components/alert';

export { Avatar, type AvatarProps } from './components/avatar';

export { BackgroundGradientAnimation } from './components/background-gradient-animation';

export { Badge, type BadgeProps, badgeVariants } from './components/badge';

export { Breadcrumb } from './components/breadcrumb';

export { Button, type ButtonProps, buttonVariants } from './components/button';

export { type CalendarProps } from './components/calendar';

export { Card } from './components/card';

export { type ChartConfig } from './components/chart-config';

export { ChartContainer, ChartLegendContent, ChartTooltipContent } from './components/charts';

export { Checkbox } from './components/checkbox';

export { ChoiceboxGroup } from './components/choicebox-group';

export { Collapsible } from './components/collapsible';

export { ColorPicker } from './components/color-picker';

export { Combobox } from './components/combobox';

export { CommandBar } from './components/command-bar';

export { Command } from './components/command';

export { ContextMenu } from './components/context-menu';

export { CopyText } from './components/copy-text';

export { DatePicker } from './components/date-picker';

export { DateInput, TimeField } from './components/date-time-input';

export { Dialog } from './components/dialog';

export { DragHandle } from './components/drag-handle';

export { DropdownMenu } from './components/dropdown-menu';

export { Empty } from './components/empty';

export { useFieldControl } from './components/field-control';

export { Form } from './components/form';

export { mountedForms } from './components/form-fill';

export { HoverCard } from './components/hover-card';

export { IconTip } from './components/icon-tip';

export { InfoCard } from './components/info-card';

export { Input } from './components/input';

export { InputGroup } from './components/input-group';

export { Kbd } from './components/kbd';

export { Label } from './components/label';

export { Calendar, MultipleSelector, Resizable, Slider } from './components/on-demand';

export { type MultiSelectOption } from './components/multiselect';

export { Popover } from './components/popover';

export { RadioGroup } from './components/radio-group';

export { ScrollArea } from './components/scroll-area';

export { Select } from './components/select';

export { Separator } from './components/separator';

export { Sheet } from './components/sheet';

export { Sidebar } from './components/sidebar';

export { Skeleton, SkeletonArray } from './components/skeleton';

export { Spinner } from './components/spinner';

export { StringArrayInput } from './components/string-array';

export { Switch } from './components/switch';

export { Table } from './components/table';

export { TabButton, Tabs } from './components/tabs';

export { TextOverflowTooltip } from './components/text-overflow';

export { Textarea } from './components/textarea';

export { Toaster } from './components/toaster';

export { ToggleGroup } from './components/toggle-group';

export { Toggle } from './components/toggle';

export { Tooltip } from './components/tooltip';

export { Upload } from './components/upload';

export { useConfirm } from './hooks/use-confirm';

export { useItemKeys } from './hooks/use-item-keys';

export { type NextPage, useLoadOnScroll } from './hooks/use-load-on-scroll';

export { useMediaQuery } from './hooks/use-media-query';

export { usePageHotkey } from './hooks/use-page-hotkey';

export { useFocusFirstField } from './hooks/use-focus-first-field';

export {
  useSortAccessibility,
  useSortList,
  useSortRoleDescription,
} from './hooks/use-sort-accessibility';

export { toast, useToast } from './hooks/use-toast';

export { useUpload } from './hooks/use-upload';

export { cn } from './lib/utils';

export {
  displayNum,
  formatAmount,
  LANGUAGES,
  formatter,
  localTimeZone,
  toIsoDay,
  useFormat,
  zoneOffset,
} from './lib/format';

export type { NumberDigits } from './lib/format';

export { amountStep, formatMoney, fromAmountInput, toAmountInput, useMoney } from './lib/money';

export { fixNum } from './lib/numbers';

export { type CurrencyCode, isCurrencyCode } from './constants/currencyCode';

export { stored, storedFamily } from './lib/stored';

export { oneOf, textOf } from './lib/text';

export { Editor } from './modules/blocks/components/LazyEditor';

export { editorText } from './modules/blocks/utils/parseBlocks';

export { EmailDisplay } from './modules/display/components/EmailDisplay';

export { PhoneDisplay } from './modules/display/components/PhoneDisplay';

export { RelativeDateDisplay } from './modules/display/components/RelativeDateDisplay';

export { SexDisplay } from './modules/display/components/SexDisplay';

export { useSexLabels } from './constants/SexCodes';

export { Filter } from './modules/filter/components/Filter';

export { useFilterContext } from './modules/filter/hooks/useFilterContext';

export { parseDateRangeFromString } from './modules/filter/date-filter/parseDateRangeFromString';

export { PopoverScoped } from './modules/hotkey/components/PopoverScoped';

export { usePreviousHotkeyScope } from './modules/hotkey/hooks/usePreviousHotkeyScope';

export { useScopedHotkeys } from './modules/hotkey/hooks/useScopedHotkeys';

export { useSetHotkeyScope } from './modules/hotkey/hooks/useSetHotkeyScope';

export { IconComponent } from './modules/icons/components/IconComponent';

export { IconPicker } from './modules/icons/components/IconPicker';

export { IconsProvider } from './modules/icons/providers/IconsProvider';

export { EmailListField } from './modules/inputs/components/EmailField';

export { FullNameField, FullNameValue } from './modules/inputs/components/FullNameField';

export { PhoneField } from './modules/inputs/components/PhoneField';

export { SexField } from './modules/inputs/components/SexField';

export { CurrencyDisplay, CurrencyField, CurrencyFormatedDisplay } from './modules/inputs/currency';

export { AppLayout, AppLayoutFooterLink } from './modules/layout/components/AppLayout';

export { PageContainer, PageSubHeader } from './modules/layout/components/Page';

export { AppBreadcrumb, type Crumb } from './modules/layout/components/AppBreadcrumb';

export { PageHeader } from './modules/layout/components/PageHeader';

export {
  NavigationMenuGroup,
  NavigationMenuLinkItem,
} from './modules/navigation-menu/components/NavigationMenu';

export { ReportPageContainer, ReportTable } from './modules/report/Report';

export { EntityPicker } from './modules/pickers/EntityPicker';

export {
  type Member,
  type MemberQueries,
  meFirst,
  memberName,
  useMeId,
  useMembersById,
} from './modules/pickers/members';

export { MemberInline, SelectMember } from './modules/pickers/SelectMember';

export { AiMark, isAiMember } from './modules/pickers/AiMark';

export { BotBadge } from './modules/pickers/BotBadge';

export {
  LookupPicker,
  type Tag,
  type TagsQuery,
  useContactOptions,
  useMemberOptions,
  useProductOptions,
  useTagOptions,
} from './modules/pickers/LookupPicker';

export {
  type ProductChoice,
  type ProductQueries,
  type ProductRecord,
  type ProductSearchQueries,
  productTitle,
} from './modules/records/products';

export { DateField } from './modules/record-field/components/DateField';

export { NumberField } from './modules/record-field/components/NumberField';

export { TextField } from './modules/record-field/components/TextField';

export { PhoneInput } from './modules/record-field/meta-inputs/components/PhoneInput';

export { Board } from './modules/board/Board';

export { useBoardScroll } from './modules/board/useBoardScroll';

export type { BoardMove } from './modules/board/BoardRoot';

export { RecordList } from './modules/record-list/RecordList';

export type { RecordListGroup } from './modules/record-list/RecordListRoot';

export { RecordTable } from './modules/record-table/components/RecordTable';

export type {
  RecordTableColumnDef,
  TRecordTableSort,
} from './modules/record-table/components/RecordTableProvider';

export { RecordTableInlineCell } from './modules/record-table/components/RecordTableCellInline';

export { RecordTableTree, SelectTree } from './modules/tree/lazyTree';

export {
  BranchBadge,
  BranchesInline,
  CompaniesInline,
  CustomersInline,
  DepartmentBadge,
  DepartmentsInline,
  ProductsInline,
  SelectBranches,
  SelectCategory,
  SelectCompany,
  SelectCustomer,
  SelectDepartments,
  SelectProduct,
  SelectProductsBulk,
} from './modules/pickers/lazyPickers';

export { useUnits } from './modules/pickers/useUnits';

export { CustomerType } from './modules/pickers/customerType';

export type { UnitChoice, UnitQueries } from './modules/records/units';

export { EnumCursorDirection } from './modules/record-table/types/RecordTableCursorTypes';

export {
  DisplayMenu,
  type TListDisplay,
  type TListDisplayOption,
  useListDisplay,
} from './modules/list/DisplayMenu';

export {
  ListFilter,
  ListFilterEmpty,
  type TListFilterField,
  type TListFilterProps,
  useListFilterParams,
} from './modules/list/ListFilter';

export { listFilterQuery } from './modules/list/filter/listFilterQuery';

export {
  isRule,
  type TConditionField,
  type TConditionGroup,
  type TConditionLookups,
  type TConditionRule,
} from './modules/conditions/conditions';

export { ConditionsEditor } from './modules/conditions/LazyConditionsEditor';

export { FieldIcon as FieldTypeIcon } from './modules/conditions/fieldIcons';

export {
  ListViewsProvider,
  type TCheckedListType,
  type TListViews,
  type TPluginListType,
  type TViewTabsProps,
  useListViews,
  ViewBar,
} from './modules/list/ViewBar';

export { PanelDescriptionEditor } from './modules/record-panel/PanelDescriptionEditor';

export { PanelDescriptionField } from './modules/record-panel/PanelDescriptionField';

export { PanelField, PanelFieldTrigger } from './modules/record-panel/PanelField';

export {
  PanelFormColumns,
  PanelFormLayout,
  PanelFormMore,
  PanelFormRow,
} from './modules/record-panel/PanelForm';

export { PanelLabel } from './modules/record-panel/PanelLabel';

export { PanelSection } from './modules/record-panel/PanelSection';

export { PanelExpansionContext, usePanelExpanded } from './modules/record-panel/panelExpansion';

export {
  RecordActionForm,
  RecordFacts,
  RecordNextStep,
  type TRecordFact,
  type TRecordTone,
} from './modules/record-panel/RecordSummary';

export {
  CONNECTION_CONTENT_TYPE,
  ConnectionPicker,
  type ConnectionPickerProps,
  setConnectionPicker,
} from './modules/records/ConnectionPicker';

export { ContactLink } from './modules/records/ContactLink';

export {
  PrintProductLabels,
  type PrintProductLabelsProps,
  setPrintProductLabels,
} from './modules/records/PrintProductLabels';

export {
  ReceiptPrintSettings,
  type ReceiptPrintSettingsProps,
  setReceiptPrintSettings,
} from './modules/records/ReceiptPrintSettings';

export {
  IntegrationLogo,
  type IntegrationLogoProps,
  setIntegrationLogo,
} from './modules/records/IntegrationLogo';

export {
  ContactRelationInput,
  SelectContactContent,
  type TContactKind,
} from './modules/records/ContactPicker';

export {
  MEMBER_CONTENT_TYPE,
  type MemberCardProps,
  MemberLink,
  setMemberCard,
} from './modules/records/MemberLink';

export { RecordChip, RecordLink } from './modules/records/RecordChip';

export { Export, Import, setTransferButtons } from './modules/records/transfer';

export { Can, HostSessionProvider, useHostSession, usePermissionCheck } from './utils/session';

export {
  type CompanyContact,
  companyTitle,
  type ContactQueries,
  type ContactSearch,
  type ContactSearchQueries,
  type CustomerContact,
  customerTitle,
  type TContactContentType,
} from './modules/records/contacts';

export {
  RecordOpenerProvider,
  RecordPage,
  type RecordPageProps,
  type RecordPanelControls,
  RecordPanelProvider,
  type RecordRef,
  setRecordPage,
  useCurrentRecord,
  useOpenRecord,
  useRecordPanel,
} from './modules/records/openRecord';

export { ThemeOption, themeState } from './state/themeState';

export { SexCode } from './types/SexCode';

export {
  DASHBOARD_WIDGET_PREVIEWS,
  type IUIConfig,
  type TAssistantAgent,
  type TAssistantAgentCardProps,
  type TDashboardWidget,
  type TDashboardWidgetPreview,
  type TDraftExtensionHandle,
  type TDraftExtensionProps,
  type TDraftExtensionSave,
  type TIntegrationTab,
  type TIntegrationUI,
  type TOnboardingCard,
  type TPanelRecordType,
  type TPluginIntegration,
  type TPluginOnboarding,
  type TPluginReport,
  type TPluginReportProps,
  type TPluginSettingsPage,
  type TDataValue,
  type TFieldGroupLimit,
  type TRecordContacts,
  type TRecordContactsChange,
  type TRecordDataFields,
  type TRecordDraftProps,
  type TRecordExtension,
  type TRecordExtensionContacts,
  type TRecordExtensionProps,
  type TRecordSection,
  type TRecordSectionProps,
  type TRecordSlotProps,
  type TRecordTab,
  type TRelatedRecord,
  type TRelatedRecords,
  type TRelationTab,
  type TRelationTabProps,
} from './types/UIConfig';

export { isUndefinedOrNull } from './utils/IsUndefinedOrNull';

export { assistantAgentPath } from './utils/assistant-agent';

export { readImage } from './utils/core';

export { type FileStorageAdapter, setFileStorage } from './utils/file-storage';

export {
  formatPhoneNumber,
  loadPhoneFormatter,
  usePhoneFormatter,
} from './utils/format/formatPhoneNumber';

export { getPluginAssetsUrl } from './utils/getPluginAssetsUrl';

export { jsonOf } from './utils/json';

export {
  getPluginRuntime,
  pluginFetch,
  pluginJson,
  type PluginLiveMessage,
  type PluginRuntime,
  type PluginSession,
  setPluginRuntime,
  useLiveSignal,
} from './utils/plugin-runtime';

export { addPluginStyles } from './utils/plugin-styles';

export { printElement, printHtml } from './utils/print';

export {
  type DraftExtensionsProps,
  RecordCardExtensions,
  RecordExtensions,
  type RecordExtensionsProps,
  setDraftExtensions,
  setRecordCardExtensions,
  setRecordExtensions,
  useDraftExtensions,
} from './utils/record-extensions';

export {
  RecordTimeline,
  type RecordTimelineProps,
  setRecordTimeline,
} from './utils/record-timeline';
