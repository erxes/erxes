import {
  type Appearance,
  AppearanceFrameColor,
  AppearanceLayout,
  AppearanceNavPosition,
} from '@erxes/core-contract/authAppearance';
import { IconCalendarEvent, IconLayoutDashboard } from '@tabler/icons-react';
import { AppBreadcrumb, cn, PageContainer, PageHeader, ScrollArea, ToggleGroup } from 'erxes-ui';
import { type ReactNode, useId } from 'react';
import { useTranslation } from 'react-i18next';
import { paths } from '~/lib/paths';
import {
  FRAME_COLORS,
  frameFillVars,
  resolveFrameStyle,
  seasonOf,
} from '~/modules/appearance/frames';
import { useAppearance, useNarrowScreen } from '~/modules/appearance/useAppearance';
import { LayoutPreview } from './LayoutPreview';
import { MotionSwitch } from './MotionSwitch';
import { StartPageChoice } from './StartPageChoice';

type Layout = Appearance['layout'];

type FrameColor = Appearance['frameColor'];

type Edge = Appearance['navPosition'];

const COLORS = AppearanceFrameColor.options.filter((color) => color in FRAME_COLORS);
const THEMES = AppearanceFrameColor.options.filter((color) => !(color in FRAME_COLORS));

/** The edge each position names, for the layout that has one. */
const EDGES: Record<Exclude<Layout, 'default'>, Record<Edge, string>> = {
  notch: { start: 'top', end: 'bottom' },
  sidebar: { start: 'left', end: 'right' },
};

/** A swatch follows the light or dark theme like the frame, unless a theme draws its own. */
const Swatch = ({ color }: { color: FrameColor }) => {
  const { light, dark, swatch } = resolveFrameStyle(color);
  const cssVariables = frameFillVars({ light: swatch ?? light, dark: swatch ?? dark });

  return (
    <span
      aria-hidden
      className="frame-fill flex size-4 items-center justify-center rounded-full border border-foreground/10"
      style={cssVariables}
    >
      {color === 'seasonal' && <IconCalendarEvent className="size-3" />}
    </span>
  );
};

const Section = ({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: (labelledBy: string) => ReactNode;
}) => {
  const heading = useId();

  return (
    <section className="flex flex-col gap-3">
      <div>
        <h2 id={heading} className="text-sm font-medium">
          {title}
        </h2>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      {children(heading)}
    </section>
  );
};

const FrameChoices = ({ colors, label }: { colors: FrameColor[]; label: string }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'appearance' });
  const { appearance, setAppearance } = useAppearance();

  return (
    <ToggleGroup
      aria-label={label}
      variant="chip"
      className="flex-wrap justify-start"
      disabled={appearance.layout === 'default'}
      value={[appearance.frameColor]}
      onValueChange={([frameColor]) => {
        if (frameColor) setAppearance({ frameColor });
      }}
    >
      {colors.map((color) => (
        <ToggleGroup.Item key={color} value={color}>
          <Swatch color={color} />
          {t(`frames.${color}`)}
          {/* Seasonal names the theme it shows today, so the pick isn't a guess. */}
          {color === 'seasonal' && (
            <span className="text-muted-foreground">· {t(`frames.${seasonOf()}`)}</span>
          )}
        </ToggleGroup.Item>
      ))}
    </ToggleGroup>
  );
};

const LayoutChoices = ({ labelledBy }: { labelledBy: string }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'appearance' });
  const { appearance, setAppearance } = useAppearance();
  const narrow = useNarrowScreen();

  return (
    <>
      {/* Cards, as in the main branch: a preview of each layout, the picked one outlined. */}
      <fieldset aria-labelledby={labelledBy} className="grid min-w-0 grid-cols-3 gap-3">
        {AppearanceLayout.options.map((option) => {
          const picked = appearance.layout === option;

          return (
            <button
              key={option}
              type="button"
              aria-pressed={picked}
              onClick={() => picked || setAppearance({ layout: option })}
              className={cn(
                'flex flex-col gap-2 rounded-lg border p-2 text-sm text-muted-foreground transition-colors hover:bg-accent/50',
                picked && 'border-primary font-medium text-foreground ring-1 ring-primary',
              )}
            >
              <LayoutPreview layout={option} appearance={appearance} />
              {t(`layouts.${option}`)}
            </button>
          );
        })}
      </fieldset>
      {narrow && appearance.layout !== 'default' && (
        <p className="text-sm text-muted-foreground">
          {t(
            'layout-narrow',
            'This window is narrow, so the app shows Default here. Your choice returns on a wider screen.',
          )}
        </p>
      )}
    </>
  );
};

const PositionChoices = ({
  labelledBy,
  layout,
}: {
  labelledBy: string;
  layout: Exclude<Layout, 'default'>;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'appearance' });
  const { appearance, setAppearance } = useAppearance();

  return (
    <ToggleGroup
      aria-labelledby={labelledBy}
      variant="chip"
      className="justify-start"
      value={[appearance.navPosition]}
      onValueChange={([navPosition]) => {
        if (navPosition) setAppearance({ navPosition });
      }}
    >
      {AppearanceNavPosition.options.map((position) => (
        <ToggleGroup.Item key={position} value={position}>
          {t(`edges.${EDGES[layout][position]}`)}
        </ToggleGroup.Item>
      ))}
    </ToggleGroup>
  );
};

/** Settings > Appearance: where the app tabs sit and the frame around the app, per member. */
export const AppearanceSettingsPage = () => {
  const { t } = useTranslation('settings', { keyPrefix: 'appearance' });
  const { appearance } = useAppearance();
  const { layout } = appearance;

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb
            items={[
              {
                label: t('title', 'Appearance'),
                to: paths.settings.appearance,
                icon: IconLayoutDashboard,
              },
            ]}
          />
        </PageHeader.Start>
      </PageHeader>
      <ScrollArea className="flex-1">
        <div className="mx-auto flex max-w-2xl flex-col gap-8 p-6">
          <Section
            title={t('start-page', 'Start page')}
            description={t('start-page-description', 'Where erxes opens.')}
          >
            {(labelledBy) => <StartPageChoice labelledBy={labelledBy} />}
          </Section>
          <Section
            title={t('layout', 'Layout')}
            description={t(
              'layout-description',
              'Where the app tabs sit. Saved to your account, so it follows you to every device.',
            )}
          >
            {(labelledBy) => <LayoutChoices labelledBy={labelledBy} />}
          </Section>
          {layout !== 'default' && (
            <Section
              title={t('position', 'Position')}
              description={t(
                'position-description',
                'Which edge of the frame the app tabs sit on.',
              )}
            >
              {(labelledBy) => <PositionChoices labelledBy={labelledBy} layout={layout} />}
            </Section>
          )}
          <Section
            title={t('frame', 'Frame color')}
            description={
              layout === 'default'
                ? t('frame-unused', 'Used by the Notch and Sidebar layouts.')
                : t('frame-description', 'The color around the app.')
            }
          >
            {(labelledBy) => (
              <fieldset aria-labelledby={labelledBy} className="flex min-w-0 flex-col gap-3">
                <FrameChoices colors={COLORS} label={t('frame', 'Frame color')} />
                <p className="text-sm text-muted-foreground">
                  {t(
                    'themes-description',
                    'Animated themes. Seasonal switches to New Year and March 8 on their dates.',
                  )}
                </p>
                <FrameChoices colors={THEMES} label={t('themes', 'Animated themes')} />
                <MotionSwitch />
              </fieldset>
            )}
          </Section>
        </div>
      </ScrollArea>
    </PageContainer>
  );
};
