import { AgentFilesView } from '~/modules/assistant/files/AgentFilesView';
import { FilePreviewLayout } from '~/modules/assistant/page/CanvasLayout';
import { useSidepanel } from '~/modules/assistant/sidepanel/sidepanelContext';
import { fileTab } from '~/modules/assistant/sidepanel/sidepanelTabModel';
import type { SavedAgent } from './savedAgent';

export const EmployeeFiles = ({ employee }: { employee: SavedAgent & { userId: string } }) => {
  const { show } = useSidepanel();

  return (
    <FilePreviewLayout>
      <AgentFilesView
        actsAs={employee.userId}
        agentName={employee.name}
        onOpen={(file) => show(fileTab(file, employee.userId))}
      />
    </FilePreviewLayout>
  );
};
