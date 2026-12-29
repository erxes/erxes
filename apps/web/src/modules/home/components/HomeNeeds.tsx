import { IconChevronDown } from '@tabler/icons-react';
import { cn } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AgentBloub, agentAppearance } from '~/modules/assistant/AgentBloub';
import { useCurrentWorks } from '~/modules/assistant/works/useGivenWorks';
import { HOME_NS } from '../i18n';
import { needsMember } from '../needsMember';
import { useEmployees } from '../useEmployees';
import { NeedsRow } from './HomeWorks';

const FACES = 3;

/** One pill while AI employees wait for the member, which opens what they wait with. */
export const HomeNeeds = () => {
  const { t } = useTranslation(HOME_NS);
  const [open, setOpen] = useState(false);
  const { employees } = useEmployees();
  const works = useCurrentWorks().data?.filter(needsMember) ?? [];
  const asking = [...new Set(works.map((work) => work.agentId))].slice(0, FACES);

  if (works.length === 0) return null;

  return (
    <div className="@container flex w-full tile-enter flex-col items-center gap-3">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-full border border-foreground/10 pr-3 pl-1.5 text-sm text-foreground/80 transition-all outline-none hover:bg-foreground/4 hover:text-foreground focus-visible:shadow-focus active:scale-97 motion-reduce:transition-none"
      >
        <span aria-hidden className="flex -space-x-1.5">
          {asking.map((id) => (
            <AgentBloub
              key={id}
              appearance={employees.find((row) => row.id === id)?.look ?? agentAppearance()}
              size="sm"
              dot="needs"
            />
          ))}
        </span>
        {t('work.needs')}
        {works.length > 1 && <span className="tabular-nums">{works.length}</span>}
        <IconChevronDown
          aria-hidden
          className={cn(
            'size-4 transition-transform motion-reduce:transition-none',
            open && 'rotate-180',
          )}
        />
      </button>
      {open && (
        <ul className="ask-box w-full animate-in divide-y divide-foreground/8 rounded-3xl duration-200 fade-in slide-in-from-top-1 motion-reduce:animate-none">
          {works.map((work) => (
            <NeedsRow key={work.id} work={work} employees={employees} />
          ))}
        </ul>
      )}
    </div>
  );
};
