import type { Automation } from '@erxes/core-contract';
import { useQuery } from '@tanstack/react-query';
import { PageContainer, Tabs, usePageHotkey } from 'erxes-ui';
import { useState } from 'react';
import { useHotkeys } from 'react-hotkeys-hook';
import { useParams } from 'react-router-dom';
import { QueryState } from '~/components/QueryState';
import { paths } from '~/lib/paths';
import { useLeaveWarning } from '~/lib/useLeaveWarning';
import { useCan, useSession } from '~/modules/auth/session';
import { AiWorkflowBuild } from './AiWorkflowBuild';
import { AutomationHeader } from './AutomationHeader';
import { AutomationInspector } from './AutomationInspector';
import { SettingsDialog } from './AutomationSettings';
import { automationQuery, type Catalog, catalogQuery } from './automationQueries';
import { BuilderContext } from './builder/BuilderContext';
import { FlowCanvas } from './builder/FlowCanvas';
import { findStep, insertStep, newStep, removeStep } from './builder/flowModel';
import { useBuilder } from './builder/useBuilder';
import { useTriggerText } from './builder/useStepText';
import { ProblemsPopover } from './ProblemsPopover';
import { RunsPanel } from './RunsPanel';
import type { Selection } from './StepInspector';
import { EditorTabBar } from './EditorTabBar';
import { useAutomationDraft, useAutomationMutations } from './useAutomationEditor';
import { useFlowGuard } from './useFlowGuard';

const isStep = (selection: Selection | null): selection is Selection =>
  selection !== null && selection !== 'trigger' && selection !== 'test';

