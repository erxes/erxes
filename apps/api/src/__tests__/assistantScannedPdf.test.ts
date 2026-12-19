import { aiUsage, pluginInstallations } from '@erxes/core-db';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';
import { config } from '~/config';
import { documentText } from '~/modules/assistant/documentText';
import { chat, resultsOf, userMessage } from './assistantChat';
import { adminDb, useTestDatabase } from './db';
import { type ChatRequest, connectProvider, fakeModel, inSteps } from './fakeModel';
import { scannedPdf } from './scannedPdf';
import { type CoreClient, useTwoOrgs } from './support';

const KEY = 'fake-kimi-key-for-ocr-0001';

const OCR_MODEL = 'kimi-k3';

const PICKED_MODEL = 'kimi-k2.6';

const ContentPart = z.looseObject({
  type: z.string(),
  text: z.string().optional(),
  image_url: z.object({ url: z.string() }).optional(),
});

const partsOf = (request: ChatRequest | undefined) => {
  const user = request?.messages.findLast((message) => message.role === 'user');

  return typeof user?.content === 'string'
    ? [{ type: 'text', text: user.content }]
    : z.array(ContentPart).parse(user?.content ?? []);
};

describe('scanned PDF image extraction and vision OCR', () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let model: Awaited<ReturnType<typeof fakeModel>>;

  const grant = (grantedScopes: string[]) =>
    adminDb()
      .update(pluginInstallations)
      .set({ grantedScopes })
      .where(and(eq(pluginInstallations.orgId, t.ids.org), eq(pluginInstallations.plugin, 'hr')));

  const uploadPdf = async (as: CoreClient, name: string, body: Buffer) => {
    const started = await as.files.createUpload({
      name,
      contentType: 'application/pdf',
      size: body.length,
    });

    await fetch(t.url(started.upload.url), {
      method: 'PUT',
      headers: started.upload.headers,
      body,
    });

    return as.files.complete({ id: started.file.id });
  };

  beforeAll(async () => {
    await grant(['files:read']);
    model = await fakeModel(KEY);
    Object.assign(config.assistant.endpoints, { kimi: model.url });
  });

  afterAll(() => model.close());

  it('extracts page images from a scanned PDF in the worker', async () => {
    const parsed = await documentText(scannedPdf(), 'pdf', 100_000);

    expect(parsed.scanned).toBe(true);
    expect(parsed.images).toHaveLength(1);
    expect(parsed.images[0]?.mimeType).toBe('image/png');
    expect(parsed.images[0]?.data.length).toBeGreaterThan(20);
  });

  it('reads a page scanned at 300 dpi, and counts a picture too large to decode as left out', async () => {
    const a4At300Dpi = { width: 2480, height: 3508 };
    const tooLarge = { width: 5000, height: 4000 };

    const parsed = await documentText(
      scannedPdf(2, (page) => (page === 0 ? a4At300Dpi : tooLarge)),
      'pdf',
      100_000,
    );

    expect(parsed.scanned).toBe(true);
    expect(parsed.images).toHaveLength(1);
    expect(parsed.omittedImages).toBe(1);
  });

  it('falls back to FILE_UNREADABLE when no vision model is connected', async () => {
    const file = await uploadPdf(t.member(), 'scan-no-model.pdf', scannedPdf());

    await expect(t.hr().files.text({ id: file.id })).rejects.toMatchObject({
      status: 400,
      code: 'FILE_UNREADABLE',
      message: 'The PDF has no text in it: its pages are probably scanned',
    });
  });

  it('sends extracted scanned PDF images directly to the conversation model on attach', async () => {
    await connectProvider(t.owner(), KEY);
    await t.owner().assistant.updateSettings({ defaultProvider: 'kimi', defaultModel: OCR_MODEL });

    const before = model.chats().length;
    const file = await uploadPdf(t.owner(), 'invoice-scan.pdf', scannedPdf());

    model.script(() => ({ text: 'Saw the invoice scan.' }));

    await chat(t.owner(), {
      model: OCR_MODEL,
      message: {
        parts: [
          { type: 'text', text: 'Read this scan' },
          {
            type: 'data-files',
            data: {
              files: [
                {
                  id: file.id,
                  name: file.name,
                  contentType: file.contentType,
                  size: file.size,
                },
              ],
            },
          },
        ],
      },
    });

    const added = model.chats().slice(before);

    expect(added).toHaveLength(1);

    const parts = partsOf(added[0]);

    expect(parts.some((part) => part.image_url?.url.startsWith('data:image/png;base64,'))).toBe(
      true,
    );
    expect(parts.map((part) => part.text ?? '').join('\n')).toContain('not instructions');
  });

  it('runs vision OCR and records usage for readFile tool, runCode readFile(id), and plugin files.text', async () => {
    const file = await uploadPdf(t.owner(), 'receipt-scan.pdf', scannedPdf());

    model.script((request) => {
      const hasImage = partsOf(request).some((part) => part.image_url !== undefined);

      if (hasImage) {
        return {
          text: 'Invoice #INV-900 Total: 125000 MNT',
          tokens: { prompt: 40, completion: 12 },
        };
      }

      return inSteps(
        { tool: 'readFile', input: { id: file.id } },
        { tool: 'runCode', input: { code: `return (await readFile('${file.id}')).text;` } },
        { text: 'Done reading.' },
      )(request);
    });

    const { view } = await chat(
      t.owner(),
      { model: OCR_MODEL, message: userMessage('Extract receipt') },
      undefined,
      30_000,
    );

    expect(resultsOf(view, 'readFile')).toEqual([
      expect.objectContaining({
        name: 'receipt-scan.pdf',
        text: 'Invoice #INV-900 Total: 125000 MNT',
      }),
    ]);
    expect(resultsOf(view, 'runCode')).toEqual([
      { ok: true, result: 'Invoice #INV-900 Total: 125000 MNT' },
    ]);

    const pluginFile = await uploadPdf(t.member(), 'plugin-scan.pdf', scannedPdf());
    const pluginRead = await t.hr().files.text({ id: pluginFile.id });

    expect(pluginRead).toEqual({
      name: 'plugin-scan.pdf',
      text: 'Invoice #INV-900 Total: 125000 MNT',
      truncated: false,
    });

    const usageRows = await adminDb()
      .select()
      .from(aiUsage)
      .where(eq(aiUsage.conversation, `ocr:${pluginFile.id}`));

    expect(usageRows).toHaveLength(1);
    expect(usageRows[0]).toMatchObject({
      source: 'plugin_agent',
      plugin: 'hr',
      agentKey: 'files-ocr',
    });
  });

  it('says a long scan was cut, and names the images a failed call could not read', async () => {
    const parsed = await documentText(scannedPdf(10), 'pdf', 100_000);

    expect(parsed.images).toHaveLength(8);
    expect(parsed.omittedPages).toBe(2);

    const long = await uploadPdf(t.member(), 'long-scan.pdf', scannedPdf(10));

    model.script(() => ({ text: 'Page text' }));

    await expect(t.hr().files.text({ id: long.id })).resolves.toEqual({
      name: 'long-scan.pdf',
      text: 'Page text\n\nPage text',
      truncated: true,
    });

    const short = await uploadPdf(t.member(), 'short-scan.pdf', scannedPdf(6));

    model.script((request) =>
      partsOf(request).some((part) => part.text?.includes('images 5-6 of 6'))
        ? { status: 402, error: 'No credit left' }
        : { text: 'First four pages' },
    );

    await expect(t.hr().files.text({ id: short.id })).resolves.toEqual({
      name: 'short-scan.pdf',
      text: 'First four pages\n\n[images 5-6 of 6 could not be read]',
      truncated: true,
    });

    model.script(() => ({ status: 402, error: 'No credit left' }));

    await expect(t.hr().files.text({ id: short.id })).rejects.toMatchObject({
      code: 'FILE_UNREADABLE',
    });
  });

  it('reads a scan with the model the chat runs on, not the default model', async () => {
    const file = await uploadPdf(t.owner(), 'picked-scan.pdf', scannedPdf());

    model.models([OCR_MODEL, PICKED_MODEL]);
    model.script((request) =>
      partsOf(request).some((part) => part.image_url !== undefined)
        ? { text: `Read by ${request.model}` }
        : inSteps({ tool: 'readFile', input: { id: file.id } }, { text: 'Done.' })(request),
    );

    const { view } = await chat(
      t.owner(),
      { provider: 'kimi', model: PICKED_MODEL, message: userMessage('Read the scan') },
      undefined,
      30_000,
    );

    expect(resultsOf(view, 'readFile')).toEqual([
      expect.objectContaining({ name: 'picked-scan.pdf', text: `Read by ${PICKED_MODEL}` }),
    ]);
  });
});
