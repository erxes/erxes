import { describe, expect, it } from 'vite-plus/test';
import { BUILT_IN_SKILLS, TEAM_SKILLS } from '~/modules/agents/skills/builtIn';
import { safeUiBody, uiParts } from '~/modules/assistant/ui';
import { renderStudioVideo } from '~/modules/assistant/video/renderVideo';
import { RenderVideoInput, toStudioProps } from '~/modules/assistant/video/studio/types';
import { useTestDatabase } from './db';
import { useTwoOrgs } from './support';

describe('Remotion video studio and built-in A2UI skills', () => {
  useTestDatabase();

  const t = useTwoOrgs();

  it('registers a2ui-design and create-video skills for assistant and AI employees', () => {
    const builtInNames = BUILT_IN_SKILLS.map((skill) => skill.name);
    const teamNames = TEAM_SKILLS.map((skill) => skill.name);

    expect(builtInNames).toContain('a2ui-design');
    expect(builtInNames).toContain('create-video');
    expect(teamNames).toContain('a2ui-design');
    expect(teamNames).toContain('create-video');
  });

  it('validates renderVideo input bounds and A2UI Video surface syntax', () => {
    expect(
      RenderVideoInput.safeParse({
        path: 'videos/brief.mov',
        title: 'Brief',
        scenes: [{ type: 'title', durationSeconds: 2, heading: 'Hello' }],
      }).success,
    ).toBe(false);

    expect(
      RenderVideoInput.safeParse({
        path: 'videos/too-long.mp4',
        title: 'Too long',
        scenes: Array.from({ length: 6 }, () => ({
          type: 'title' as const,
          durationSeconds: 18,
          heading: 'Long scene',
        })),
      }).success,
    ).toBe(false);

    const reply = [
      '<a2ui>',
      'surface("demo-video")',
      'root = Video("/core/v1/files/F123/download", "Weekly Brief", "6s · 9:16", _, "9:16")',
      '</a2ui>',
    ].join('\n');

    expect(safeUiBody(reply)).toBe(reply);
    expect(uiParts(reply).some((part) => part.type === 'a2ui')).toBe(true);
    expect(safeUiBody('Intro\n\n<a2ui>\nsurface("broken")\nroot = Text("hi")')).toBe('Intro');
  });

  it('renders a real H.264 MP4 via Remotion and streams it with HTTP Range 206', async () => {
    const parsed = RenderVideoInput.parse({
      path: 'videos/smoke.mp4',
      title: 'Q4 Snapshot',
      theme: 'obsidian',
      aspect: '16:9',
      fps: 24,
      scenes: [
        {
          type: 'title',
          durationSeconds: 1.5,
          eyebrow: 'Q4 BRIEF',
          heading: 'Revenue Up 18%',
          badge: 'Live Data',
        },
        {
          type: 'metrics',
          durationSeconds: 1.5,
          heading: 'Key Metrics',
          items: [
            { label: 'Revenue', value: '$4.2M', change: '+18%', tone: 'good' },
            { label: 'Deals', value: '142', change: '+9%', tone: 'info' },
          ],
        },
      ],
    });

    const rendered = await renderStudioVideo(toStudioProps(parsed));

    expect(rendered.width).toBe(1280);
    expect(rendered.height).toBe(720);
    expect(rendered.fps).toBe(24);
    expect(rendered.durationSeconds).toBe(3);
    expect(rendered.bytes.length).toBeGreaterThan(10_000);
    // ISO Base Media File Format header contains the `ftyp` box right after the 4-byte box size.
    expect(rendered.bytes.subarray(4, 8).toString('ascii')).toBe('ftyp');

    const started = await t.member().files.createUpload({
      name: 'smoke.mp4',
      contentType: 'video/mp4',
      size: rendered.bytes.length,
    });

    const put = await fetch(t.url(started.upload.url), {
      method: 'PUT',
      headers: started.upload.headers,
      body: new Uint8Array(rendered.bytes),
    });

    expect(put.status).toBe(204);

    const done = await t.member().files.complete({ id: started.file.id });

    const partial = await fetch(t.url(done.url), {
      headers: { ...t.headers(await t.token()), Range: 'bytes=0-511' },
    });

    expect(partial.status).toBe(206);
    expect(partial.headers.get('accept-ranges')).toBe('bytes');
    expect(partial.headers.get('content-type')).toBe('video/mp4');
    expect(partial.headers.get('content-range')).toBe(`bytes 0-511/${rendered.bytes.length}`);
    expect(Buffer.from(await partial.arrayBuffer())).toEqual(rendered.bytes.subarray(0, 512));
  }, 120_000);
});
