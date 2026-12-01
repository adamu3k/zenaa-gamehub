/**
 * Home page media: the sliding top banners, the Gallery (pictures, videos, YouTube) with a full-screen viewer,
 * and "Live & videos" (a live stream + the YouTube channel's newest videos).
 */
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Images, Play, Radio, X, Youtube } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { GalleryItem, WebsiteSlide } from '../lib/app-context';

/** Uploaded files (/api/public/media/…) or https links only. */
export function mediaSrc(v: string | undefined | null) {
  const s = (v ?? '').trim();
  if (/^\/api\/public\/media\/[0-9a-f-]{36}$/.test(s)) return s;
  return /^https:\/\/\S+$/i.test(s) ? s : '';
}

export function youtubeId(url: string): string | null {
  const s = url.trim();
  if (/^[\w-]{11}$/.test(s)) return s;
  try {
    const u = new URL(s);
    const host = u.hostname.replace(/^(www\.|m\.|music\.)/, '');
    if (host === 'youtu.be') return /^\/([\w-]{11})/.exec(u.pathname)?.[1] ?? null;
    if (host !== 'youtube.com' && host !== 'youtube-nocookie.com') return null;
    const v = u.searchParams.get('v');
    if (v && /^[\w-]{11}$/.test(v)) return v;
    return /^\/(?:shorts|live|embed|v)\/([\w-]{11})/.exec(u.pathname)?.[1] ?? null;
  } catch {
    return null;
  }
}
const ytThumb = (id: string) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
const ytEmbed = (id: string, muted = false) => `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&playsinline=1${muted ? '&mute=1' : ''}`;

