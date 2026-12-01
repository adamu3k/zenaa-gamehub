/**
 * v1.6 — home page slides & gallery (uploaded pictures/videos), Live & videos (YouTube without a key),
 * and the staff match history used to find and correct old results.
 */
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { ensureAdmin } from '../src/bootstrap.js';
import { openDatabase, type DbHandle } from '../src/db/index.js';
import { ManualClock } from '../src/lib/clock.js';
import { Bus } from '../src/realtime/bus.js';
import { channelRef, liveEmbed, liveFromPage, parseChannelFeed, parseRange, youtubeId } from '../src/services/site.js';

let handle: DbHandle;
let app: FastifyInstance;
const clock = new ManualClock(Date.parse('2026-12-01T12:00:00Z'));
let admin = '';
let cashier = '';
const calls: string[] = [];
let liveNow = false;

const CH = 'UCabcdefghijklmnopqrstuv';
const FEED = `<?xml version="1.0"?><feed xmlns:yt="http://www.youtube.com/xml/schemas/2015"><title>ZMG TV</title>
<entry><id>yt:video:AAAAAAAAAAA</id><yt:videoId>AAAAAAAAAAA</yt:videoId><title>FC final &amp; prizes</title><published>2026-11-30T10:00:00+00:00</published></entry>
<entry><id>yt:video:BBBBBBBBBBB</id><yt:videoId>BBBBBBBBBBB</yt:videoId><title>Racing night</title><published>2026-11-20T10:00:00+00:00</published></entry>
</feed>`;
const fakeFetch: typeof fetch = async (input) => {
  const url = String(input);
  calls.push(url);
  if (url === 'https://www.youtube.com/@zmgtv') return new Response(`<html><link rel="canonical" href="https://www.youtube.com/channel/${CH}"></html>`);
  if (url.includes('/feeds/videos.xml')) return new Response(FEED);
  if (url.endsWith('/live'))
    return new Response(liveNow ? '<link rel="canonical" href="https://www.youtube.com/watch?v=LLLLLLLLLLL">"isLiveNow":true' : `<link rel="canonical" href="https://www.youtube.com/channel/${CH}">`);
  return new Response('nope', { status: 404 });
};

async function call(token: string, method: string, url: string, payload?: unknown, headers: Record<string, string> = {}) {
  const res = await app.inject({ method: method as any, url, payload: payload as any, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers } });
  let body: any;
  try {
    body = res.json();
  } catch {
    body = res.rawPayload;
  }
  return { status: res.statusCode, body, headers: res.headers, raw: res.rawPayload };
}
const ok = async (token: string, method: string, url: string, payload?: unknown, headers?: Record<string, string>) => {
  const r = await call(token, method, url, payload, headers);
  if (r.status !== 200) throw new Error(`${method} ${url} → ${r.status} ${JSON.stringify(r.body)}`);
  return r.body;
};
const PNG = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex');

beforeAll(async () => {
  handle = await openDatabase({ pgliteDir: null });
  app = await buildApp({ db: handle.db, clock, bus: new Bus(), fetch: fakeFetch } as any, { jwtSecret: 'test-secret-test-secret-test-secret-123' });
  await ensureAdmin(handle.db, 'admin', 'admin-pass-123');
  admin = (await ok('', 'POST', '/api/auth/login', { username: 'admin', password: 'admin-pass-123' })).token;
  await ok(admin, 'POST', '/api/staff', { username: 'cash1', fullName: 'Cash One', role: 'cashier', password: 'cashier-pass-123' });
  cashier = (await ok('', 'POST', '/api/auth/login', { username: 'cash1', password: 'cashier-pass-123' })).token;
});

afterAll(async () => {
  await app?.close();
  await handle?.close();
});

