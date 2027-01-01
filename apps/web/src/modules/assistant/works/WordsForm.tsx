import { Button, Input } from 'erxes-ui';
import { type SubmitEvent, useState } from 'react';

/** A line to tell an AI employee something in the member's own words. */
export const WordsForm = ({
  label,
  send,
  busy,
  onSend,
}: {
  label: string;
  send: string;
  busy: boolean;
  onSend: (words: string) => void;
}) => {
  const [words, setWords] = useState('');
  const said = words.trim();

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (said) onSend(said);
  };

  return (
    <form onSubmit={submit} className="flex min-w-0 flex-1 items-center gap-1.5">
      <Input
        aria-label={label}
        placeholder={label}
        maxLength={2000}
        value={words}
        onChange={(event) => setWords(event.target.value)}
        className="min-w-0 flex-1"
      />
      {said && (
        <Button type="submit" disabled={busy}>
          {send}
        </Button>
      )}
    </form>
  );
};