/** Links inside the site stay in the tab; other sites open a new one. */
function linkProps(href: string) {
  const h = href.trim();
  if (/^(\/|#)/.test(h)) return { href: h };
  if (/^https?:\/\//i.test(h)) return { href: h, target: '_blank', rel: 'noreferrer noopener' };
  return null;
}

// ───────── Top banners ─────────

export interface Slide {
  key: string;
  /** Welcome block (tagline + join buttons) rendered by the page. */
  welcome?: ReactNode;
  image?: string;
  data?: WebsiteSlide;
}

export function HeroSlider({ slides, seconds, fallbackBg }: { slides: Slide[]; seconds: number; fallbackBg: string }) {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const [drag, setDrag] = useState(0);
  const start = useRef<{ x: number; y: number; t: number } | null>(null);
  const moved = useRef(false);
  const n = slides.length;
  const go = useCallback((k: number) => setI(((k % n) + n) % n), [n]);
  useEffect(() => {
    if (i >= n) setI(0);
  }, [n, i]);
  useEffect(() => {
    if (n < 2 || !seconds || paused) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const t = window.setTimeout(() => go(i + 1), seconds * 1000);
    return () => window.clearTimeout(t);
  }, [i, n, seconds, paused, go]);
  useEffect(() => {
    const vis = () => setPaused(document.hidden);
    document.addEventListener('visibilitychange', vis);
    return () => document.removeEventListener('visibilitychange', vis);
  }, []);

  const onDown = (e: React.PointerEvent) => {
    if (n < 2 || (e.target as HTMLElement).closest('button')) return;
    start.current = { x: e.clientX, y: e.clientY, t: Date.now() };
    moved.current = false;
  };
  const onMove = (e: React.PointerEvent) => {
    if (!start.current) return;
    const dx = e.clientX - start.current.x;
    if (Math.abs(dx) > Math.abs(e.clientY - start.current.y)) {
      setDrag(dx);
      if (Math.abs(dx) > 8) moved.current = true;
    }
  };
  const onUp = () => {
    if (!start.current) return;
    const fast = Date.now() - start.current.t < 300;
    if (drag < -60 || (fast && drag < -20)) go(i + 1);
    else if (drag > 60 || (fast && drag > 20)) go(i - 1);
    start.current = null;
    setDrag(0);
  };

  return (
    <div
      className="lp-slider"
      role="region"
      aria-roledescription="carousel"
      aria-label="Banners"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft') go(i - 1);
        if (e.key === 'ArrowRight') go(i + 1);
      }}
    >
      <div
        className={`lp-slides ${drag ? 'dragging' : ''}`}
        style={{ transform: `translateX(calc(${-i * 100}% + ${drag}px))` }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onPointerLeave={onUp}
        onClickCapture={(e) => {
          // A swipe that ends on a banner link must not open it.
          if (moved.current) {
            e.preventDefault();
            e.stopPropagation();
            moved.current = false;
          }
        }}
        onDragStart={(e) => e.preventDefault()}
      >
        {slides.map((s, k) => (
          <div className="lp-slide" key={s.key} aria-hidden={k !== i} role="group" aria-roledescription="slide" aria-label={`${k + 1} of ${n}`}>
            {s.welcome ? <WelcomeSlide image={s.image || fallbackBg} active={k === i}>{s.welcome}</WelcomeSlide> : s.data ? <BannerSlide s={s.data} active={k === i} /> : null}
          </div>
        ))}
      </div>
      {n > 1 && (
        <>
          <button className="lp-slide-btn left" aria-label="Previous banner" onClick={() => go(i - 1)}>
            <ChevronLeft size={26} />
          </button>
          <button className="lp-slide-btn right" aria-label="Next banner" onClick={() => go(i + 1)}>
            <ChevronRight size={26} />
          </button>
          <div className="lp-dots">
            {slides.map((s, k) => (
              <button key={s.key} className={k === i ? 'on' : ''} aria-label={`Banner ${k + 1}`} aria-current={k === i} onClick={() => go(k)}>
                {k === i && seconds > 0 && !paused && <span style={{ animationDuration: `${seconds}s` }} />}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function SlideBg({ image, video, active, contain }: { image?: string; video?: string; active: boolean; contain?: boolean }) {
  const v = mediaSrc(video);
  const img = image && (image.startsWith('/brand/') ? image : mediaSrc(image));
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (active) el.play().catch(() => undefined);
    else el.pause();
  }, [active]);
  return (
    <div className={`lp-slide-bg ${contain ? 'contain' : ''}`} aria-hidden>
      {img && contain && <img className="blur" src={img} alt="" />}
      {v ? <video ref={ref} src={v} poster={img || undefined} muted loop playsInline preload="metadata" /> : img ? <img className="main" src={img} alt="" draggable={false} /> : null}
    </div>
  );
}

function WelcomeSlide({ image, active, children }: { image: string; active: boolean; children: ReactNode }) {
  return (
    <div className="lp-slide-in text">
      <SlideBg image={image} active={active} />
      <div className="lp-slide-shade" />
      <div className="lp-wrap lp-slide-content">{children}</div>
    </div>
  );
}

function BannerSlide({ s, active }: { s: WebsiteSlide; active: boolean }) {
  const hasText = !!(s.title || s.text);
  const link = s.buttonLink ? linkProps(s.buttonLink) : null;
  if (!hasText) {
    // A finished banner (flyer): shown whole, the whole banner is the link.
    const inner = (
      <>
        <SlideBg image={s.image} video={s.video} active={active} contain />
        {s.buttonLabel && link && (
          <div className="lp-wrap lp-slide-btnrow">
            <span className="lp-btn lp-btn-pop lp-btn-lg">{s.buttonLabel}</span>
          </div>
        )}
      </>
    );
    return link ? (
      <a className="lp-slide-in banner" {...link} draggable={false} tabIndex={active ? 0 : -1}>
        {inner}
      </a>
    ) : (
      <div className="lp-slide-in banner">{inner}</div>
    );
  }
  return (
    <div className="lp-slide-in text">
      <SlideBg image={s.image} video={s.video} active={active} />
      <div className="lp-slide-shade" />
      <div className="lp-wrap lp-slide-content">
        {s.title && <h2 className="lp-h1 lp-slide-title">{s.title}</h2>}
        {s.text && <p className="lp-lead">{s.text}</p>}
        {s.buttonLabel && link && (
          <div className="lp-cta">
            <a className="lp-btn lp-btn-pop lp-btn-lg" {...link} tabIndex={active ? 0 : -1}>
              {s.buttonLabel}
            </a>
          </div>
        )}
      </div>
    </div>
  );
}

// ───────── Full-screen viewer ─────────

export interface ViewItem {
  kind: 'image' | 'video' | 'youtube';
  src: string;
  caption?: string;
}

export function Viewer({ items, index, onClose }: { items: ViewItem[]; index: number; onClose(): void }) {
  const [i, setI] = useState(index);
  const n = items.length;
  const go = useCallback((k: number) => setI(((k % n) + n) % n), [n]);
  const startX = useRef<number | null>(null);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft') go(i - 1);
      if (e.key === 'ArrowRight') go(i + 1);
    };
    window.addEventListener('keydown', key);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', key);
      document.body.style.overflow = prev;
    };
  }, [i, go, onClose]);
  const it = items[i];
  if (!it) return null;
  return (
    <div className="lp-viewer" role="dialog" aria-modal="true" aria-label="Gallery viewer" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <button className="lp-viewer-close" aria-label="Close" onClick={onClose}>
        <X size={26} />
      </button>
      <div
        className="lp-viewer-stage"
        onClick={(e) => e.target === e.currentTarget && onClose()}
        onTouchStart={(e) => (startX.current = e.touches[0].clientX)}
        onTouchEnd={(e) => {
          if (startX.current === null) return;
          const dx = e.changedTouches[0].clientX - startX.current;
          if (dx < -50) go(i + 1);
          if (dx > 50) go(i - 1);
          startX.current = null;
        }}
      >
        {it.kind === 'image' && <img key={it.src} src={it.src} alt={it.caption ?? ''} />}
        {it.kind === 'video' && <video key={it.src} src={it.src} controls autoPlay playsInline />}
        {it.kind === 'youtube' && (
          <div className="lp-viewer-yt">
            <iframe key={it.src} src={ytEmbed(it.src)} title={it.caption || 'Video'} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen />
          </div>
        )}
      </div>
      {(it.caption || n > 1) && (
        <div className="lp-viewer-cap">
          {it.caption}
          {n > 1 && (
            <span>
              {i + 1} / {n}
            </span>
          )}
        </div>
      )}
      {n > 1 && (
        <>
          <button className="lp-viewer-nav left" aria-label="Previous" onClick={() => go(i - 1)}>
            <ChevronLeft size={30} />
          </button>
          <button className="lp-viewer-nav right" aria-label="Next" onClick={() => go(i + 1)}>
            <ChevronRight size={30} />
          </button>
        </>
      )}
    </div>
  );
}

// ───────── Gallery ─────────

function galleryView(g: GalleryItem): (ViewItem & { thumb: string }) | null {
  if (g.type === 'youtube') {
    const id = youtubeId(g.src);
    return id ? { kind: 'youtube', src: id, caption: g.caption, thumb: ytThumb(id) } : null;
  }
  const src = mediaSrc(g.src);
  if (!src) return null;
  return { kind: g.type, src, caption: g.caption, thumb: g.type === 'image' ? src : '' };
}

export function Gallery({ items, title }: { items: GalleryItem[]; title: string }) {
  const [group, setGroup] = useState('');
  const [open, setOpen] = useState<number | null>(null);
  const [all, setAll] = useState(false);
  const groups = useMemo(() => [...new Set(items.map((g) => g.group).filter(Boolean))], [items]);
  const shown = useMemo(
    () =>
      items
        .filter((g) => !group || g.group === group)
        .map(galleryView)
        .filter((x): x is ViewItem & { thumb: string } => !!x),
    [items, group],
  );
  const limit = all ? shown.length : 12;
  if (!shown.length && !group) return null;
  return (
    <section className="lp-sec" id="gallery">
      <div className="lp-wrap">
        <div className="lp-head">
          <div>
            <div className="lp-kicker">Players · team · events</div>
            <h2 className="lp-h2">{title || 'Gallery'}</h2>
          </div>
          {groups.length > 1 && (
            <div className="lp-tabs" role="tablist">
              {['', ...groups].map((g) => (
                <button
                  key={g || 'all'}
                  role="tab"
                  aria-selected={group === g}
                  className={group === g ? 'on' : ''}
                  onClick={() => {
                    setGroup(g);
                    setAll(false);
                  }}
                >
                  {g || 'All'}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="lp-gallery">
          {shown.slice(0, limit).map((g, k) => (
            <button key={`${g.src}-${k}`} className={`lp-tile ${k === 0 && !group ? 'big' : ''}`} onClick={() => setOpen(k)} aria-label={g.caption || (g.kind === 'image' ? 'Open picture' : 'Play video')}>
              {g.thumb ? (
                <img src={g.thumb} alt="" loading="lazy" referrerPolicy="no-referrer" />
              ) : (
                <video src={`${g.src}#t=0.5`} muted playsInline preload="metadata" tabIndex={-1} />
              )}
              {g.kind !== 'image' && (
                <span className="lp-tile-play">
                  <Play size={22} fill="currentColor" />
                </span>
              )}
              {g.caption && <span className="lp-tile-cap">{g.caption}</span>}
            </button>
          ))}
        </div>
        {shown.length > limit && (
          <div className="lp-more-row">
            <button className="lp-btn lp-btn-ghost" onClick={() => setAll(true)}>
              <Images size={16} /> Show all {shown.length}
            </button>
          </div>
        )}
      </div>
      {open !== null && <Viewer items={shown} index={open} onClose={() => setOpen(null)} />}
    </section>
  );
}

// ───────── Live & videos ─────────

type Embed = { kind: 'youtube'; id: string } | { kind: 'facebook'; href: string } | { kind: 'twitch'; channel: string } | { kind: 'link'; href: string };
export interface LiveInfo {
  live: { title: string; embed: Embed } | null;
  videos: { id: string; title: string; publishedAt: string | null; thumb: string }[];
  channelUrl: string;
  channelTitle: string;
}

export function useLive() {
  return useQuery({
    queryKey: ['public-live'],
    queryFn: async () => {
      const r = await fetch('/api/public/live');
      if (!r.ok) throw new Error(String(r.status));
      return (await r.json()) as LiveInfo;
    },
    staleTime: 60_000,
    refetchInterval: 120_000,
  });
}

function LivePlayer({ embed, title }: { embed: Embed; title: string }) {
  if (embed.kind === 'link') {
    return (
      <a className="lp-live-link" href={embed.href} target="_blank" rel="noreferrer noopener">
        <Radio size={40} />
        <b>Watch the live stream</b>
        <span>{new URL(embed.href).hostname.replace(/^www\./, '')}</span>
      </a>
    );
  }
  const src =
    embed.kind === 'youtube'
      ? ytEmbed(embed.id, true)
      : embed.kind === 'facebook'
        ? `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(embed.href)}&show_text=false&autoplay=true&mute=1`
        : `https://player.twitch.tv/?channel=${encodeURIComponent(embed.channel)}&parent=${encodeURIComponent(window.location.hostname)}&muted=true`;
  return <iframe src={src} title={title || 'Live stream'} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen />;
}

export function LiveSection({ data }: { data: LiveInfo | undefined }) {
  const [open, setOpen] = useState<number | null>(null);
  if (!data || (!data.live && !data.videos.length)) return null;
  const views: ViewItem[] = data.videos.map((v) => ({ kind: 'youtube', src: v.id, caption: v.title }));
  return (
    <section className="lp-sec lp-live-sec" id="live">
      <div className="lp-wrap">
        <div className="lp-head">
          <div>
            <div className="lp-kicker">{data.live ? 'Streaming now' : 'Watch'}</div>
            <h2 className="lp-h2">{data.live ? 'Live now' : 'Videos'}</h2>
          </div>
          {data.channelUrl && (
            <a className="lp-btn lp-btn-yt" href={data.channelUrl} target="_blank" rel="noreferrer noopener">
              <Youtube size={18} /> Subscribe
            </a>
          )}
        </div>
        {data.live && (
          <div className="lp-live-box">
            <div className="lp-live-badge">
              <span className="dot" /> LIVE
            </div>
            <div className="lp-live-frame">
              <LivePlayer embed={data.live.embed} title={data.live.title} />
            </div>
            {data.live.title && <div className="lp-live-title">{data.live.title}</div>}
          </div>
        )}
        {data.videos.length > 0 && (
          <div className="lp-videos">
            {data.videos.map((v, k) => (
              <button key={v.id} className="lp-video" onClick={() => setOpen(k)}>
                <div className="lp-video-img">
                  <img src={v.thumb} alt="" loading="lazy" referrerPolicy="no-referrer" />
                  <span className="lp-tile-play">
                    <Play size={22} fill="currentColor" />
                  </span>
                </div>
                <div className="lp-video-title">{v.title || 'Video'}</div>
              </button>
            ))}
          </div>
        )}
      </div>
      {open !== null && <Viewer items={views} index={open} onClose={() => setOpen(null)} />}
    </section>
  );
}