describe('pictures and videos for the home page', () => {
  let pic = '';
  let vid = '';
  it('uploads a picture and a video (settings.manage only) and serves them publicly', async () => {
    expect((await call(cashier, 'POST', '/api/site-media?name=team.png', PNG, { 'content-type': 'image/png' })).status).toBe(403);
    expect((await call(admin, 'POST', '/api/site-media?name=x.exe', Buffer.from('MZ'), { 'content-type': 'application/octet-stream' })).status).toBeGreaterThanOrEqual(400);
    const up = await ok(admin, 'POST', '/api/site-media?name=team.png', PNG, { 'content-type': 'image/png' });
    expect(up).toMatchObject({ kind: 'image', mime: 'image/png', size: PNG.length, name: 'team.png' });
    pic = up.url;
    const got = await call('', 'GET', pic);
    expect(got.status).toBe(200);
    expect(got.headers['content-type']).toBe('image/png');
    expect(Buffer.compare(got.raw, PNG)).toBe(0);

    const video = Buffer.alloc(5000, 7);
    vid = (await ok(admin, 'POST', '/api/site-media?name=goal.mp4', video, { 'content-type': 'video/mp4' })).url;
    // Phones and Safari ask for parts of a video.
    const part = await call('', 'GET', vid, undefined, { range: 'bytes=100-199' });
    expect(part.status).toBe(206);
    expect(part.headers['content-range']).toBe('bytes 100-199/5000');
    expect(part.raw.length).toBe(100);
    expect((await call('', 'GET', vid, undefined, { range: 'bytes=9000-' })).status).toBe(416);
    expect((await call('', 'GET', '/api/public/media/00000000-0000-0000-0000-000000000000')).status).toBe(404);
  });

  it('slides and gallery are saved in the website settings and shown on the public site', async () => {
    const s = await ok(admin, 'GET', '/api/settings');
    await ok(admin, 'PUT', '/api/settings', {
      ...s,
      website: {
        ...s.website,
        slides: [{ image: pic, title: 'Friday FC Cup', text: 'GHS 500 prize', buttonLabel: 'Join', buttonLink: '/portal/cups' }, { image: pic }],
        gallery: [
          { type: 'image', src: pic, caption: 'Our champions', group: 'Players' },
          { type: 'video', src: vid, caption: 'Last minute goal', group: 'Events' },
          { type: 'youtube', src: 'https://youtu.be/AAAAAAAAAAA', caption: 'Highlights' },
        ],
      },
    });
    const site = await ok('', 'GET', '/api/public/site');
    expect(site.website.slides).toHaveLength(2);
    expect(site.website.slides[1]).toMatchObject({ image: pic, title: '', video: '' });
    expect(site.website.gallery.map((g: any) => g.group)).toEqual(['Players', 'Events', '']);

    // Only uploaded files or https links.
    for (const bad of ['javascript:alert(1)', 'http://plain.example/x.png', '/etc/passwd']) {
      const r = await call(admin, 'PUT', '/api/settings', { ...s, website: { ...s.website, gallery: [{ type: 'image', src: bad }] } });
      expect(r.status).toBe(400);
    }
  });

  it('a file still on the home page cannot be deleted; unused old uploads are cleaned up on save', async () => {
    const list = await ok(admin, 'GET', '/api/site-media');
    expect(list.files).toBe(2);
    expect(list.items.every((f: any) => f.used)).toBe(true);
    expect((await call(admin, 'DELETE', `/api/site-media/${pic.split('/').pop()}`)).status).toBe(400);

    const spare = await ok(admin, 'POST', '/api/site-media?name=spare.png', PNG, { 'content-type': 'image/png' });
    const s = await ok(admin, 'GET', '/api/settings');
    await ok(admin, 'PUT', '/api/settings', s);
    // Just uploaded (maybe not saved yet): kept.
    expect((await call('', 'GET', spare.url)).status).toBe(200);
    clock.advance(2 * 86_400_000);
    await ok(admin, 'PUT', '/api/settings', s);
    expect((await ok(admin, 'GET', '/api/site-media')).items.map((f: any) => f.id)).not.toContain(spare.id);
    expect((await call('', 'GET', pic)).status).toBe(200);
  });
});

