import { useComponentsContext, useDictionary } from '@blocknote/react';
import { type ColorProp, EDITOR_COLORS } from 'erxes-ui/modules/blocks/constant/editorColors';

/** The letter A in the colors given. */
export const ColorIcon = ({
  textColor = 'default',
  backgroundColor = 'default',
}: Partial<Record<ColorProp, string>>) => (
  <span
    className="bn-color-icon pointer-events-none size-4.5 text-center text-sm leading-4.5"
    data-background-color={backgroundColor}
    data-text-color={textColor}
  >
    A
  </span>
);

/** One color list, text or background, with the current color checked. */
export const ColorMenuItems = ({
  prop,
  current,
  onPick,
}: {
  prop: ColorProp;
  /** Undefined when what is selected has several. */
  current: string | undefined;
  onPick: (prop: ColorProp, color: string) => void;
}) => {
  const Components = useComponentsContext();
  const { color_picker: words } = useDictionary();

  if (!Components) return null;

  return (
    <>
      <Components.Generic.Menu.Label>
        {prop === 'textColor' ? words.text_title : words.background_title}
      </Components.Generic.Menu.Label>
      {EDITOR_COLORS.map((color) => (
        <Components.Generic.Menu.Item
          key={color}
          icon={<ColorIcon {...{ [prop]: color }} />}
          checked={current === color}
          onClick={() => onPick(prop, color)}
        >
          {words.colors[color]}
        </Components.Generic.Menu.Item>
      ))}
    </>
  );
};
