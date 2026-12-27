import { describe, expect, it } from 'vite-plus/test';
import { getCloudflareStreamBase, parseVideoEmbedUrl } from './videoEmbed';

describe('video embeds', () => {
  it.each([
    ' https://www.youtube.com/watch?list=one&v=Ab_3-dE5f67&t=3 ',
    'http://youtube.com/embed/Ab_3-dE5f67',
    'youtube.com/shorts/Ab_3-dE5f67/',
    'https://youtu.be/Ab_3-dE5f67#start',
  ])('uses the video ID rather than the surrounding query in %s', (url) => {
    expect(parseVideoEmbedUrl(url)).toEqual({
      provider: 'youtube',
      embedUrl: 'https://www.youtube.com/embed/Ab_3-dE5f67',
      thumbnailUrl: 'https://img.youtube.com/vi/Ab_3-dE5f67/hqdefault.jpg',
    });
  });

  it.each(['vimeo.com/123456', 'https://player.vimeo.com/video/123456?autoplay=1'])(
    'embeds %s without guessing a thumbnail',
    (url) => {
      expect(parseVideoEmbedUrl(url)).toEqual({
        provider: 'vimeo',
        embedUrl: 'https://player.vimeo.com/video/123456',
      });
    },
  );

  it.each([
    '  ',
    'youtu.be/Ab_3-dE5f6',
    'youtu.be/Ab_3-dE5f678',
    'vimeo.com/123x',
    'example.org/vimeo.com/123',
  ])('rejects an incomplete ID or unrelated host: %s', (url) => {
    expect(parseVideoEmbedUrl(url)).toBeNull();
  });

  it('keeps the customer and video ID but drops the HLS path', () => {
    const base = 'https://customer-demo.cloudflarestream.com/video-id';
    expect(getCloudflareStreamBase(base + '/manifest/video.m3u8')).toBe(base);
    expect(getCloudflareStreamBase('https://customer-demo.cloudflarestream.com/')).toBeNull();
    expect(getCloudflareStreamBase('https://example.org/video-id/manifest/video.m3u8')).toBeNull();
  });
});