describe('live & videos', () => {
  it('reads the YouTube channel from its @handle, shows featured + newest videos, finds the live stream', async () => {
    let r = await ok('', 'GET', '/api/public/live');
    expect(r).toMatchObject({ live: null, videos: [] });

    const s = await ok(admin, 'GET', '/api/settings');
    await ok(admin, 'PUT', '/api/settings', {
      ...s,
      website: { ...s.website, live: { ...s.website.live, youtubeChannel: 'https://www.youtube.com/@zmgtv', videoCount: 5, featured: [{ url: 'https://www.youtube.com/watch?v=BBBBBBBBBBB', title: 'Pick' }] } },
    });
    r = await ok('', 'GET', '/api/public/live');
    expect(r.live).toBeNull();
    expect(r.videos.map((v: any) => v.id)).toEqual(['BBBBBBBBBBB', 'AAAAAAAAAAA']);
    expect(r.videos[1].title).toBe('FC final & prizes');
    expect(r.channelUrl).toBe(`https://www.youtube.com/channel/${CH}`);

    liveNow = true;
    expect((await ok(admin, 'GET', '/api/site/youtube-check')).liveVideoId).toBe('LLLLLLLLLLL');
    r = await ok('', 'GET', '/api/public/live');
    expect(r.live.embed).toEqual({ kind: 'youtube', id: 'LLLLLLLLLLL' });

    // "We are live" with a Facebook link wins over the YouTube check.
    const s2 = await ok(admin, 'GET', '/api/settings');
    await ok(admin, 'PUT', '/api/settings', {
      ...s2,
      website: { ...s2.website, live: { ...s2.website.live, liveOn: true, liveUrl: 'https://www.facebook.com/zmg/videos/123', liveTitle: 'FC Cup final' } },
    });
    r = await ok('', 'GET', '/api/public/live');
    expect(r.live).toEqual({ title: 'FC Cup final', embed: { kind: 'facebook', href: 'https://www.facebook.com/zmg/videos/123' } });
    // The handle page is read once; the id is remembered.
    expect(calls.filter((c) => c.endsWith('@zmgtv'))).toHaveLength(1);
  });

  it('understands the usual link shapes', () => {
    expect(youtubeId('https://youtu.be/AAAAAAAAAAA?t=3')).toBe('AAAAAAAAAAA');
    expect(youtubeId('https://www.youtube.com/shorts/AAAAAAAAAAA')).toBe('AAAAAAAAAAA');
    expect(youtubeId('https://m.youtube.com/watch?v=AAAAAAAAAAA&list=x')).toBe('AAAAAAAAAAA');
    expect(youtubeId('https://www.youtube.com/live/AAAAAAAAAAA')).toBe('AAAAAAAAAAA');
    expect(youtubeId('https://vimeo.com/123')).toBeNull();
    expect(channelRef('@zmgtv')).toEqual({ page: 'https://www.youtube.com/@zmgtv' });
    expect(channelRef('youtube.com/channel/' + CH)).toEqual({ id: CH });
    expect(channelRef('https://www.youtube.com/@zmgtv/videos')).toEqual({ page: 'https://www.youtube.com/@zmgtv' });
    expect(channelRef('https://example.com')).toBeNull();
    expect(liveEmbed('https://www.twitch.tv/zmg')).toEqual({ kind: 'twitch', channel: 'zmg' });
    expect(liveEmbed('https://www.tiktok.com/@zmg/live')).toEqual({ kind: 'link', href: 'https://www.tiktok.com/@zmg/live' });
    expect(liveEmbed('javascript:alert(1)')).toBeNull();
    expect(liveFromPage('<link rel="canonical" href="https://www.youtube.com/watch?v=AAAAAAAAAAA">"isUpcoming":true')).toBeNull();
    expect(parseChannelFeed(FEED).title).toBe('ZMG TV');
    expect(parseRange('bytes=-10', 100)).toEqual({ start: 90, end: 99 });
    expect(parseRange('bytes=0-', 100)).toEqual({ start: 0, end: 99 });
    expect(parseRange('items=1-2', 100)).toBe('bad');
  });
});

describe('match history', () => {
  it('lists every played match with filters, so wrong or fake results can be found and fixed', async () => {
    const fc = (await ok(admin, 'GET', '/api/games')).find((g: any) => g.name === 'EA SPORTS FC').id;
    const ids: Record<string, string> = {};
    for (const [i, n] of ['Kwame Mensah', 'Ama Owusu', 'Yaw Boateng'].entries()) {
      ids[n] = (await ok(admin, 'POST', '/api/customers', { fullName: n, phone: `02440000${i}0` })).id;
    }
    const m1 = await ok(admin, 'POST', '/api/matches', { gameId: fc, homeId: ids['Kwame Mensah'], awayId: ids['Ama Owusu'], homeScore: 2, awayScore: 1 });
    clock.advance(60_000);
    await ok(admin, 'POST', '/api/matches', { gameId: fc, homeId: ids['Ama Owusu'], awayId: ids['Yaw Boateng'], homeScore: 0, awayScore: 0 });

    let h = await ok(admin, 'GET', `/api/matches/history?gameId=${fc}`);
    expect(h.items).toHaveLength(2);
    expect(h.items[0]).toMatchObject({ gameName: 'EA SPORTS FC', source: 'staff', final: true });
    h = await ok(cashier, 'GET', '/api/matches/history?q=kwame');
    expect(h.items.map((m: any) => m.id)).toEqual([m1.id]);
    h = await ok(admin, 'GET', '/api/matches/history?q=0244000020');
    expect(h.items).toHaveLength(1);
    h = await ok(admin, 'GET', '/api/matches/history?limit=1');
    expect(h).toMatchObject({ more: true });
    expect((await ok(admin, 'GET', '/api/matches/history?kind=tournament')).items).toHaveLength(0);
    expect((await ok(admin, 'GET', '/api/matches/history?q=nobody-here')).items).toHaveLength(0);

    // A win that was really a draw is corrected; a match that was never played is deleted.
    await ok(admin, 'PUT', `/api/matches/${m1.id}/result`, { homeScore: 1, awayScore: 1 });
    expect((await ok(admin, 'GET', '/api/matches/history?q=kwame')).items[0]).toMatchObject({ homeScore: 1, awayScore: 1, winnerId: null });
    await ok(admin, 'DELETE', `/api/matches/${m1.id}`);
    expect((await ok(admin, 'GET', '/api/matches/history?q=kwame')).items).toHaveLength(0);
  });
});
