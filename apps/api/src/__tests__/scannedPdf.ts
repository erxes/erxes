import { deflateSync } from 'node:zlib';

const TINY = { width: 2, height: 2 };

/** One page's picture: a flat colour of its own, compressed as a scanner's lossless output is. */
const picture = (page: number, { width, height }: { width: number; height: number }) => {
  const raw = Buffer.alloc(width * height * 3, 255);

  raw[1] = page * 20;

  const pixels = deflateSync(raw);

  return Buffer.concat([
    Buffer.from(
      `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length ${pixels.length} >>\nstream\n`,
    ),
    pixels,
    Buffer.from('\nendstream'),
  ]);
};

/**
 * A valid PDF whose every page is one image of its own, with no text: 2x2 pixels, or the size
 * `sizeOf` gives the page (counted from 0).
 */
export const scannedPdf = (pages = 1, sizeOf: (page: number) => typeof TINY = () => TINY) => {
  const draw = Buffer.from('q 200 0 0 200 0 0 cm /Im0 Do Q');
  const pageIds = Array.from({ length: pages }, (_, index) => 3 + index * 3);

  const objects: Buffer[] = [
    Buffer.from('<< /Type /Catalog /Pages 2 0 R >>'),
    Buffer.from(
      `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages} >>`,
    ),
    ...pageIds.flatMap((id, index) => [
      Buffer.from(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Resources << /XObject << /Im0 ${id + 1} 0 R >> >> /Contents ${id + 2} 0 R >>`,
      ),
      picture(index, sizeOf(index)),
      Buffer.concat([
        Buffer.from(`<< /Length ${draw.length} >>\nstream\n`),
        draw,
        Buffer.from('\nendstream'),
      ]),
    ]),
  ];

  const chunks: Buffer[] = [Buffer.from('%PDF-1.4\n')];
  let offset = chunks[0]?.length ?? 0;

  const entries = objects.map((object, index) => {
    const line = `${String(offset).padStart(10, '0')} 00000 n \n`;

    const part = Buffer.concat([
      Buffer.from(`${index + 1} 0 obj\n`),
      object,
      Buffer.from('\nendobj\n'),
    ]);

    chunks.push(part);
    offset += part.length;

    return line;
  });

  const xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${entries.join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${offset}\n%%EOF\n`;

  chunks.push(Buffer.from(xref));

  return Buffer.concat(chunks);
};
