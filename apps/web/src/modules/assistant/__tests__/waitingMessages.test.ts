import { expect, it } from 'vite-plus/test';
import { transcriptOf } from '../transcriptRows';

const wrote = (id: number, ...parts: Record<string, unknown>[]) => ({
  id,
  kind: 'assistant.user',
  data: parts,
});

const replied = (id: number, stopReason: string, ...content: Record<string, unknown>[]) => ({
  id,
  kind: 'pi.assistant',
  model: [{ role: 'assistant', content, stopReason }],
});

const text = (words: string) => ({ type: 'text', text: words });

it('ends the reply a member steered as done, and lists the messages still waiting', () => {
  const { messages, waiting } = transcriptOf({
    entries: [
      wrote(1, text('Plan the week')),
      replied(2, 'toolUse', { type: 'toolCall', id: 'c1', name: 'callApi', arguments: {} }),
      {
        id: 3,
        kind: 'pi.toolResult',
        model: [{ role: 'toolResult', toolCallId: 'c1', content: [text('{}')], isError: false }],
      },
      wrote(4, text('Only weekdays'), { type: 'data-steer' }),
      replied(5, 'stop', text('Weekdays only.')),
    ],
    docs: {
      'pi.inbox': {
        items: [
          { id: 7, mode: 'steer', entry: wrote(7, text('Skip Monday')) },
          { id: 8, mode: 'followUp', entry: wrote(8, text('Then send it')) },
          { id: 9, mode: 'write', content: [] },
        ],
      },
    },
  });

  expect(
    messages.flatMap((message) => (message.role === 'assistant' ? [message.outcome] : [])),
  ).toEqual(['done', 'done']);
  expect(waiting).toEqual([
    { id: 7, when: 'steer', parts: [text('Skip Monday')] },
    { id: 8, when: 'followUp', parts: [text('Then send it')] },
  ]);
});
