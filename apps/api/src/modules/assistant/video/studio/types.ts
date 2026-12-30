import {
  VIDEO_ASPECTS,
  VIDEO_CHART_KINDS,
  VIDEO_FLOW_KINDS,
  VIDEO_THEMES,
  VIDEO_TONES,
} from '@erxes/core-db/enums';
import { z } from 'zod';

const MAX_VIDEO_SECONDS = 90;

const SceneDuration = z.number().min(1.5).max(20).default(4);

const Tone = z.enum(VIDEO_TONES);

const TitleScene = z.object({
  type: z.literal('title'),
  durationSeconds: SceneDuration,
  eyebrow: z.string().trim().max(40).optional(),
  heading: z.string().trim().min(1).max(70),
  subtitle: z.string().trim().max(90).optional(),
  badge: z.string().trim().max(32).optional(),
});

const MetricItemSchema = z.object({
  label: z.string().trim().min(1).max(32),
  value: z.string().trim().min(1).max(24),
  change: z.string().trim().max(24).optional(),
  tone: Tone.optional(),
});

const MetricsScene = z.object({
  type: z.literal('metrics'),
  durationSeconds: SceneDuration,
  heading: z.string().trim().min(1).max(60),
  caption: z.string().trim().max(80).optional(),
  items: z.array(MetricItemSchema).min(1).max(6),
});

const ChartItemSchema = z.object({
  label: z.string().trim().min(1).max(24),
  value: z.number(),
});

const ChartScene = z.object({
  type: z.literal('chart'),
  durationSeconds: SceneDuration,
  heading: z.string().trim().min(1).max(60),
  kind: z.enum(VIDEO_CHART_KINDS),
  unit: z.string().trim().max(12).optional(),
  items: z.array(ChartItemSchema).min(2).max(8),
});

const TableScene = z.object({
  type: z.literal('table'),
  durationSeconds: SceneDuration,
  heading: z.string().trim().min(1).max(60),
  columns: z.array(z.string().trim().min(1).max(24)).min(2).max(5),
  rows: z
    .array(z.array(z.string().trim().max(40)).min(1).max(5))
    .min(1)
    .max(6),
  highlightRow: z.number().int().min(1).max(6).optional(),
});

const FlowStepSchema = z.object({
  label: z.string().trim().min(1).max(36),
  kind: z.enum(VIDEO_FLOW_KINDS).optional(),
  tag: z.string().trim().max(20).optional(),
});

const FlowScene = z.object({
  type: z.literal('flow'),
  durationSeconds: SceneDuration,
  heading: z.string().trim().min(1).max(60),
  steps: z.array(FlowStepSchema).min(2).max(6),
});

const CodeScene = z.object({
  type: z.literal('code'),
  durationSeconds: SceneDuration,
  heading: z.string().trim().min(1).max(60),
  filename: z.string().trim().max(48).optional(),
  lines: z.array(z.string().max(120)).min(1).max(12),
  spotlightLines: z.array(z.number().int().min(1).max(12)).max(12).optional(),
  callout: z.string().trim().max(80).optional(),
});

const CompareColumnSchema = z.object({
  title: z.string().trim().min(1).max(32),
  badge: z.string().trim().max(24).optional(),
  items: z.array(z.string().trim().min(1).max(52)).min(1).max(5),
});

const CompareScene = z.object({
  type: z.literal('compare'),
  durationSeconds: SceneDuration,
  heading: z.string().trim().min(1).max(60),
  left: CompareColumnSchema,
  right: CompareColumnSchema,
  delta: z.string().trim().max(32).optional(),
});

const CalloutScene = z.object({
  type: z.literal('callout'),
  durationSeconds: SceneDuration,
  eyebrow: z.string().trim().max(40).optional(),
  heading: z.string().trim().min(1).max(75),
  tags: z.array(z.string().trim().min(1).max(28)).max(4).optional(),
});

const VideoScene = z.discriminatedUnion('type', [
  TitleScene,
  MetricsScene,
  ChartScene,
  TableScene,
  FlowScene,
  CodeScene,
  CompareScene,
  CalloutScene,
]);

