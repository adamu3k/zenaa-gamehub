/**
 * Settings → Public home page: top banners (slider), Gallery, Live & videos.
 * Files are uploaded straight away; they appear on the home page after "Save settings".
 */
import { useMutation } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Film, ImagePlus, Images, Link2, Loader2, Radio, Trash2, Upload, Youtube } from 'lucide-react';
import { useRef, useState } from 'react';
import { ErrorBox, Field } from '../components/ui';
import { get, getToken } from '../lib/api';
import { useApp, type GalleryItem, type LiveSettings, type WebsiteSettings, type WebsiteSlide } from '../lib/app-context';
import { mediaSrc, youtubeId } from './landing-media';

const MAX_IMAGE = 10 * 1024 * 1024;
const MAX_VIDEO = 60 * 1024 * 1024;

/** Big phone photos are made smaller (max 2000 px, JPEG) before upload: faster page, same look. */
async function shrink(file: File): Promise<Blob> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size < 1_200_000) return file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * scale);
    c.height = Math.round(bmp.height * scale);
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
    const out = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.86));
    return out && out.size < file.size ? out : file;
  } catch {
    return file;
  }
}

export interface Uploaded {
  id: string;
  url: string;
  kind: 'image' | 'video';
}

export async function uploadSiteFile(file: File, onProgress?: (pct: number) => void, endpoint = '/api/site-media'): Promise<Uploaded> {
  const isVideo = file.type.startsWith('video/');
  if (!isVideo && !file.type.startsWith('image/')) throw new Error(`${file.name}: only pictures and videos`);
  const body = isVideo ? file : await shrink(file);
  if (body.size > (isVideo ? MAX_VIDEO : MAX_IMAGE)) {
    throw new Error(isVideo ? `${file.name} is over 60 MB. Put long videos on YouTube and add the link instead.` : `${file.name} is over 10 MB.`);
  }
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('POST', `${endpoint}?name=${encodeURIComponent(file.name.slice(0, 120))}`);
    const t = getToken();
    if (t) x.setRequestHeader('authorization', `Bearer ${t}`);
    x.setRequestHeader('content-type', body.type || file.type);
    x.upload.onprogress = (e) => e.lengthComputable && onProgress?.(Math.round((e.loaded / e.total) * 100));
    x.onload = () => {
      let data: any = null;
      try {
        data = JSON.parse(x.responseText);
      } catch {
        /* not json */
      }
      if (x.status === 200 && data?.url) resolve(data);
      else reject(new Error(data?.message ?? `Upload failed (${x.status})`));
    };
    x.onerror = () => reject(new Error('Upload failed: cannot reach the ZENAA server'));
    x.send(body);
  });
}

