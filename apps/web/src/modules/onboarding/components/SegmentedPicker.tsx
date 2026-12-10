import type { ComponentType } from 'react';

interface Segment<V extends string> {
  value: V;
  label: string;
  icon?: ComponentType<{ className?: string }>;
  lang?: string;
}

export const SegmentedPicker = <V extends string>({
  label,
  segments,
  picked,
  onPick,
}: {
  label: string;
  segments: Segment<V>[];
  picked: string;
  onPick: (value: V) => void;
}) => (
  <fieldset className="flex flex-col gap-1.5">
    <legend className="mb-1.5 text-sm font-medium">{label}</legend>
    <div className="grid auto-cols-fr grid-flow-col gap-1 rounded-xl bg-muted p-1">
      {segments.map(({ value, label: name, icon: Icon, lang }) => (
        <button
          key={value}
          type="button"
          lang={lang}
          aria-pressed={picked === value}
          onClick={() => onPick(value)}
          className="flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-xs"
        >
          {Icon && <Icon className="size-4" />}
          {name}
        </button>
      ))}
    </div>
  </fieldset>
);
