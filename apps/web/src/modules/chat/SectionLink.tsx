import { messageOf, orpc } from '@erxes/core-contract/client';
import { useQuery } from '@tanstack/react-query';
import { Spinner } from 'erxes-ui';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, useParams } from 'react-router-dom';
import { paths } from '~/lib/paths';
import { useOpenSection } from './sectionJump';

/**
 * `/chat/section/:messageId/:sectionId`, the link a part of a page carries into Slack, Discord or
 * Telegram: opens that part of erxes for a member who may read the message.
 */
export const SectionLink = () => {
  const { messageId = '', sectionId } = useParams();
  const { t } = useTranslation('chat');
  const message = useQuery(orpc.chatMessages.get.queryOptions({ input: { id: messageId } }));
  const section = message.data?.sections.find((part) => part.id === sectionId);
  const open = useOpenSection();
  // Once: the jump replaces this address with the part's page.
  const done = useRef(false);

  useEffect(() => {
    if (!section || done.current) return;

    done.current = true;
    open(section, { replace: true });
  }, [section, open]);

  if (message.isError)
    return (
      <p role="alert" className="m-auto p-6 text-sm text-destructive-text">
        {messageOf(message.error)}
      </p>
    );

  if (message.data && !section) return <Navigate to={paths.home} replace />;

  return (
    <div className="m-auto flex items-center gap-2 p-6 text-sm text-muted-foreground">
      <Spinner />
      {t('section-opening', 'Opening the part of the page…')}
    </div>
  );
};
