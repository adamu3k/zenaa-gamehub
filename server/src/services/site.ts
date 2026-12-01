/**
 * Public home page extras: uploaded pictures/videos (hero slides, gallery) and the "Live & videos" section
 * (a live stream link, the YouTube channel's newest videos and its live stream, read without an API key).
 */
import { and, desc, eq, isNotNull, lt, notInArray, sql } from 'drizzle-orm';
import { httpOf, type Actor, type Ctx } from '../context.js';
import { siteMedia, tournaments } from '../db/schema.js';
import { badRequest, notFound } from '../lib/errors.js';
import { decodeEntities } from './newsfeed.js';
import { type AppSettings, getKv, getSettings, setKv } from './settings.js';

// ───────── Uploaded files ─────────

export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
export const VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime'];
export const MAX_IMAGE = 10 * 1024 * 1024;
export const MAX_VIDEO = 60 * 1024 * 1024;

export const mediaPath = (id: string) => `/api/public/media/${id}`;

export async function uploadMedia(ctx: Ctx, actor: Actor, mime: string, buf: Buffer, name: string) {
  const type = mime.split(';')[0].trim().toLowerCase();
  const kind = IMAGE_TYPES.includes(type) ? 'image' : VIDEO_TYPES.includes(type) ? 'video' : null;
  if (!kind) throw badRequest('Only pictures (JPG, PNG, WebP, GIF) and videos (MP4, WebM, MOV) can be uploaded');
  if (!buf.length) throw badRequest('The file is empty');
  const max = kind === 'image' ? MAX_IMAGE : MAX_VIDEO;
  if (buf.length > max) {
    throw badRequest(
      kind === 'image'
        ? `This picture is too big (most ${max / 1024 / 1024} MB). Make it smaller or send it through WhatsApp to yourself first.`
        : `This video is too big (most ${max / 1024 / 1024} MB). Put long videos on YouTube and add the YouTube link instead.`,
    );
  }
  const [row] = await ctx.db
    .insert(siteMedia)
    .values({ kind, mime: type, size: buf.length, name: name.slice(0, 120), data: buf.toString('base64'), createdBy: actor.staffId, createdAt: ctx.clock.now() })
    .returning({ id: siteMedia.id, kind: siteMedia.kind, mime: siteMedia.mime, size: siteMedia.size, name: siteMedia.name, createdAt: siteMedia.createdAt });
  return { ...row, url: mediaPath(row.id) };
}

/** Files without their bytes, newest first, with where they are used on the home page. */
export async function listMedia(ctx: Ctx) {
  const rows = await ctx.db
    .select({ id: siteMedia.id, kind: siteMedia.kind, mime: siteMedia.mime, size: siteMedia.size, name: siteMedia.name, createdAt: siteMedia.createdAt })
    .from(siteMedia)
    .orderBy(desc(siteMedia.createdAt));
  const used = await usedEverywhere(ctx, (await getSettings(ctx.db)).website);
  return rows.map((r) => ({ ...r, url: mediaPath(r.id), used: used.has(r.id) }));
}

export async function deleteMedia(ctx: Ctx, id: string) {
  const used = await usedEverywhere(ctx, (await getSettings(ctx.db)).website);
  if (used.has(id)) throw badRequest('This file is still in use (home page or a tournament banner). Remove it there and save first.');
  await ctx.db.delete(siteMedia).where(eq(siteMedia.id, id));
  cache.delete(id);
  return { ok: true };
}

/** Every uploaded file the home page settings point at. */
export function usedMediaIds(w: AppSettings['website']) {
  const ids = new Set<string>();
  const add = (v: string | undefined) => {
    const m = /^\/api\/public\/media\/([0-9a-f-]{36})$/.exec(v ?? '');
    if (m) ids.add(m[1]);
  };
  add(w.heroImage);
  for (const s of w.slides ?? []) {
    add(s.image);
    add(s.video);
  }
  for (const g of w.gallery ?? []) add(g.src);
  for (const g of w.games ?? []) add(g.image);
  return ids;
}

/** Home page files plus tournament banners. */
export async function usedEverywhere(ctx: Ctx, w: AppSettings['website']) {
  const ids = usedMediaIds(w);
  const rows = await ctx.db.select({ url: tournaments.bannerUrl }).from(tournaments).where(isNotNull(tournaments.bannerUrl));
  for (const r of rows) {
    const m = /^\/api\/public\/media\/([0-9a-f-]{36})$/.exec(r.url ?? '');
    if (m) ids.add(m[1]);
  }
  return ids;
}

/** After the home page is saved: uploads that are no longer used anywhere and are older than a day are removed. */
export async function sweepUnusedMedia(ctx: Ctx, w: AppSettings['website']) {
  const used = [...(await usedEverywhere(ctx, w))];
  const old = new Date(ctx.clock.now().getTime() - 86_400_000);
  const conds = [lt(siteMedia.createdAt, old)];
  if (used.length) conds.push(notInArray(siteMedia.id, used));
  const gone = await ctx.db.delete(siteMedia).where(and(...conds)).returning({ id: siteMedia.id });
  for (const g of gone) cache.delete(g.id);
  return gone.length;
}

