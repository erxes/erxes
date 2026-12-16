import { useComponentsContext, usePortalElement } from '@blocknote/react';
import type { IconPhoto } from '@tabler/icons-react';
import type { ReactNode } from 'react';

export type ImageOption<V extends string> = {
  value: V;
  label: string;
  Icon?: typeof IconPhoto;
};

/**
 * A toolbar menu that picks one of an image's options. Its button is `tooltip` to screen readers
 * and shows `icon`, or the picked option's.
 */
export const ImageOptionMenu = <V extends string>({
  tooltip,
  icon,
  text,
  value,
  options,
  onSelect,
}: {
  tooltip: string;
  icon?: ReactNode;
  /** Shown on the button beside the icon. */
  text?: string;
  value: V;
  options: ImageOption<V>[];
  onSelect: (value: V) => void;
}) => {
  const Components = useComponentsContext();
  const portalElement = usePortalElement();
  const current = options.find((option) => option.value === value);

  if (!Components) return null;

  const CurrentIcon = current?.Icon;

  return (
    <Components.Generic.Menu.Root portalElement={portalElement}>
      <Components.Generic.Menu.Trigger>
        <Components.FormattingToolbar.Button
          className="bn-button"
          label={current ? `${tooltip}: ${current.label}` : tooltip}
          mainTooltip={tooltip}
          icon={icon ?? (CurrentIcon && <CurrentIcon size={16} />)}
        >
          {text}
        </Components.FormattingToolbar.Button>
      </Components.Generic.Menu.Trigger>
      <Components.Generic.Menu.Dropdown className="bn-menu-dropdown bn-drag-handle-menu">
        {options.map(({ value: optionValue, label, Icon }) => (
          <Components.Generic.Menu.Item
            key={optionValue}
            checked={value === optionValue}
            onClick={() => onSelect(optionValue)}
          >
            <div className="flex w-full items-center gap-2 whitespace-nowrap">
              {Icon && <Icon size={14} />}
              {label}
            </div>
          </Components.Generic.Menu.Item>
        ))}
      </Components.Generic.Menu.Dropdown>
    </Components.Generic.Menu.Root>
  );
};
