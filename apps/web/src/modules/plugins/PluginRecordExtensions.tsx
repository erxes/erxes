import { messageOf } from '@erxes/core-contract/client';
import {
  type DraftExtensionsProps,
  type RecordExtensionsProps,
  type RecordRef,
  type TDraftExtensionSave,
  type TRecordExtension,
  toast,
} from 'erxes-ui';
import { Suspense } from 'react';
import { ErrorBoundary } from 'react-error-boundary';
import { useTranslation } from 'react-i18next';
import { PluginSection, type PluginSectionFrame } from './PluginRecordSections';
import { usePluginText } from './pluginText';
import { usePlugins } from './usePlugins';

/**
 * The extensions of `contentType` from the plugins the member may use, each with its plugin;
 * with `everyRecord`, also those for every record.
 */
const useExtensions = (contentType: string, everyRecord: boolean) => {
  const { plugins } = usePlugins();

  return plugins.flatMap(({ remote, config }) =>
    config.recordExtensions
      .filter(({ hosts }) => (hosts === 'all' ? everyRecord : hosts.includes(contentType)))
      .map((extension) => ({ key: `${remote}:${extension.name}`, plugin: config.name, extension })),
  );
};

/**
 * Other plugins' sections on a record's Detail tab, where its type's plugin renders erxes-ui's
 * `RecordExtensions`: a repair shop's vehicle on a deal, given the deal's customer and company.
 * Those for every record are core's to draw, so they show once. `card` draws each as one of a
 * settings page's cards: a made agent's Setup.
 */
export const PluginRecordExtensions = ({
  contentType,
  contentId,
  contacts,
  frame,
}: RecordExtensionsProps & { frame?: Extract<PluginSectionFrame, 'panel' | 'card'> }) =>
  useExtensions(contentType, false).flatMap(({ key, plugin, extension: { title, icon, Detail } }) =>
    Detail
      ? [
          <PluginSection
            key={key}
            plugin={plugin}
            title={title}
            icon={icon}
            resetKey={contentId}
            frame={frame}
          >
            <Detail contentType={contentType} contentId={contentId} contacts={contacts} />
          </PluginSection>,
        ]
      : [],
  );

/**
 * Other plugins' lines on a record's card, where its type's plugin renders erxes-ui's
 * `RecordCardExtensions`: a deal's car on the board. A line that crashes is left off its card
 * rather than filling every card on the board with the error.
 */
export const PluginCardExtensions = ({ contentType, contentId }: RecordRef) =>
  useExtensions(contentType, true).flatMap(({ key, extension: { Card } }) =>
    Card
      ? [
          <ErrorBoundary key={key} fallback={null} resetKeys={[contentId]}>
            <Suspense fallback={null}>
              <Card contentType={contentType} contentId={contentId} />
            </Suspense>
          </ErrorBoundary>,
        ]
      : [],
  );

/** One plugin's section in a draft; a save of it that fails says so under its title. */
const DraftSection = ({
  sectionKey,
  plugin,
  extension: { title, icon, New },
  contentType,
  defaults,
  contacts,
  onSave,
}: Omit<DraftExtensionsProps, 'onSave'> & {
  sectionKey: string;
  plugin: string;
  extension: TRecordExtension & { New: NonNullable<TRecordExtension['New']> };
  onSave: DraftExtensionsProps['onSave'];
}) => {
  const { t } = useTranslation('common', { keyPrefix: 'side-panel' });
  const text = usePluginText();

  const reporting =
    (save: TDraftExtensionSave): TDraftExtensionSave =>
    async (contentId) => {
      try {
        return await save(contentId);
      } catch (error) {
        toast({
          variant: 'destructive',
          title: t('extension-not-saved', '{{title}} was not saved', {
            title: text(plugin, title),
          }),
          description: messageOf(error),
        });

        throw error;
      }
    };

  return (
    <PluginSection plugin={plugin} title={title} icon={icon} resetKey={sectionKey} frame="nested">
      <New
        contentType={contentType}
        defaults={defaults}
        contacts={contacts}
        ref={(handle) => {
          onSave(sectionKey, handle && reporting(handle.save));

          return () => onSave(sectionKey, null);
        }}
      />
    </PluginSection>
  );
};

/**
 * Other plugins' sections in a draft, where its type's plugin renders erxes-ui's
 * `useDraftExtensions().sections`, given the draft's customer and company; the save each sets on
 * its `ref` runs in the hook's `save`.
 */
export const PluginDraftExtensions = ({
  contentType,
  defaults,
  contacts,
  onSave,
}: DraftExtensionsProps) =>
  useExtensions(contentType, true).flatMap(({ key, plugin, extension }) => {
    const { New } = extension;

    return New
      ? [
          <DraftSection
            key={key}
            sectionKey={key}
            plugin={plugin}
            extension={{ ...extension, New }}
            contentType={contentType}
            defaults={defaults}
            contacts={contacts}
            onSave={onSave}
          />,
        ]
      : [];
  });