/** The draft, what is selected, the save and start mutations, and the editor's keys. */
const useEditorState = (automation: Automation, editable: boolean, catalog: Catalog) => {
  const draft = useFlowGuard(useAutomationDraft(automation), catalog);
  const [picked, setSelected] = useState<Selection | null>('trigger');

  const selected = !isStep(picked) || findStep(draft.definition.steps, picked) ? picked : null;

  const [serverProblems, setServerProblems] = useState<string[]>([]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const mutations = useAutomationMutations(automation.id, setServerProblems);

  useLeaveWarning(draft.dirty, { kept: true });
  useHotkeys(
    'mod+s',
    () => {
      if (editable && draft.dirty && !mutations.save.isPending) mutations.save.mutate(draft.input);
    },
    { preventDefault: true, enableOnFormTags: true, enableOnContentEditable: true },
  );
  usePageHotkey('escape', () => setSelected(null));
  usePageHotkey('delete, backspace', () => {
    if (!editable || !isStep(selected)) return;

    draft.setSteps(removeStep(draft.definition.steps, selected));
    setSelected(null);
  });

  return {
    draft,
    selected,
    setSelected,
    serverProblems,
    mutations,
    settings: { open: settingsOpen, setOpen: setSettingsOpen },
  };
};

const BuildCanvas = ({
  built,
  draft,
  trigger,
  editable,
  selected,
  onSelect,
}: {
  built: ReturnType<typeof useBuilder>;
  draft: ReturnType<typeof useAutomationDraft>;
  trigger: ReturnType<typeof useTriggerText>;
  editable: boolean;
  selected: Selection | null;
  onSelect: (selection: Selection | null) => void;
}) => {
  const { definition } = draft;

  return (
    <FlowCanvas
      trigger={{ kind: definition.trigger.kind, ...trigger }}
      steps={definition.steps}
      actions={built.actions}
      selected={selected}
      problems={built.problems}
      disabled={!editable}
      onSelect={onSelect}
      onDeselect={() => onSelect(null)}
      onSteps={draft.setSteps}
      onAdd={(address, index, type, action) => {
        const step = newStep(type, built.actions, built.subject, action);

        draft.setSteps(insertStep(definition.steps, address, index, step));
        onSelect(step.id);
      }}
    />
  );
};

const BuildTab = ({
  automation,
  catalog,
  editor,
  built,
  editable,
  trigger,
}: {
  automation: Automation;
  catalog: Catalog;
  editor: ReturnType<typeof useEditorState>;
  built: ReturnType<typeof useBuilder>;
  editable: boolean;
  trigger: ReturnType<typeof useTriggerText>;
}) => {
  const { draft, selected, setSelected, mutations } = editor;
  const ai = automation.kind === 'ai';
  const panel = ai && selected !== 'test' ? null : selected;

  return (
    <Tabs.Content value="build" className="relative mt-0 flex min-h-0 flex-1">
      {ai ? (
        <AiWorkflowBuild
          automation={automation}
          catalog={catalog}
          draft={draft}
          mutations={mutations}
          built={built}
          editable={editable}
          triggerTitle={trigger.title}
        />
      ) : (
        <BuildCanvas
          built={built}
          draft={draft}
          trigger={trigger}
          editable={editable}
          selected={selected}
          onSelect={setSelected}
        />
      )}
      {panel && (
        <AutomationInspector
          automation={automation}
          draft={draft}
          mutations={mutations}
          catalog={catalog}
          built={built}
          editable={editable}
          selected={panel}
          onSelect={setSelected}
          trigger={trigger}
        />
      )}
    </Tabs.Content>
  );
};

const AutomationEditor = ({
  automation,
  catalog,
}: {
  automation: Automation;
  catalog: Catalog;
}) => {
  const editable = useCan()('automations.manage');
  const [tab, setTab] = useState('build');
  const editor = useEditorState(automation, editable, catalog);
  const { draft, setSelected, mutations } = editor;

  const openSelection = (next: Selection | null) => {
    if (next !== null) setTab('build');

    setSelected(next);
  };

  const { definition } = draft;
  const { timezone } = useSession().organization;
  const built = useBuilder(catalog, definition, automation.id);
  const problemCount = [...built.problems.values()].reduce((sum, list) => sum + list.length, 0);

  const trigger = useTriggerText(
    definition.trigger,
    catalog.triggers,
    built.fields,
    built.builder.subject,
    timezone,
  );

  return (
    <PageContainer>
      <AutomationHeader
        automation={automation}
        draft={draft}
        mutations={mutations}
        problemCount={problemCount}
        editable={editable}
        onTest={() => openSelection('test')}
        onSettings={() => editor.settings.setOpen(true)}
      />
      <BuilderContext.Provider value={built.builder}>
        <Tabs value={tab} onValueChange={setTab} className="flex min-h-0 flex-1 flex-col">
          <EditorTabBar automationId={automation.id} statsError={built.stats.error}>
            <ProblemsPopover
              steps={definition.steps}
              problems={built.problems}
              serverProblems={editor.serverProblems}
              onSelect={openSelection}
            />
          </EditorTabBar>
          <BuildTab
            automation={automation}
            catalog={catalog}
            editor={editor}
            built={built}
            editable={editable}
            trigger={trigger}
          />
          <Tabs.Content value="runs" className="mt-0 flex min-h-0 flex-1">
            <RunsPanel automationId={automation.id} />
          </Tabs.Content>
        </Tabs>
      </BuilderContext.Provider>
      <SettingsDialog
        open={editor.settings.open}
        onOpenChange={editor.settings.setOpen}
        draft={draft}
        editable={editable}
        built={built}
      />
    </PageContainer>
  );
};

/**
 * One automation: the flow canvas (trigger, steps, branches) with
 * a panel for whatever is selected or the test, and its runs. Saving an active automation
 * publishes a new version at once (runs in progress keep theirs).
 */
export const AutomationEditorPage = () => {
  const { id = '' } = useParams();
  const automation = useQuery(automationQuery(id));
  const catalog = useQuery(catalogQuery());

  return (
    <QueryState query={automation} gone={paths.automations.list} className="py-12">
      {(loaded) => (
        <QueryState query={catalog} className="py-12">
          {(triggersAndActions) => (
            <AutomationEditor automation={loaded} catalog={triggersAndActions} />
          )}
        </QueryState>
      )}
    </QueryState>
  );
};
