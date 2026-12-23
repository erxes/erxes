import type { AgentFile } from '@erxes/core-contract';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useConfirm, useToast } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { uploadErrorMessage, uploadFile } from '~/lib/files';

type Owner = { actsAs?: string };

const ownerOf = (actsAs: string | undefined): Owner => (actsAs === undefined ? {} : { actsAs });

const useRefreshFiles = () => {
  const client = useQueryClient();

  return () => client.invalidateQueries({ queryKey: orpc.assistant.files.key() });
};

/** An AI employee's files (`actsAs`), or without one those of the member's assistant. */
export const useAgentFiles = (actsAs: string | undefined) =>
  useQuery(
    orpc.assistant.files.queryOptions({
      input: ownerOf(actsAs),
      select: ({ data }) => data,
    }),
  );

export const useFileContent = ({ id, fileId }: AgentFile, enabled = true) =>
  useQuery(
    orpc.assistant.fileContent.queryOptions({
      input: { id },
      // A file written again keeps its id and gets a new stored file.
      queryKey: orpc.assistant.fileContent.queryKey({ input: { id } }).concat(fileId),
      enabled,
    }),
  );

/** Uploads each file under its own name; one that fails says why, and the others are kept. */
export const useUploadFiles = (
  actsAs: string | undefined,
  onUploaded: (file: AgentFile) => void,
) => {
  const { t } = useTranslation('assistant');
  const { toast } = useToast();
  const refresh = useRefreshFiles();

  const upload = async (file: File) => {
    try {
      const { id } = await uploadFile(file, { agentFile: true });

      return await orpc.assistant.saveFile.call({
        ...ownerOf(actsAs),
        path: file.name,
        fileId: id,
      });
    } catch (error) {
      toast({
        variant: 'destructive',
        title: t('files.upload-failed', 'Could not upload {{name}}', { name: file.name }),
        description: uploadErrorMessage(error),
      });

      return null;
    }
  };

  return useMutation({
    mutationFn: async (files: File[]) =>
      (await Promise.all(files.map(upload))).filter((file) => file !== null),
    onSuccess: async (saved) => {
      await refresh();

      const [first] = saved;

      if (!first) return;

      onUploaded(first);
      toast({
        variant: 'success',
        title: t('files.uploaded', {
          count: saved.length,
          defaultValue_one: '{{count}} file uploaded',
          defaultValue_other: '{{count}} files uploaded',
        }),
      });
    },
    onError: (error) => toast({ variant: 'destructive', title: messageOf(error) }),
  });
};

/** Asks first, then deletes the file for the agent and everyone who sees it. */
export const useDeleteFile = (onDeleted: () => void) => {
  const { t } = useTranslation('assistant');
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const refresh = useRefreshFiles();

  const remove = useMutation(
    orpc.assistant.deleteFile.mutationOptions({
      onSuccess: async () => {
        onDeleted();
        toast({ title: t('files.deleted', 'File deleted') });
        await refresh();
      },
      onError: (error: Error) => toast({ variant: 'destructive', title: messageOf(error) }),
    }),
  );

  return {
    deleting: remove.isPending,
    remove: ({ id, path }: AgentFile) =>
      void confirm({
        message: t(
          'files.delete-confirm',
          'Delete {{path}}? The agent can no longer read it. This cannot be undone.',
          { path },
        ),
        options: { okLabel: t('files.delete', 'Delete'), variants: { ok: 'destructive' } },
      }).then(() => remove.mutate({ id })),
  };
};
