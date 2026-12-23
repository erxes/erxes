import { describe, expect, it } from 'vite-plus/test';
import { getCloudflareStreamBase } from './videoEmbed';

describe('Cloudflare Stream video URLs', () => {
  it('returns the video base for a Stream playback URL', () => {
    expect(
      getCloudflareStreamBase(
        'https://CUSTOMER-x1.cloudflarestream.com/abc/manifest/video.m3u8?token=example',
      ),
    ).toBe('https://customer-x1.cloudflarestream.com/abc');
  });

  it.each([
    '',
    'https://customer-x.cloudflarestream.com/',
    'http://customer-x.cloudflarestream.com/abc',
    'https://user:pass@customer-x.cloudflarestream.com/abc',
    'https://customer-x@evil.example#.cloudflarestream.com/abc',
    'https://customer-x.evil.example?.cloudflarestream.com/abc',
  ])('does not embed %j', (url) => {
    expect(getCloudflareStreamBase(url)).toBeNull();
  });
});