/** One picture/video: preview + Upload + or paste a link. */
export function MediaPicker({ value, onChange, accept, label, endpoint }: { value: string; onChange(v: string): void; accept: 'image' | 'video'; label: string; endpoint?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [pct, setPct] = useState<number | null>(null);
  const [err, setErr] = useState('');
  const src = mediaSrc(value);
  const pick = async (f: File | undefined) => {
    if (!f) return;
    setErr('');
    setPct(0);
    try {
      onChange((await uploadSiteFile(f, setPct, endpoint)).url);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setPct(null);
      if (input.current) input.current.value = '';
    }
  };
  return (
    <div className="hm-pick">
      <div className="hm-thumb">
        {src ? accept === 'video' ? <video src={src} muted playsInline preload="metadata" /> : <img src={src} alt="" /> : accept === 'video' ? <Film size={22} /> : <ImagePlus size={22} />}
      </div>
      <div style={{ flex: 1, minWidth: 0, display: 'grid', gap: 6 }}>
        <div className="dim" style={{ fontSize: 12, fontWeight: 700 }}>
          {label}
        </div>
        <div className="toolbar" style={{ gap: 6, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-sm" disabled={pct !== null} onClick={() => input.current?.click()}>
            {pct !== null ? <Loader2 size={14} className="spin" /> : <Upload size={14} />} {pct !== null ? `${pct}%` : 'Upload'}
          </button>
          <input
            className="input"
            style={{ flex: '1 1 160px', height: 32 }}
            value={value.startsWith('/api/public/media/') ? '' : value}
            placeholder={value.startsWith('/api/public/media/') ? 'Uploaded file ✓' : 'or paste https:// link'}
            onChange={(e) => onChange(e.target.value.trim())}
          />
          {value && (
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => onChange('')} aria-label={`Remove ${label}`}>
              <Trash2 size={14} />
            </button>
          )}
        </div>
        {err && <div style={{ color: 'var(--danger)', fontSize: 12 }}>{err}</div>}
      </div>
      <input ref={input} type="file" hidden accept={accept === 'video' ? 'video/mp4,video/webm,video/quicktime' : 'image/jpeg,image/png,image/webp,image/gif'} onChange={(e) => pick(e.target.files?.[0])} />
    </div>
  );
}

function moveIn<T>(list: T[], i: number, d: number) {
  const j = i + d;
  if (j < 0 || j >= list.length) return list;
  const out = [...list];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}

function RowButtons({ i, n, onMove, onRemove }: { i: number; n: number; onMove(d: number): void; onRemove(): void }) {
  return (
    <div className="toolbar" style={{ gap: 4 }}>
      <button type="button" className="btn btn-sm" onClick={() => onMove(-1)} disabled={i === 0} aria-label="Move up">
        <ArrowUp size={14} />
      </button>
      <button type="button" className="btn btn-sm" onClick={() => onMove(1)} disabled={i === n - 1} aria-label="Move down">
        <ArrowDown size={14} />
      </button>
      <button type="button" className="btn btn-sm btn-ghost" style={{ color: 'var(--danger)' }} onClick={onRemove}>
        <Trash2 size={14} /> Remove
      </button>
    </div>
  );
}

const LINKS = ['/portal?signup', '/portal', '/portal/book', '/portal/cups', '/portal/ranks', '#gallery', '#live', '#games', '#find'];
const EMPTY_SLIDE: WebsiteSlide = { image: '', video: '', title: '', text: '', buttonLabel: '', buttonLink: '' };
const EMPTY_LIVE: LiveSettings = { youtubeChannel: '', videoCount: 6, liveOn: false, liveUrl: '', liveTitle: '', autoYoutubeLive: true, featured: [] };

// ───────── Top banners ─────────

export function SlidesEditor({ w, set }: { w: WebsiteSettings; set(p: Partial<WebsiteSettings>): void }) {
  const slides = w.slides ?? [];
  const setSlide = (i: number, p: Partial<WebsiteSlide>) => set({ slides: slides.map((s, j) => (j === i ? { ...s, ...p } : s)) });
  return (
    <div className="hm-card">
      <h3>
        <Images size={18} /> Top banners (slide left / right)
      </h3>
      <div className="muted" style={{ fontSize: 13 }}>
        The top of the home page slides between banners by itself, and visitors can swipe or use the arrows. Best size: a wide picture, 1920 × 1080. A banner{' '}
        <b>without a headline</b> is shown whole (good for a finished flyer); with a headline the picture fills the background and the text sits on it.
      </div>
      <div className="hm-item">
        <label className="check">
          <input type="checkbox" checked={w.welcomeSlide !== false} onChange={(e) => set({ welcomeSlide: e.target.checked })} /> Start with the welcome banner (headline, intro, join buttons)
        </label>
        <MediaPicker label="Welcome banner picture (empty = the ZMG picture)" accept="image" value={w.heroImage ?? ''} onChange={(v) => set({ heroImage: v })} />
      </div>
      {slides.map((s, i) => (
        <div key={i} className="hm-item">
          <div className="toolbar">
            <b>Banner {i + 1}</b>
            <div className="spacer" />
            <RowButtons i={i} n={slides.length} onMove={(d) => set({ slides: moveIn(slides, i, d) })} onRemove={() => set({ slides: slides.filter((_, j) => j !== i) })} />
          </div>
          <div className="hm-two">
            <MediaPicker label="Picture" accept="image" value={s.image} onChange={(v) => setSlide(i, { image: v })} />
            <MediaPicker label="Short video (optional, plays silently)" accept="video" value={s.video} onChange={(v) => setSlide(i, { video: v })} />
          </div>
          <div className="form-grid">
            <Field label="Headline (empty = show the picture whole)">
              <input className="input" maxLength={80} value={s.title} onChange={(e) => setSlide(i, { title: e.target.value })} placeholder="e.g. FC 26 Cup — Saturday" />
            </Field>
            <Field label="Text">
              <input className="input" maxLength={240} value={s.text} onChange={(e) => setSlide(i, { text: e.target.value })} placeholder="e.g. GHS 1,000 prize. Register in the app." />
            </Field>
            <Field label="Button text (optional)">
              <input className="input" maxLength={30} value={s.buttonLabel} onChange={(e) => setSlide(i, { buttonLabel: e.target.value })} placeholder="Join now" />
            </Field>
            <Field label="Button goes to" hint="/portal/cups = tournaments, /portal/book = booking, #gallery, or any https:// link">
              <input className="input" list="hm-links" maxLength={300} value={s.buttonLink} onChange={(e) => setSlide(i, { buttonLink: e.target.value })} placeholder="/portal/cups" />
            </Field>
          </div>
          {!mediaSrc(s.image) && !mediaSrc(s.video) && <div className="hint">Add a picture or video — banners without one are not shown.</div>}
        </div>
      ))}
      <datalist id="hm-links">
        {LINKS.map((l) => (
          <option key={l} value={l} />
        ))}
      </datalist>
      <div className="toolbar" style={{ flexWrap: 'wrap' }}>
        {slides.length < 12 && (
          <button type="button" className="btn btn-sm" onClick={() => set({ slides: [...slides, { ...EMPTY_SLIDE }] })}>
            + Add banner
          </button>
        )}
        <div className="spacer" />
        <label className="toolbar" style={{ gap: 6, fontSize: 13 }}>
          Next banner every
          <input
            className="input num"
            style={{ width: 64, height: 32 }}
            inputMode="numeric"
            value={w.slideSeconds ?? 6}
            onChange={(e) => set({ slideSeconds: Math.min(60, Number(e.target.value.replace(/\D/g, '') || 0)) })}
          />
          seconds (0 = only by swiping)
        </label>
      </div>
    </div>
  );
}

// ───────── Gallery ─────────

export function GalleryEditor({ w, set }: { w: WebsiteSettings; set(p: Partial<WebsiteSettings>): void }) {
  const { toast } = useApp();
  const items = w.gallery ?? [];
  const input = useRef<HTMLInputElement>(null);
  const [group, setGroup] = useState('Players');
  const [yt, setYt] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const groups = [...new Set(['Players', 'Team', 'Events', 'Tournaments', ...items.map((g) => g.group).filter(Boolean)])];
  const setItem = (i: number, p: Partial<GalleryItem>) => set({ gallery: items.map((g, j) => (j === i ? { ...g, ...p } : g)) });

  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    setErr('');
    const added: GalleryItem[] = [];
    const list = [...files].slice(0, Math.max(0, 120 - items.length));
    for (const [k, f] of list.entries()) {
      try {
        const up = await uploadSiteFile(f, (p) => setBusy(`${k + 1} of ${list.length} · ${p}%`));
        added.push({ type: up.kind, src: up.url, caption: '', group: group.trim() });
      } catch (e) {
        setErr((e as Error).message);
      }
    }
    setBusy(null);
    if (input.current) input.current.value = '';
    if (added.length) {
      set({ gallery: [...added, ...items] });
      toast('success', `${added.length} added — press Save settings to put them on the home page`);
    }
  };
  const addYoutube = () => {
    const id = youtubeId(yt);
    if (!id) return setErr('That is not a YouTube video link');
    setErr('');
    set({ gallery: [{ type: 'youtube', src: yt.trim(), caption: '', group: group.trim() }, ...items] });
    setYt('');
  };

  return (
    <div className="hm-card" id="gallery-settings">
      <h3>
        <Images size={18} /> Gallery
      </h3>
      <div className="muted" style={{ fontSize: 13 }}>
        Pictures and videos of your players, team, tournaments and events. Visitors tap one to see it big. Pictures up to 10 MB (big phone photos are made smaller by themselves), videos up to 60 MB — for
        longer videos use a YouTube link.
      </div>
      <div className="form-grid">
        <Field label="Section title">
          <input className="input" maxLength={60} value={w.galleryTitle ?? 'Gallery'} onChange={(e) => set({ galleryTitle: e.target.value })} />
        </Field>
        <Field label="Put new items under" hint="Visitors can filter by these (Players, Team…). Empty = no group.">
          <input className="input" list="hm-groups" maxLength={30} value={group} onChange={(e) => setGroup(e.target.value)} />
        </Field>
      </div>
      <datalist id="hm-groups">
        {groups.map((g) => (
          <option key={g} value={g} />
        ))}
      </datalist>
      <div className="toolbar" style={{ flexWrap: 'wrap', gap: 8 }}>
        <button type="button" className="btn btn-primary btn-sm" disabled={!!busy || items.length >= 120} onClick={() => input.current?.click()}>
          {busy ? <Loader2 size={14} className="spin" /> : <Upload size={14} />} {busy ? `Uploading ${busy}` : 'Upload pictures / videos'}
        </button>
        <input ref={input} type="file" hidden multiple accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime" onChange={(e) => upload(e.target.files)} />
        <input className="input" style={{ flex: '1 1 220px', height: 32 }} value={yt} onChange={(e) => setYt(e.target.value)} placeholder="YouTube link (video or Short)" onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addYoutube())} />
        <button type="button" className="btn btn-sm" disabled={!yt.trim()} onClick={addYoutube}>
          <Youtube size={14} /> Add YouTube video
        </button>
      </div>
      {err && <div style={{ color: 'var(--danger)', fontSize: 13 }}>{err}</div>}
      {items.length === 0 ? (
        <div className="empty-inline">Nothing in the gallery yet — the section is hidden until you add something.</div>
      ) : (
        <div className="hm-grid">
          {items.map((g, i) => {
            const id = g.type === 'youtube' ? youtubeId(g.src) : null;
            const src = g.type === 'youtube' ? (id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : '') : mediaSrc(g.src);
            return (
              <div key={`${g.src}-${i}`} className="hm-tile">
                <div className="hm-tile-img">
                  {g.type === 'video' ? <video src={`${src}#t=0.5`} muted playsInline preload="metadata" /> : src ? <img src={src} alt="" loading="lazy" /> : <Link2 size={20} />}
                  <span className="hm-badge">{g.type === 'image' ? 'Picture' : g.type === 'video' ? 'Video' : 'YouTube'}</span>
                </div>
                <input className="input" maxLength={120} value={g.caption} onChange={(e) => setItem(i, { caption: e.target.value })} placeholder="Caption (optional)" />
                <input className="input" list="hm-groups" maxLength={30} value={g.group} onChange={(e) => setItem(i, { group: e.target.value })} placeholder="Group" />
                <RowButtons i={i} n={items.length} onMove={(d) => set({ gallery: moveIn(items, i, d) })} onRemove={() => set({ gallery: items.filter((_, j) => j !== i) })} />
              </div>
            );
          })}
        </div>
      )}
      <div className="hint">The first item is shown big. Removed files are deleted from the server a day after you save.</div>
    </div>
  );
}

