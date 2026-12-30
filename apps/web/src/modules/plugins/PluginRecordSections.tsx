import {
  Form,
  PanelSection,
  type RecordRef,
  Spinner,
  type TContactContentType,
  type TRecordSection,
} from 'erxes-ui';
import {
  type ElementType,
  type ReactNode,
  type RefObject,
  Suspense,
  useLayoutEffect,
  useRef,
} from 'react';
import { PluginBoundary } from './PluginBoundary';
import { usePluginText } from './pluginText';
import { usePlugins } from './usePlugins';

/**
 * Hides the section around `body` while the plugin draws nothing in it (a customer who isn't a
 * candidate), so no heading stands over an empty space; it shows again once the plugin draws. A
 * plugin whose rows are all empty draws nothing yet, but `PanelSection`'s "Show empty fields"
 * stands after them, so the section stays.
 */
const useHiddenWhileEmpty = (body: RefObject<HTMLElement | null>) =>
  useLayoutEffect(() => {
    const content = body.current;
    const rows = content?.parentElement;
    const section = content?.closest('section');

    if (!content || !rows || !section) return undefined;

    const update = () => {
      section.hidden = !content.hasChildNodes() && !content.nextElementSibling;
    };

    update();

    const observer = new MutationObserver(update);

    observer.observe(content, { childList: true });
    observer.observe(rows, { childList: true });

    return () => observer.disconnect();
  }, [body]);

export type PluginSectionFrame = 'panel' | 'nested' | 'card';

/**
 * One plugin's section in a page core or another plugin draws: its heading in the member's
 * language, then what it draws, kept apart if it crashes and hidden while empty. `nested` for a
 * section among a form's rows, `card` for one of a settings page's cards.
 */
export const PluginSection = ({
  plugin,
  title,
  icon,
  resetKey,
  frame = 'panel',
  children,
}: {
  plugin: string;
  title: string;
  icon: ElementType;
  resetKey: string;
  frame?: PluginSectionFrame;
  children: ReactNode;
}) => {
  const text = usePluginText();
  const body = useRef<HTMLDivElement>(null);

  useHiddenWhileEmpty(body);

  const content = (
    <div ref={body} className="contents">
      <PluginBoundary name={plugin} compact resetKey={resetKey}>
        <Suspense fallback={<Spinner size="sm" />}>{children}</Suspense>
      </PluginBoundary>
    </div>
  );

  return frame === 'card' ? (
    <Form.Section title={text(plugin, title)}>{content}</Form.Section>
  ) : (
    <PanelSection title={text(plugin, title)} icon={icon} nested={frame === 'nested'}>
      {content}
    </PanelSection>
  );
};

/** One plugin's section on a customer or company. */
const PluginRecordSection = ({
  plugin,
  section,
  contentType,
  contentId,
}: {
  plugin: string;
  section: TRecordSection;
  contentType: TContactContentType;
  contentId: string;
}) => {
  const Content = section.component;

  return (
    <PluginSection plugin={plugin} title={section.title} icon={section.icon} resetKey={contentId}>
      <Content contentType={contentType} contentId={contentId} />
    </PluginSection>
  );
};

/**
 * The sections the plugins the member may use put on every record (`hosts: 'all'` in their
 * `recordExtensions`), which core draws under a plugin record's Detail and on customers and
 * companies.
 */
export const EveryRecordSections = ({ contentType, contentId }: RecordRef) => {
  const { plugins } = usePlugins();

  return plugins.flatMap(({ remote, config }) =>
    config.recordExtensions.flatMap(({ name, hosts, title, icon, Detail }) =>
      hosts === 'all' && Detail
        ? [
            <PluginSection
              key={`${remote}:${name}`}
              plugin={config.name}
              title={title}
              icon={icon}
              resetKey={contentId}
            >
              <Detail contentType={contentType} contentId={contentId} />
            </PluginSection>,
          ]
        : [],
    ),
  );
};

/**
 * What the plugins the member may use add to a customer or company (`recordSections` in their
 * `CONFIG`): the customer's deals, its orders, …, under core's own sections, then those for every
 * record.
 */
export const PluginRecordSections = ({
  contentType,
  contentId,
}: {
  contentType: TContactContentType;
  contentId: string;
}) => {
  const { plugins } = usePlugins();

  return [
    ...plugins.flatMap(({ remote, config }) =>
      config.recordSections
        .filter((section) => section.contentType === contentType)
        .map((section) => (
          <PluginRecordSection
            key={`${remote}:${section.title}`}
            plugin={config.name}
            section={section}
            contentType={contentType}
            contentId={contentId}
          />
        )),
    ),
    <EveryRecordSections key="every-record" contentType={contentType} contentId={contentId} />,
  ];
};
