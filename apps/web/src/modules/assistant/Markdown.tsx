import { cn } from 'erxes-ui';
import { type Components, defaultComponents, type ExtraProps, Streamdown } from 'streamdown';
import { ReferenceChip, TableChips } from './RecordChip';
import { referenceOfHref, withReferenceLinks } from './references';
import { REPLY_LINK_SAFETY, replyLink } from './replyLinks';

const NO_IMAGES = ['img'];

const DefaultLink = defaultComponents.a;

const DefaultTh = defaultComponents.th;

const DefaultTd = defaultComponents.td;

const ReplyLink = (props: React.JSX.IntrinsicElements['a'] & ExtraProps) => {
  const handle = referenceOfHref(props.href);

  if (handle) return <ReferenceChip handle={handle} />;

  if (DefaultLink) return <DefaultLink {...props} className="text-primary-text" />;

  return <a href={props.href}>{props.children}</a>;
};

const ReplyTh = ({ children, ...props }: React.JSX.IntrinsicElements['th'] & ExtraProps) =>
  DefaultTh ? (
    <DefaultTh {...props} className="px-2 py-1.5 text-xs whitespace-normal">
      {children}
    </DefaultTh>
  ) : (
    <th>{children}</th>
  );

const ReplyTd = ({ children, ...props }: React.JSX.IntrinsicElements['td'] & ExtraProps) => {
  const cell = <TableChips>{children}</TableChips>;

  return DefaultTd ? (
    <DefaultTd {...props} className="px-2 py-1.5 align-top">
      {cell}
    </DefaultTd>
  ) : (
    <td>{cell}</td>
  );
};

export const ReplyTable = ({ children }: React.JSX.IntrinsicElements['table'] & ExtraProps) => (
  <div className="overflow-x-auto rounded-xl border border-border/60">
    <table className="w-full divide-y divide-border/60 [&_thead]:bg-muted/50">{children}</table>
  </div>
);

const COMPONENTS: Components = { a: ReplyLink, table: ReplyTable, th: ReplyTh, td: ReplyTd };

const MARKDOWN_STYLE = cn(
  'flex min-w-0 flex-col gap-3 space-y-0 text-sm leading-relaxed text-foreground/90 break-words @xl/chat:text-lg @xl/chat:leading-7',
  '[&_h1]:text-base [&_h1]:font-semibold [&_h2]:text-base [&_h2]:font-semibold [&_h3]:text-sm [&_h3]:font-semibold [&_h4]:text-sm @xl/chat:[&_h1]:text-xl @xl/chat:[&_h2]:text-xl @xl/chat:[&_h3]:text-lg @xl/chat:[&_h4]:text-lg [&_h1,&_h2,&_h3]:mt-2 [&_h1,&_h2,&_h3,&_h4]:text-foreground',
  '[&_strong]:font-semibold [&_strong]:text-foreground [&_li]:py-0.5',
  '[&_[data-streamdown=inline-code]]:rounded-md [&_[data-streamdown=inline-code]]:border [&_[data-streamdown=inline-code]]:border-border/60 [&_[data-streamdown=inline-code]]:bg-muted/60 [&_[data-streamdown=inline-code]]:px-1.5 [&_[data-streamdown=inline-code]]:py-px [&_[data-streamdown=inline-code]]:text-xs',
  '[&_[data-streamdown=code-block]]:overflow-hidden [&_[data-streamdown=code-block]]:rounded-xl [&_[data-streamdown=code-block]]:border [&_[data-streamdown=code-block]]:border-border/60',
  '[&_[data-streamdown=blockquote]]:border-l-2 [&_[data-streamdown=blockquote]]:border-border [&_[data-streamdown=blockquote]]:pl-3 [&_[data-streamdown=blockquote]]:text-muted-foreground',
  '[&_[data-streamdown=horizontal-rule]]:border-border/60',
);

export const Markdown = ({ text, streaming }: { text: string; streaming: boolean }) => (
  <Streamdown
    className={MARKDOWN_STYLE}
    mode={streaming ? 'streaming' : 'static'}
    isAnimating={streaming}
    controls={{ table: false, code: true, mermaid: false }}
    skipHtml
    disallowedElements={NO_IMAGES}
    urlTransform={replyLink}
    linkSafety={REPLY_LINK_SAFETY}
    components={COMPONENTS}
  >
    {withReferenceLinks(text, streaming)}
  </Streamdown>
);
