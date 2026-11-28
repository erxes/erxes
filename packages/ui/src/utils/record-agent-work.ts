import { hostComponent } from './host-component';

/** Which record `RecordAgentWork` shows: its timeline type and id. */
export type RecordAgentWorkProps = { type: string; id: string };

const agentWork = hostComponent<RecordAgentWorkProps>();

/** Registers core's agent panel; web calls it at startup and plugins don't. */
export const setRecordAgentWork = agentWork.set;

/** The org assistant's steps, question and result on a plugin record. */
export const RecordAgentWork = agentWork.Host;
