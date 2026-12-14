import type { AssistantArtifact, PublishedArtifact } from '@erxes/core-contract';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { IconExternalLink, IconWorld, IconWorldCheck } from '@tabler/icons-react';
import { skipToken, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, buttonVariants, IconTip, Popover, Spinner, useToast } from 'erxes-ui';
import { use } from 'react';
import { useTranslation } from 'react-i18next';
import { CopyField } from '~/components/CopyField';
import { appLanguage } from '~/i18n';
import { ArtifactThreadContext } from './canvasContext';
import { isBlankPage, type ReadyArtifact } from './downloads';
import { isPage } from './reportDocument';

/** The most reports one chat lists as published; a chat makes far fewer. */
const CHAT_PUBLISHED_MAX = 100;

/** The report's link where anyone opens it: absolute, on this address unless the server names another. */
const linkOf = (published: PublishedArtifact) =>
  new URL(published.url, window.location.origin).href;

/** The chat's published reports, and this one among them by its key in the chat. */
const usePublished = (threadId: string | null, artifactKey: string) => {
  const query = useQuery(
    orpc.assistant.listPublishedArtifacts.queryOptions({
      input: threadId === null ? skipToken : { threadId, limit: CHAT_PUBLISHED_MAX },
    }),
  );

  return {
    query,
    published: query.data?.data.find((row) => row.artifactKey === artifactKey) ?? null,
  };
};

const usePublishing = (artifact: AssistantArtifact, ready: ReadyArtifact, rowKey: string) => {
  const { t } = useTranslation('assistant');
  const { toast } = useToast();
  const client = useQueryClient();
  const threadId = use(ArtifactThreadContext);
  const { query, published } = usePublished(threadId, rowKey);

  const failed = (title: string) => (error: unknown) =>
    toast({ variant: 'destructive', title, description: messageOf(error) });

  const refresh = () =>
    client.invalidateQueries({ queryKey: orpc.assistant.listPublishedArtifacts.key() });

  const publish = useMutation(
    orpc.assistant.publishArtifact.mutationOptions({
      onSuccess: refresh,
      onError: failed(t('artifact.publish-failed', 'Could not publish the report')),
    }),
  );

  const unpublish = useMutation(
    orpc.assistant.unpublishArtifact.mutationOptions({
      onSuccess: () => {
        publish.reset();

        return refresh();
      },
      onError: failed(t('artifact.unpublish-failed', 'Could not unpublish the report')),
    }),
  );

  return {
    query,
    // A chat not saved yet lists nothing: the report it just published shows until unpublished.
    published: published ?? publish.data ?? null,
    busy: publish.isPending || unpublish.isPending,
    // Publishing waits for the record names; a published link is copied or taken down at once.
    settled: ready.settled,
    publish: () =>
      publish.mutate({
        title: artifact.title,
        // The report as the panel shows it: record handles already read as names.
        content: ready.html(),
        filename: artifact.filename,
        language: appLanguage(),
        ...(threadId === null ? {} : { threadId, artifactKey: rowKey }),
      }),
    unpublish: (id: string) => unpublish.mutate({ id }),
  };
};

type Publishing = ReturnType<typeof usePublishing>;

const PublishedLink = ({
  published,
  publishing,
}: {
  published: PublishedArtifact;
  publishing: Publishing;
}) => {
  const { t } = useTranslation('assistant');
  const link = linkOf(published);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-0.5">
        <p className="flex items-center gap-1.5 text-sm font-medium">
          <span aria-hidden className="size-2 rounded-full bg-(--success)" />
          {t('artifact.published', 'Published')}
        </p>
        <p className="text-sm text-muted-foreground">
          {t('artifact.published-note', 'Anyone with this link can open the report.')}
        </p>
      </div>
      <CopyField value={link} label={t('artifact.link', 'Report link')} />
      <div className="flex justify-between gap-2">
        <a
          href={link}
          target="_blank"
          rel="noopener noreferrer"
          className={buttonVariants({ variant: 'outline' })}
        >
          <IconExternalLink />
          {t('artifact.open', 'Open')}
        </a>
        <Button
          variant="ghost"
          tone="destructive"
          disabled={publishing.busy}
          onClick={() => publishing.unpublish(published.id)}
        >
          {t('artifact.unpublish', 'Unpublish')}
        </Button>
      </div>
    </div>
  );
};

const PublishPanel = ({ publishing }: { publishing: Publishing }) => {
  const { t } = useTranslation('assistant');

  // A chat not saved yet has no list to read: its query never loads.
  if (publishing.query.isLoading) return <Spinner />;

  if (publishing.published) {
    return <PublishedLink published={publishing.published} publishing={publishing} />;
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-0.5">
        <p className="text-sm font-medium">{t('artifact.publish-menu', 'Publish to the web')}</p>
        <p className="text-sm text-muted-foreground">
          {t(
            'artifact.publish-note',
            'Anyone with the link can open this report as a page. It keeps the numbers it has now, and you can unpublish it at any time.',
          )}
        </p>
      </div>
      {publishing.query.isError && (
        <p role="alert" className="text-sm text-destructive-text">
          {messageOf(publishing.query.error)}
        </p>
      )}
      <Button
        className="self-end"
        disabled={publishing.busy || !publishing.settled}
        onClick={publishing.publish}
      >
        {t('artifact.publish', 'Publish')}
      </Button>
    </div>
  );
};

interface PublishProps {
  artifact: AssistantArtifact;
  ready: ReadyArtifact;
  /** The file's key in the chat, so publishing it twice gives the same link. */
  rowKey: string;
  /** Write "Share" beside the icon, where the header has the room. */
  labelled?: boolean;
}

const PublishMenu = ({ artifact, ready, rowKey, labelled }: PublishProps) => {
  const { t } = useTranslation('assistant');
  const publishing = usePublishing(artifact, ready, rowKey);

  const label = publishing.published
    ? t('artifact.published', 'Published')
    : t('artifact.publish-menu', 'Publish to the web');

  const Icon = publishing.published ? IconWorldCheck : IconWorld;

  return (
    <Popover>
      {labelled ? (
        <Popover.Trigger
          render={<Button variant={publishing.published ? 'secondary' : 'outline'} />}
        >
          <Icon className={publishing.published ? 'text-primary-text' : undefined} />
          {publishing.published ? label : t('artifact.share', 'Share')}
        </Popover.Trigger>
      ) : (
        <IconTip label={label}>
          <Popover.Trigger
            aria-label={label}
            render={
              <Button
                variant="ghost"
                size="icon"
                tone={publishing.published ? 'primary' : 'muted'}
              />
            }
          >
            <Icon className="size-4" />
          </Popover.Trigger>
        </IconTip>
      )}
      <Popover.Content align="end" className="w-80">
        <PublishPanel publishing={publishing} />
      </Popover.Content>
    </Popover>
  );
};

/** Publish a report as a page anyone with the link opens, then copy, open or take down the link. Tables and documents have none. */
export const PublishArtifact = (props: PublishProps) =>
  isPage(props.artifact.format) && !isBlankPage(props.artifact, props.ready) ? (
    <PublishMenu {...props} />
  ) : null;
