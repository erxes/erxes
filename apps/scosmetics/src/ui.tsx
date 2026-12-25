import { useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { IconArrowUpRight, IconPhoto, IconX } from '@tabler/icons-react';
import { Button } from 'erxes-ui/components/button';
import { Dialog } from 'erxes-ui/components/dialog';
import media from '../data/media.json';

const local: Readonly<Record<string, { small: string; large?: string }>> = media;

export function ActionLink({ href, children, tone = 'solid' }: {
  href: string; children: ReactNode; tone?: 'solid' | 'ivory' | 'line';
}): ReactElement {
  return <Button asChild variant="ghost" className={`action ${tone}`}><a href={href}>{children}</a></Button>;
}

export function TextLink({ href, children }: { href: string; children: ReactNode }): ReactElement {
  return <a href={href} className="text-link">{children}<IconArrowUpRight size={17} aria-hidden="true" /></a>;
}

export function Heading({ title, label, action }: { title: string; label?: string; action?: ReactNode }): ReactElement {
  return <header className="section-title"><div>{label && <p className="eyebrow">{label}</p>}<h2>{title}</h2></div>{action}</header>;
}

export function Photo({ url, alt = '', large = false, eager = false, className, prioritySizes }: {
  url?: string | null; alt?: string; large?: boolean; eager?: boolean; className?: string; prioritySizes?: string;
}): ReactElement {
  const ref = useRef<HTMLImageElement>(null);
  const [backup, setBackup] = useState<string>();
  const [failed, setFailed] = useState<string>();
  const cached = url ? local[url] : undefined;
  const source = cached && backup !== url ? (large ? cached.large ?? url : cached.small) : url;
  useEffect(() => {
    if (!url || !ref.current?.complete || ref.current.naturalWidth) return;
    if (source !== url) setBackup(url);
    else setFailed(url);
  }, [source, url]);

  if (!url || failed === url) return <span className="photo-empty" role={alt ? 'img' : undefined} aria-label={alt || undefined}><IconPhoto stroke={1} size={36} /></span>;
  return <img ref={ref} className={className} src={source ?? url}
    srcSet={cached?.large && cached.small !== cached.large && backup !== url ? `${cached.small} 480w, ${cached.large} 1400w` : undefined}
    sizes={prioritySizes ?? (large ? '(max-width: 700px) 94vw, 55vw' : '(max-width: 700px) 47vw, 25vw')}
    alt={alt} loading={eager ? 'eager' : 'lazy'} decoding="async" {...(eager ? { fetchpriority: 'high' } : {})}
    onError={() => source !== url ? setBackup(url) : setFailed(url)} />;
}

export function PageIntro({ label, title, children }: { label?: string; title: string; children?: ReactNode }): ReactElement {
  return <header className="page-intro"><div className="wrap">
    <a className="breadcrumb" href="/">Нүүр</a>
    {label && <p className="eyebrow">{label}</p>}<h1>{title}</h1>{children}
  </div></header>;
}

export function Modal({ title, children, close, drawer = false }: { title: string; children: ReactNode; close: () => void; drawer?: boolean }): ReactElement {
  const trigger = useRef(document.activeElement);
  return <Dialog open onOpenChange={(open) => { if (!open) close(); }}>
    <Dialog.Content className={drawer ? 'store-dialog cart-drawer' : 'store-dialog'} onCloseAutoFocus={(event) => {
      if (trigger.current instanceof HTMLElement && trigger.current.isConnected) {
        event.preventDefault();
        trigger.current.focus();
      }
    }}>
      <Dialog.Header className="dialog-heading">
        <Dialog.Title>{title}</Dialog.Title><Dialog.Description className="sr-only">{title}</Dialog.Description>
        <Dialog.Close asChild><Button variant="ghost" className="icon-btn" aria-label="Хаах"><IconX size={21} /></Button></Dialog.Close>
      </Dialog.Header>
      {children}
    </Dialog.Content>
  </Dialog>;
}