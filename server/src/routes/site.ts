/** Home page pictures/videos (upload, serve) and the public "Live & videos" section. */
import type { FastifyInstance } from 'fastify';
import { actorOf } from '../auth/plugin.js';
import type { Ctx } from '../context.js';
import { badRequest } from '../lib/errors.js';
import { audit } from '../services/audit.js';
import { getSettings } from '../services/settings.js';
import { deleteMedia, liveEmbed, listMedia, MAX_VIDEO, mediaTotals, parseRange, readMedia, uploadMedia, youtubeId, youtubeInfo } from '../services/site.js';

export async function siteRoutes(app: FastifyInstance, ctx: Ctx) {
  const manage = { preHandler: app.auth('settings.manage') };

  // Uploads send the file itself as the body (Content-Type image/… or video/…), the name in ?name=.
  await app.register(async (sub) => {
    sub.addContentTypeParser(/^(image|video)\//, { parseAs: 'buffer', bodyLimit: MAX_VIDEO + 1024 }, (_req, body, done) => done(null, body));
    sub.post<{ Querystring: { name?: string } }>('/api/site-media', { ...manage, bodyLimit: MAX_VIDEO + 1024 }, async (req) => {
      const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      const out = await uploadMedia(ctx, actorOf(req), String(req.headers['content-type'] ?? ''), buf, String(req.query.name ?? ''));
      await audit(ctx.db, actorOf(req), 'site.media.upload', { type: 'site_media', id: out.id }, { name: out.name, kind: out.kind, size: out.size });
      return out;
    });
    // Tournament banners: tournament organisers may upload pictures (not videos) without Settings access.
    sub.post<{ Querystring: { name?: string } }>('/api/tournaments/banner', { preHandler: app.auth('competitions.manage'), bodyLimit: MAX_VIDEO + 1024 }, async (req) => {
      const type = String(req.headers['content-type'] ?? '');
      if (!type.startsWith('image/')) throw badRequest('A banner must be a picture');
      const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      const out = await uploadMedia(ctx, actorOf(req), type, buf, String(req.query.name ?? ''));
      await audit(ctx.db, actorOf(req), 'site.media.upload', { type: 'site_media', id: out.id }, { name: out.name, kind: out.kind, size: out.size, for: 'tournament' });
      return out;
    });
  });
  app.get('/api/site-media', manage, async () => ({ ...(await mediaTotals(ctx)), items: await listMedia(ctx) }));
  app.delete<{ Params: { id: string } }>('/api/site-media/:id', manage, async (req) => {
    const out = await deleteMedia(ctx, req.params.id);
    await audit(ctx.db, actorOf(req), 'site.media.delete', { type: 'site_media', id: req.params.id }, {});
    return out;
  });
  /** Settings: check the YouTube channel now (reads it again, shows any error). */
  app.get('/api/site/youtube-check', manage, async () => youtubeInfo(ctx, true));

  // ── Public ──
  app.get<{ Params: { id: string } }>('/api/public/media/:id', async (req, reply) => {
    const f = await readMedia(ctx, req.params.id);
    const size = f.buf.length;
    reply.header('content-type', f.mime).header('accept-ranges', 'bytes').header('cache-control', 'public, max-age=31536000, immutable').header('x-content-type-options', 'nosniff');
    const r = parseRange(req.headers.range, size);
    if (r === 'bad') return reply.code(416).header('content-range', `bytes */${size}`).send();
    if (!r) return reply.header('content-length', size).send(f.buf);
    return reply
      .code(206)
      .header('content-range', `bytes ${r.start}-${r.end}/${size}`)
      .header('content-length', r.end - r.start + 1)
      .send(f.buf.subarray(r.start, r.end + 1));
  });

  /** What the home page "Live & videos" section shows. */
  app.get('/api/public/live', async (_req, reply) => {
    const live = (await getSettings(ctx.db)).website.live;
    const yt = await youtubeInfo(ctx);
    let now: { title: string; embed: ReturnType<typeof liveEmbed> } | null = null;
    if (live.liveOn && live.liveUrl) now = { title: live.liveTitle, embed: liveEmbed(live.liveUrl) };
    else if (yt.liveVideoId) now = { title: live.liveTitle, embed: { kind: 'youtube', id: yt.liveVideoId } };
    if (now && !now.embed) now = null;
    const featured = live.featured
      .map((f) => ({ id: youtubeId(f.url), title: f.title }))
      .filter((f): f is { id: string; title: string } => !!f.id)
      .map((f) => ({ id: f.id, title: f.title, publishedAt: null, thumb: `https://i.ytimg.com/vi/${f.id}/hqdefault.jpg` }));
    const seen = new Set(featured.map((f) => f.id));
    if (now?.embed?.kind === 'youtube') seen.add(now.embed.id);
    const channel = yt.videos.filter((v) => !seen.has(v.id)).slice(0, live.videoCount);
    reply.header('cache-control', 'public, max-age=60');
    return {
      live: now,
      videos: [...featured, ...channel],
      channelUrl: yt.channelUrl || (/^https:\/\//i.test(live.youtubeChannel) ? live.youtubeChannel : ''),
      channelTitle: yt.channelTitle,
    };
  });
}