export async function mediaTotals(ctx: Ctx) {
  const [r] = await ctx.db.select({ n: sql<number>`count(*)::int`, bytes: sql<number>`coalesce(sum(${siteMedia.size}), 0)::bigint` }).from(siteMedia);
  return { files: Number(r?.n ?? 0), bytes: Number(r?.bytes ?? 0) };
}

// Decoded files kept in memory so videos (many range requests) are not read from the database each time.
const cache = new Map<string, { mime: string; buf: Buffer }>();
const CACHE_MAX = 300 * 1024 * 1024;
let cached = 0;

export async function readMedia(ctx: Ctx, id: string) {
  if (!/^[0-9a-f-]{36}$/.test(id)) throw notFound('File');
  const hit = cache.get(id);
  if (hit) {
    cache.delete(id);
    cache.set(id, hit);
    return hit;
  }
  const [m] = await ctx.db.select({ mime: siteMedia.mime, data: siteMedia.data }).from(siteMedia).where(eq(siteMedia.id, id));
  if (!m) throw notFound('File');
  const f = { mime: m.mime, buf: Buffer.from(m.data, 'base64') };
  cache.set(id, f);
  cached += f.buf.length;
  for (const [k, v] of cache) {
    if (cached <= CACHE_MAX || k === id) break;
    cache.delete(k);
    cached -= v.buf.length;
  }
  return f;
}

/** Parses an HTTP Range header ("bytes=100-", "bytes=0-499", "bytes=-500"). Null = send the whole file. */
export function parseRange(header: string | undefined, size: number): { start: number; end: number } | 'bad' | null {
  if (!header) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!m || (m[1] === '' && m[2] === '')) return 'bad';
  let start: number;
  let end: number;
  if (m[1] === '') {
    start = Math.max(0, size - Number(m[2]));
    end = size - 1;
  } else {
    start = Number(m[1]);
    end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1);
  }
  if (start > end || start >= size) return 'bad';
  return { start, end };
}

// ───────── YouTube ─────────

export interface VideoItem {
  id: string;
  title: string;
  publishedAt: string | null;
  thumb: string;
}

/** The 11-character video id of a YouTube link (watch, youtu.be, shorts, live, embed). */
export function youtubeId(url: string): string | null {
  const s = url.trim();
  if (/^[\w-]{11}$/.test(s)) return s;
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    return null;
  }
  const host = u.hostname.replace(/^(www\.|m\.|music\.)/, '');
  if (host === 'youtu.be') return /^\/([\w-]{11})/.exec(u.pathname)?.[1] ?? null;
  if (host !== 'youtube.com' && host !== 'youtube-nocookie.com') return null;
  const v = u.searchParams.get('v');
  if (v && /^[\w-]{11}$/.test(v)) return v;
  return /^\/(?:shorts|live|embed|v)\/([\w-]{11})/.exec(u.pathname)?.[1] ?? null;
}

/** A channel address in any common form → what is needed to find its id. */
export function channelRef(input: string): { id: string } | { page: string } | null {
  const s = input.trim();
  if (!s) return null;
  if (/^UC[\w-]{22}$/.test(s)) return { id: s };
  if (/^@[\w.-]{2,}$/.test(s)) return { page: `https://www.youtube.com/${s}` };
  let u: URL;
  try {
    u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
  } catch {
    return null;
  }
  if (!/(^|\.)youtube\.com$/.test(u.hostname)) return null;
  const id = /^\/channel\/(UC[\w-]{22})/.exec(u.pathname)?.[1];
  if (id) return { id };
  const first = /^\/(@[\w.-]+|c\/[\w.-]+|user\/[\w.-]+)/.exec(u.pathname)?.[1];
  return first ? { page: `https://www.youtube.com/${first}` } : null;
}

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36';

async function getPage(ctx: Ctx, url: string) {
  const res = await httpOf(ctx)(url, {
    signal: AbortSignal.timeout(12_000),
    redirect: 'follow',
    // SOCS skips the cookie question YouTube shows in some countries.
    headers: { 'user-agent': UA, 'accept-language': 'en', cookie: 'SOCS=CAI' },
  });
  if (!res.ok) throw new Error(`YouTube answered HTTP ${res.status}`);
  return res.text();
}

/** Channel id from a channel page (canonical link or externalId). */
export function channelIdFromPage(html: string): string | null {
  return /<link rel="canonical" href="https:\/\/www\.youtube\.com\/channel\/(UC[\w-]{22})"/.exec(html)?.[1] ?? /"externalId":"(UC[\w-]{22})"/.exec(html)?.[1] ?? null;
}

