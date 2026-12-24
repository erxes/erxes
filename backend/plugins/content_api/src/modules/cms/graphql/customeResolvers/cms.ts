import { IContentCMSDocument } from '@/cms/@types/cms';

const ContentCMS = {
  // The secret itself is write-only: queries only say whether one is set.
  hasRevalidateSecret(cms: IContentCMSDocument) {
    return Boolean(cms.revalidateSecret);
  },
};

export { ContentCMS };
