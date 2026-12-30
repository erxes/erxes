import type { LeadRecordType } from '@erxes/core-contract';
import { useState } from 'react';
import { DisqualifyDialog } from './DisqualifyDialog';
import { LeadStageMenu, LeadStageTrigger } from './LeadStageBadge';
import { type LeadRecord, useLeadStages, useMoveLeads } from './useLeads';

/** A lead's stage under its name (click to move); nothing for customers. */
export const LeadStagePicker = ({
  recordType,
  record,
}: {
  recordType: LeadRecordType;
  record: LeadRecord;
}) => {
  const { stages, byId } = useLeadStages();
  const move = useMoveLeads();
  const [disqualifying, setDisqualifying] = useState<string | null>(null);

  if (record.state !== 'lead') return null;

  return (
    <>
      <LeadStageMenu
        stages={stages}
        value={record.leadStageId}
        onSelect={(next) =>
          next.kind === 'disqualified'
            ? setDisqualifying(next.id)
            : move.mutate({ recordType, ids: [record.id], stageId: next.id })
        }
      >
        <LeadStageTrigger stage={record.leadStageId ? byId.get(record.leadStageId) : null} />
      </LeadStageMenu>
      <DisqualifyDialog
        recordType={recordType}
        ids={[record.id]}
        stageId={disqualifying}
        onClose={() => setDisqualifying(null)}
      />
    </>
  );
};