/** Videos from a channel's feed (https://www.youtube.com/feeds/videos.xml?channel_id=…). */
export function parseChannelFeed(xml: string): { title: string; videos: VideoItem[] } {
  const title = decodeEntities(/<title>([\s\S]*?)<\/title>/.exec(xml.split('<entry>')[0])?.[1]?.trim() ?? '');
  const videos: VideoItem[] = [];
  for (const e of xml.match(/<entry>[\s\S]*?<\/entry>/g) ?? []) {
    const id = /<yt:videoId>([\w-]{11})<\/yt:videoId>/.exec(e)?.[1];
    if (!id) continue;
    videos.push({
      id,
      title: decodeEntities(/<title>([\s\S]*?)<\/title>/.exec(e)?.[1]?.trim() ?? ''),
      publishedAt: /<published>([^<]+)<\/published>/.exec(e)?.[1] ?? null,
      thumb: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
    });
  }
  return { title, videos };
}

/** The channel's live page: the video it is streaming right now, if any. */
export function liveFromPage(html: string): string | null {
  const id = /<link rel="canonical" href="https:\/\/www\.youtube\.com\/watch\?v=([\w-]{11})"/.exec(html)?.[1];
  if (!id) return null;
  if (!/"isLiveNow":true|"isLive":true/.test(html)) return null;
  if (/"isUpcoming":true/.test(html) && !/"isLiveNow":true/.test(html)) return null;
  return id;
}

const CHANNEL_KEY = 'site.youtubeChannelId';
let ytCache: { key: string; at: number; feedAt: number; data: YoutubeInfo } | null = null;

export interface YoutubeInfo {
  channelId: string | null;
  channelTitle: string;
  channelUrl: string;
  videos: VideoItem[];
  /** Video id streaming on the channel right now (when auto-check is on). */
  liveVideoId: string | null;
  error?: string;
}

async function resolveChannelId(ctx: Ctx, input: string) {
  const r = channelRef(input);
  if (!r) throw new Error('This is not a YouTube channel address');
  if ('id' in r) return r.id;
  const saved = await getKv<{ input: string; id: string }>(ctx.db, CHANNEL_KEY);
  if (saved?.input === input && saved.id) return saved.id;
  const id = channelIdFromPage(await getPage(ctx, r.page));
  if (!id) throw new Error('Could not find this YouTube channel');
  await setKv(ctx.db, CHANNEL_KEY, { input, id });
  return id;
}

/** Newest videos (read every 15 minutes) + live check (every 2 minutes) for the home page. */
export async function youtubeInfo(ctx: Ctx, force = false): Promise<YoutubeInfo> {
  const live = (await getSettings(ctx.db)).website.live;
  const key = `${live.youtubeChannel}|${live.autoYoutubeLive}`;
  const empty: YoutubeInfo = { channelId: null, channelTitle: '', channelUrl: '', videos: [], liveVideoId: null };
  if (!live.youtubeChannel) return empty;
  const now = Date.now();
  const old = ytCache?.key === key ? ytCache : null;
  if (!force && old && now - old.at < 2 * 60_000) return old.data;
  try {
    const id = await resolveChannelId(ctx, live.youtubeChannel);
    let { videos, channelTitle } = old?.data ?? empty;
    let feedAt = old?.feedAt ?? 0;
    if (force || now - feedAt >= 15 * 60_000 || !videos.length) {
      const feed = parseChannelFeed(await getPage(ctx, `https://www.youtube.com/feeds/videos.xml?channel_id=${id}`));
      videos = feed.videos;
      channelTitle = feed.title;
      feedAt = now;
    }
    let liveVideoId: string | null = null;
    if (live.autoYoutubeLive) {
      try {
        liveVideoId = liveFromPage(await getPage(ctx, `https://www.youtube.com/channel/${id}/live`));
      } catch {
        liveVideoId = null;
      }
    }
    const data: YoutubeInfo = { channelId: id, channelTitle, channelUrl: `https://www.youtube.com/channel/${id}`, videos, liveVideoId };
    ytCache = { key, at: now, feedAt, data };
    return data;
  } catch (e) {
    const data: YoutubeInfo = { ...(old?.data ?? empty), error: (e as Error).message };
    ytCache = { key, at: now, feedAt: old?.feedAt ?? 0, data };
    return data;
  }
}

export function resetYoutubeCache() {
  ytCache = null;
}

/** A live link (YouTube, Facebook, Twitch, TikTok, Kick…) → how the home page shows it. */
export function liveEmbed(url: string): { kind: 'youtube'; id: string } | { kind: 'facebook'; href: string } | { kind: 'twitch'; channel: string } | { kind: 'link'; href: string } | null {
  const s = url.trim();
  if (!/^https:\/\//i.test(s)) return null;
  const yt = youtubeId(s);
  if (yt) return { kind: 'youtube', id: yt };
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    return null;
  }
  const host = u.hostname.replace(/^(www\.|m\.|web\.)/, '');
  if (host === 'facebook.com' || host === 'fb.watch') return { kind: 'facebook', href: s };
  if (host === 'twitch.tv') {
    const ch = /^\/([\w]{3,25})\/?$/.exec(u.pathname)?.[1];
    if (ch) return { kind: 'twitch', channel: ch };
  }
  return { kind: 'link', href: s };
}
