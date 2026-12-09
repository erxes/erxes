import { IconArrowLeft } from '@tabler/icons-react';
import { Button } from 'erxes-ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ONBOARDING_NS } from '../i18n';
import { Appear, EASE_OUT_QUAD } from './Appear';

const Body = ({
  onSubmit,
  children,
}: {
  onSubmit: (() => void) | undefined;
  children: ReactNode;
}) =>
  onSubmit ? (
    <form
      noValidate
      className="flex flex-col gap-8"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      {children}
    </form>
  ) : (
    <div className="flex flex-col gap-8">{children}</div>
  );

export const Question = ({
  title,
  onBack,
  onSubmit,
  actions,
  children,
}: {
  title: string;
  onBack?: (() => void) | undefined;
  onSubmit?: (() => void) | undefined;
  actions: ReactNode;
  children: ReactNode;
}) => {
  const { t } = useTranslation(ONBOARDING_NS);

  return (
    <Appear y={16} duration={400} easing={EASE_OUT_QUAD} className="m-auto w-full max-w-2xl">
      <Body onSubmit={onSubmit}>
        <h1 className="text-2xl leading-tight font-semibold tracking-tight text-balance">
          {title}
        </h1>
        <div className="@container flex flex-col gap-4">{children}</div>
        <footer className="flex flex-wrap items-center gap-3">
          {onBack && (
            <Button type="button" size="lg" variant="ghost" onClick={onBack}>
              <IconArrowLeft />
              {t('back')}
            </Button>
          )}
          <div className="ml-auto flex flex-wrap items-center justify-end gap-3">{actions}</div>
        </footer>
      </Body>
    </Appear>
  );
};
