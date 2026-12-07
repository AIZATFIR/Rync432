import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('YouTube Music chart route', () => {
  it('exposes a server route backed by the API adapter', () => {
    const apiPath = fileURLToPath(new URL('../api/yt-chart.js', import.meta.url));
    const serverPath = fileURLToPath(new URL('../server/server.js', import.meta.url));

    expect(existsSync(apiPath)).toBe(true);
    expect(readFileSync(serverPath, 'utf8')).toContain("reqUrl === '/api/yt-chart'");
  });

  it('returns a cached Indonesia music chart with mapped play-ready tracks', async () => {
    vi.stubEnv('YOUTUBE_DATA_API_KEY', 'test-key');
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ items: [{
        id: 'abcdefghijk',
        snippet: { title: 'Song', channelTitle: 'Artist', thumbnails: { high: { url: 'https://img.test/cover.jpg' } } },
        contentDetails: { duration: 'PT3M7S' }
      }] })
    });
    vi.stubGlobal('fetch', fetchMock);
    const { default: handler } = await import('../api/yt-chart.js');
    const res = {
      headers: {},
      setHeader(name, value) { this.headers[name] = value; },
      status(code) { this.statusCode = code; return this; },
      json(body) { this.body = body; return this; }
    };

    await handler({ method: 'GET', query: { region: 'ID' } }, res);

    expect(res.statusCode).toBe(200);
    expect(res.body.results).toEqual([expect.objectContaining({
      id: 'abcdefghijk', title: 'Song', channel: 'Artist', duration: 187,
      durationText: '3:07', url: 'https://www.youtube.com/watch?v=abcdefghijk'
    })]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(decodeURIComponent(fetchMock.mock.calls[0][0].search)).toContain('regionCode=ID');
  });

  it('does not expose the key and reports missing configuration clearly', async () => {
    vi.stubEnv('YOUTUBE_DATA_API_KEY', '');
    const { default: handler } = await import('../api/yt-chart.js');
    const res = {
      setHeader(name, value) { this.headers ||= {}; this.headers[name] = value; },
      status(code) { this.statusCode = code; return this; },
      json(body) { this.body = body; return this; }
    };

    await handler({ method: 'GET', query: { region: 'ID' } }, res);

    expect(res.statusCode).toBe(503);
    expect(res.body).toEqual({ error: 'PROVIDER_NOT_CONFIGURED', retryable: false });
    expect(JSON.stringify(res.body)).not.toContain('test-key');
    expect(res.headers['Cache-Control']).toBe('no-store');
  });
});