// ───────── Live & videos ─────────

export function LiveEditor({ w, set }: { w: WebsiteSettings; set(p: Partial<WebsiteSettings>): void }) {
  const live = { ...EMPTY_LIVE, ...(w.live ?? {}) };
  const setLive = (p: Partial<LiveSettings>) => set({ live: { ...live, ...p } });
  const [feat, setFeat] = useState('');
  const check = useMutation({ mutationFn: () => get<any>('/api/site/youtube-check') });
  return (
    <div className="hm-card">
      <h3>
        <Radio size={18} /> Live & videos
      </h3>
      <div className="muted" style={{ fontSize: 13 }}>
        Shows your live stream when you are streaming, and the newest videos of your YouTube channel. Nothing shows until you fill this in.
      </div>
      <div className="form-grid">
        <Field label="YouTube channel" hint="Your channel address, e.g. https://www.youtube.com/@zenaamegagames. The newest videos come from it by themselves.">
          <input className="input" maxLength={300} value={live.youtubeChannel} onChange={(e) => setLive({ youtubeChannel: e.target.value })} placeholder="https://www.youtube.com/@…" />
        </Field>
        <Field label="How many newest videos">
          <select className="select" value={live.videoCount} onChange={(e) => setLive({ videoCount: Number(e.target.value) })}>
            {[0, 3, 6, 9, 12].map((n) => (
              <option key={n} value={n}>
                {n === 0 ? 'None' : n}
              </option>
            ))}
          </select>
        </Field>
        <label className="check" style={{ gridColumn: '1 / -1' }}>
          <input type="checkbox" checked={live.autoYoutubeLive} onChange={(e) => setLive({ autoYoutubeLive: e.target.checked })} /> When the YouTube channel goes live, show the stream on the home page by itself
          (checked every 2 minutes)
        </label>
      </div>
      <div className="toolbar" style={{ flexWrap: 'wrap' }}>
        <button type="button" className="btn btn-sm" disabled={!live.youtubeChannel || check.isPending} onClick={() => check.mutate()}>
          <Youtube size={14} /> Check the channel
        </button>
        <span className="dim" style={{ fontSize: 12 }}>
          Save settings first, then check.
        </span>
        {check.data && (
          <span style={{ fontSize: 13 }}>
            {check.data.error ? (
              <span style={{ color: 'var(--danger)' }}>{check.data.error}</span>
            ) : (
              <>
                ✓ <b>{check.data.channelTitle || 'Channel found'}</b> · {check.data.videos.length} videos{check.data.liveVideoId ? ' · LIVE now' : ' · not live now'}
              </>
            )}
          </span>
        )}
      </div>
      <ErrorBox error={check.error} />

      <div className="hm-item">
        <label className="check">
          <input type="checkbox" checked={live.liveOn} onChange={(e) => setLive({ liveOn: e.target.checked })} /> <b>We are live now</b> — show this stream at the top of the section
        </label>
        <div className="form-grid">
          <Field label="Live stream link" hint="YouTube, Facebook or Twitch play on the page. TikTok, Instagram and others show a 'Watch the live stream' button.">
            <input className="input" maxLength={500} value={live.liveUrl} onChange={(e) => setLive({ liveUrl: e.target.value })} placeholder="https://www.youtube.com/live/… or https://www.facebook.com/…/videos/…" />
          </Field>
          <Field label="Live title (optional)">
            <input className="input" maxLength={100} value={live.liveTitle} onChange={(e) => setLive({ liveTitle: e.target.value })} placeholder="e.g. FC 26 Cup final — live from ZENAA" />
          </Field>
        </div>
        <div className="hint">Untick it when the stream ends.</div>
      </div>

      <div className="hm-item">
        <b style={{ fontSize: 14 }}>Videos you pick</b>
        <div className="muted" style={{ fontSize: 13 }}>
          Shown first, before the channel's newest. Any YouTube link (also from other channels).
        </div>
        {live.featured.map((f, i) => (
          <div key={i} className="toolbar" style={{ flexWrap: 'wrap', gap: 6 }}>
            <input className="input" style={{ flex: '2 1 220px' }} maxLength={500} value={f.url} onChange={(e) => setLive({ featured: live.featured.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)) })} />
            <input
              className="input"
              style={{ flex: '2 1 180px' }}
              maxLength={100}
              value={f.title}
              placeholder="Title"
              onChange={(e) => setLive({ featured: live.featured.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)) })}
            />
            {!youtubeId(f.url) && <span style={{ color: 'var(--danger)', fontSize: 12 }}>Not a YouTube link</span>}
            <RowButtons i={i} n={live.featured.length} onMove={(d) => setLive({ featured: moveIn(live.featured, i, d) })} onRemove={() => setLive({ featured: live.featured.filter((_, j) => j !== i) })} />
          </div>
        ))}
        {live.featured.length < 12 && (
          <div className="toolbar" style={{ gap: 6 }}>
            <input className="input" style={{ flex: 1, height: 32 }} value={feat} onChange={(e) => setFeat(e.target.value)} placeholder="Paste a YouTube link" />
            <button
              type="button"
              className="btn btn-sm"
              disabled={!youtubeId(feat)}
              onClick={() => {
                setLive({ featured: [...live.featured, { url: feat.trim(), title: '' }] });
                setFeat('');
              }}
            >
              + Add video
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