export type StudioTheme = (typeof VIDEO_THEMES)[number];

export type StudioAspect = (typeof VIDEO_ASPECTS)[number];

export type StudioTone = (typeof VIDEO_TONES)[number];

export type TitleSceneData = z.infer<typeof TitleScene>;

export type MetricItem = z.infer<typeof MetricItemSchema>;

export type MetricsSceneData = z.infer<typeof MetricsScene>;

export type ChartItem = z.infer<typeof ChartItemSchema>;

export type ChartSceneData = z.infer<typeof ChartScene>;

export type TableSceneData = z.infer<typeof TableScene>;

export type FlowStepItem = z.infer<typeof FlowStepSchema>;

export type FlowSceneData = z.infer<typeof FlowScene>;

export type CodeSceneData = z.infer<typeof CodeScene>;

export type CompareColumn = z.infer<typeof CompareColumnSchema>;

export type CompareSceneData = z.infer<typeof CompareScene>;

export type CalloutSceneData = z.infer<typeof CalloutScene>;

export type StudioScene = z.infer<typeof VideoScene>;

export interface StudioProps extends Record<string, unknown> {
  title: string;
  theme: StudioTheme;
  aspect: StudioAspect;
  fps: number;
  watermark?: string | undefined;
  audioUrl?: string | undefined;
  scenes: StudioScene[];
}

export const VIDEO_DIMENSIONS: Record<StudioAspect, { width: number; height: number }> = {
  '16:9': { width: 1280, height: 720 },
  '9:16': { width: 720, height: 1280 },
  '1:1': { width: 1080, height: 1080 },
};

export const sceneFrames = (scene: StudioScene, fps: number) =>
  Math.max(Math.round(scene.durationSeconds * fps), Math.round(fps * 1.5));

export const totalDurationFrames = (scenes: readonly StudioScene[], fps: number) =>
  scenes.reduce((total, scene) => total + sceneFrames(scene, fps), 0);

export const RenderVideoInput = z
  .object({
    path: z
      .string()
      .trim()
      .min(5)
      .max(200)
      .refine((value) => value.toLowerCase().endsWith('.mp4'), 'Output path must end with .mp4')
      .describe('Relative workspace path ending with .mp4, such as "videos/weekly-brief.mp4"'),
    title: z
      .string()
      .trim()
      .min(1)
      .max(80)
      .describe('Short title shown in the player and saved as file metadata'),
    theme: z
      .enum(VIDEO_THEMES)
      .default('obsidian')
      .describe(
        'Visual palette: obsidian (dark warm), paper (light editorial), midnight (deep slate)',
      ),
    aspect: z
      .enum(VIDEO_ASPECTS)
      .default('16:9')
      .describe('Frame aspect ratio: 16:9 landscape, 9:16 vertical, 1:1 square'),
    fps: z.number().int().min(24).max(60).default(30).describe('Frames per second (default 30)'),
    watermark: z
      .string()
      .trim()
      .max(36)
      .optional()
      .describe('Short corner label such as the brand or report name'),
    audioPath: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .optional()
      .describe('Optional workspace audio file (.mp3 or .wav) to mix as voiceover or soundtrack'),
    scenes: z
      .array(VideoScene)
      .min(1)
      .max(12)
      .describe('Ordered scenes (1-12). Keep every label and heading short so frames stay clean.'),
  })
  .superRefine((data, ctx) => {
    const totalSeconds = totalDurationFrames(data.scenes, data.fps) / data.fps;

    if (totalSeconds > MAX_VIDEO_SECONDS) {
      ctx.addIssue({
        code: 'custom',
        path: ['scenes'],
        message: `Total video duration (${Math.round(totalSeconds)}s) exceeds ${MAX_VIDEO_SECONDS}s limit`,
      });
    }
  });

export type RenderVideoInput = z.infer<typeof RenderVideoInput>;

export const toStudioProps = (input: RenderVideoInput, audioUrl?: string): StudioProps => ({
  title: input.title,
  theme: input.theme,
  aspect: input.aspect,
  fps: input.fps,
  watermark: input.watermark,
  audioUrl,
  scenes: input.scenes,
});
