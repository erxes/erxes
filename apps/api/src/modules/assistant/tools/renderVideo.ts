import { agentTool } from '~/modules/agents/tool';
import { createWorkspace } from '~/modules/agents/workspace/workspace.service';
import { workspaceViewPath } from '~/modules/agents/workspace/workspaceDoc';
import type { WorkspaceToolScope } from '~/modules/agents/workspace/workspaceTools';
import { renderStudioVideo } from '../video/renderVideo';
import { RenderVideoInput, toStudioProps } from '../video/studio/types';

const AUDIO_TYPES = new Set(['audio/mpeg', 'audio/wav', 'audio/mp4', 'audio/ogg', 'audio/webm']);

export const renderVideoTool = (scope: WorkspaceToolScope) =>
  agentTool({
    name: 'renderVideo',
    description:
      'Render an animated H.264 MP4 video using the built-in Remotion studio from structured visual scenes (title, metrics, chart, table, flow, code, compare, callout) and save it to the thread workspace. Returns viewPath for embedding directly in an A2UI Video component and downloadPath for saving. Load the create-video skill before designing a video.',
    input: RenderVideoInput,
    execute: async (input, call) => {
      const workspace = createWorkspace(
        { ...scope, caller: () => scope.caller(call) },
        call.api,
        call.context,
      );

      let audio: { bytes: Buffer; contentType: string } | undefined;

      if (input.audioPath) {
        const read = await workspace.readBytes(input.audioPath);

        if (!read.ok) throw new Error(read.message);

        if (!AUDIO_TYPES.has(read.entry.contentType)) {
          throw new Error(
            `Audio file must be MP3, WAV, OGG, or WebM (got ${read.entry.contentType})`,
          );
        }

        audio = { bytes: read.body, contentType: read.entry.contentType };
      }

      const rendered = await renderStudioVideo(toStudioProps(input), audio, call.signal);

      const saved = await workspace.writeBytes(input.path, rendered.bytes, {
        contentType: 'video/mp4',
        summary: `${input.title} (${rendered.durationSeconds}s ${input.aspect})`,
      });

      if (!saved.ok) throw new Error(saved.message);

      return {
        ok: true as const,
        path: saved.path,
        fileId: saved.fileId,
        size: saved.size,
        durationSeconds: rendered.durationSeconds,
        width: rendered.width,
        height: rendered.height,
        fps: rendered.fps,
        aspect: input.aspect,
        viewPath: workspaceViewPath(saved.fileId),
        downloadPath: saved.downloadPath,
      };
    },
  });
