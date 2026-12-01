import { PanelSection, Spinner, type TContactContentType, type TRecordSection } from 'erxes-ui';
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
 * candidate), so no heading stands over an empty space; it shows again once the plugin draws.
 */
const useHiddenWhileEmpty = (body: RefObject<HTMLElement | null>) =>
  useLayoutEffect(() => {
    const content = body.current;
    const section = content?.closest('section');

    if (!content || !section) return undefined;

    const update = () => {
      section.hidden = !content.hasChildNodes();
    };

    update();

    const observer = new MutationObserver(update);

    observer.observe(content, { childList: true });

    return () => observer.disconnect();
  }, [body]);

/**
 * One plugin's section in a page core or another plugin draws: its heading in the member's
 * language, then what it draws, kept apart if it crashes and hidden while empty. `nested` for a
 * section among a form's rows.
 */
export const PluginSection = ({
  plugin,
  title,
  icon,
  resetKey,
  nested,
  children,
}: {
  plugin: string;
  title: string;
  icon: ElementType;
  resetKey: string;
  nested?: boolean;
  children: ReactNode;
}) => {
  const text = usePluginText();
  const body = useRef<HTMLDivElement>(null);

  useHiddenWhileEmpty(body);

  return (
    <PanelSection title={text(plugin, title)} icon={icon} nested={nested}>
      <div ref={body} className="contents">
        <PluginBoundary name={plugin} compact resetKey={resetKey}>
          <Suspense fallback={<Spinner size="sm" />}>{children}</Suspense>
        </PluginBoundary>
      </div>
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
 * What the plugins the member may use add to a customer or company (`recordSections` in their
 * `CONFIG`): the customer's deals, its orders, …, under core's own sections.
 */
export const PluginRecordSections = ({
  contentType,
  contentId,
}: {
  contentType: TContactContentType;
  contentId: string;
}) => {
  const { plugins } = usePlugins();

  return plugins.flatMap(({ remote, config }) =>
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
  );
};
