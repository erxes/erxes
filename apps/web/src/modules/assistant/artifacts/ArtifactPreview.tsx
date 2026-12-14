import { cn } from 'erxes-ui';
import { useCallback, useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { useAppliedTheme } from '~/modules/app/ThemeEffect';
import { isNumeric } from './csvRows';
import { HEIGHT_MESSAGE, reportDocument } from './reportDocument';

const FRAME_MIN = 120;

const HeightMessage = z.object({ [HEIGHT_MESSAGE]: z.number().int().min(0).max(100_000) });

export const HtmlFrame = ({ title, html }: { title: string; html: string }) => {
  const scheme = useAppliedTheme();
  const [nonce] = useState(() => crypto.randomUUID().replaceAll('-', ''));
  const [height, setHeight] = useState(FRAME_MIN);
  const frame = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    const resize = (event: MessageEvent) => {
      const reported = HeightMessage.safeParse(event.data).data?.[HEIGHT_MESSAGE];

      if (event.source === frame.current?.contentWindow && reported !== undefined)
        setHeight(Math.max(FRAME_MIN, reported));
    };

    window.addEventListener('message', resize);

    return () => window.removeEventListener('message', resize);
  }, []);

  return (
    <iframe
      ref={frame}
      title={title}
      sandbox="allow-scripts"
      srcDoc={reportDocument(title, html, scheme, nonce)}
      style={{ '--frame-height': `${height}px` }}
      className="block h-(--frame-height) w-full border-0"
    />
  );
};

/** The width a page is laid out at before a thumbnail scales it down. */
const THUMB_WIDTH = 880;

/** The top of a page as a picture of it, scaled to the card it sits in. */
export const PageThumb = ({ title, html }: { title: string; html: string }) => {
  const scheme = useAppliedTheme();
  const [scale, setScale] = useState(0);

  const watch = useCallback((box: HTMLDivElement | null) => {
    if (!box) return undefined;

    const observer = new ResizeObserver(([entry]) =>
      setScale((entry?.contentRect.width ?? 0) / THUMB_WIDTH),
    );

    observer.observe(box);

    return () => observer.disconnect();
  }, []);

  return (
    <div ref={watch} className="aspect-2/1 overflow-hidden">
      <iframe
        inert
        title={title}
        sandbox=""
        srcDoc={reportDocument(title, html, scheme)}
        style={{ '--thumb-scale': scale }}
        className={cn(
          'block h-110 w-220 origin-top-left scale-(--thumb-scale) border-0',
          scale === 0 && 'invisible',
        )}
      />
    </div>
  );
};

const columnsOf = (cells: string[]) => cells.map((text, column) => ({ column, text }));

export const CsvTable = ({
  rows,
  limit,
  label,
}: {
  rows: string[][];
  limit?: number;
  label: string;
}) => {
  const [header = [], ...body] = rows;

  const shown = (limit === undefined ? body : body.slice(0, limit)).map((cells, line) => ({
    line,
    cells: columnsOf(cells),
  }));

  return (
    <table aria-label={label} className="w-full border-collapse text-xs">
      <thead>
        <tr>
          {columnsOf(header).map((cell) => (
            <th
              key={cell.column}
              scope="col"
              className="border-b px-2 py-1.5 text-left font-medium text-muted-foreground"
            >
              {cell.text}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {shown.map((row) => (
          <tr key={row.line}>
            {row.cells.map((cell) => (
              <td
                key={cell.column}
                className={cn(
                  'border-b px-2 py-1.5 align-top',
                  isNumeric(cell.text) && 'text-right tabular-nums',
                )}
              >
                {cell.text}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
};
