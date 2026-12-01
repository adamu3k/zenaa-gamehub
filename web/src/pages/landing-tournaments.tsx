/**
 * Home page "Tournaments" section: open and running tournaments with their banner, prizes and sign-up.
 * Free: sign up here with name + phone (no account). Entry fee: create an account (or sign in), top up with
 * mobile money and sign up in the app — the fee is taken from the wallet.
 */
import { useQuery } from '@tanstack/react-query';
import { CalendarDays, CheckCircle2, Crown, Trophy, UserPlus, Users, Wallet, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { mediaSrc } from './landing-media';

interface SiteTournament {
  id: string;
  name: string;
  gameName: string;
  format: string;
  status: 'registration' | 'live' | 'completed';
  maxPlayers: number;
  players: number;
  entryFee: number;
  prizePool: number;
  prizes: { place: number; amount: number; label?: string }[];
  startsAt: string | null;
  bannerUrl: string | null;
  description: string | null;
  playersPerMatch: number;
  canSignUp: boolean;
  champion: string | null;
}
interface SiteTournaments {
  currencyCode: string;
  minorUnits: number;
  items: SiteTournament[];
}

const FORMAT: Record<string, string> = { knockout: 'Knockout', league: 'League', groups_knockout: 'Groups + knockout', heats: 'Heats', points: 'Points rounds' };

export function useSiteTournaments() {
  return useQuery({
    queryKey: ['public-site-tournaments'],
    queryFn: async () => {
      const r = await fetch('/api/public/site-tournaments');
      if (!r.ok) throw new Error(String(r.status));
      return (await r.json()) as SiteTournaments;
    },
    staleTime: 30_000,
  });
}

export function TournamentsSection({ data, customer }: { data: SiteTournaments | undefined; customer: boolean }) {
  const [signing, setSigning] = useState<SiteTournament | null>(null);
  if (!data?.items.length) return null;
  const money = (v: number) => `${data.currencyCode} ${(v / 10 ** data.minorUnits).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: data.minorUnits })}`;
  return (
    <section className="lp-sec" id="tournaments">
      <div className="lp-wrap">
        <div className="lp-head">
          <div>
            <div className="lp-kicker">Compete · win prizes</div>
            <h2 className="lp-h2">Tournaments</h2>
          </div>
          <a className="lp-btn lp-btn-ghost" href="/portal/cups">
            <Trophy size={16} /> All in the app
          </a>
        </div>
        <div className="lp-tours">
          {data.items.map((t) => {
            const banner = mediaSrc(t.bannerUrl);
            const free = t.entryFee <= 0;
            const left = t.maxPlayers - t.players;
            return (
              <article key={t.id} className={`lp-tour ${banner ? '' : 'no-img'}`}>
                <div className="lp-tour-img">
                  {banner ? <img src={banner} alt="" loading="lazy" /> : <Trophy size={44} />}
                  <span className={`lp-tour-status ${t.status}`}>{t.status === 'registration' ? 'Sign-up open' : t.status === 'live' ? 'Live now' : 'Finished'}</span>
                </div>
                <div className="lp-tour-body">
                  <h3>{t.name}</h3>
                  <div className="lp-tour-meta">
                    <span>{t.gameName}</span>
                    <span>{FORMAT[t.format] ?? t.format}</span>
                    {t.startsAt && (
                      <span>
                        <CalendarDays size={13} /> {new Date(t.startsAt).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                      </span>
                    )}
                  </div>
                  {t.description && <p className="lp-tour-desc">{t.description}</p>}
                  <div className="lp-tour-facts">
                    <span className="lp-tour-fact">
                      <Users size={14} /> {t.players}/{t.maxPlayers}
                      {t.status === 'registration' && left > 0 && left <= 5 ? ` · ${left} spot${left > 1 ? 's' : ''} left` : ''}
                    </span>
                    <span className={`lp-tour-fact ${free ? 'free' : ''}`}>{free ? 'Free entry' : `Entry ${money(t.entryFee)}`}</span>
                    {t.prizePool > 0 && <span className="lp-tour-fact prize">🏆 {money(t.prizePool)}</span>}
                  </div>
                  {t.prizes.length > 0 && (
                    <div className="lp-tour-prizes">
                      {[...t.prizes]
                        .sort((a, b) => a.place - b.place)
                        .slice(0, 3)
                        .map((p) => (
                          <span key={p.place}>
                            {['🥇', '🥈', '🥉'][p.place - 1] ?? `#${p.place}`} {money(p.amount)}
                            {p.label ? ` + ${p.label}` : ''}
                          </span>
                        ))}
                    </div>
                  )}
                  {t.champion && (
                    <div className="lp-tour-champ">
                      <Crown size={15} /> Champion: <strong>{t.champion}</strong>
                    </div>
                  )}
                  <div className="lp-tour-cta">
                    {t.canSignUp ? (
                      free ? (
                        <button className="lp-btn lp-btn-pop" onClick={() => setSigning(t)}>
                          <UserPlus size={16} /> Sign up free
                        </button>
                      ) : (
                        <a className="lp-btn lp-btn-pop" href={customer ? `/portal/cups/${t.id}` : `/portal/cups/${t.id}?signup`}>
                          <Wallet size={16} /> {customer ? `Join · pay ${money(t.entryFee)}` : 'Create account to join'}
                        </a>
                      )
                    ) : (
                      <a className="lp-btn lp-btn-ghost" href={`/portal/cups/${t.id}`}>
                        {t.status === 'registration' ? 'Full — follow it' : t.status === 'live' ? 'Follow live' : 'See results'}
                      </a>
                    )}
                  </div>
                  {t.canSignUp && !free && !customer && (
                    <div className="lp-tour-note">Entry fee is paid from your ZENAA wallet: create a free account, top up with mobile money, then tap Sign up.</div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </div>
      {signing && <SignupModal t={signing} onClose={() => setSigning(null)} />}
    </section>
  );
}

function SignupModal({ t, onClose }: { t: SiteTournament; onClose(): void }) {
  const [f, setF] = useState({ fullName: '', phone: '', gamertag: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState<null | { already: boolean }>(null);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      const r = await fetch(`/api/public/tournaments/${t.id}/signup`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ fullName: f.fullName.trim(), phone: f.phone.trim(), gamertag: f.gamertag.trim() || null }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data?.message ?? 'Sign-up failed — try again or sign up at the counter');
      setDone({ already: !!data.already });
    } catch (e2) {
      setErr((e2 as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="lp-tm-back" role="dialog" aria-modal="true" aria-label={`Sign up for ${t.name}`} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="lp-tm">
        <button className="lp-tm-x" aria-label="Close" onClick={onClose}>
          <X size={20} />
        </button>
        {done ? (
          <div className="lp-tm-done">
            <CheckCircle2 size={44} />
            <h3>{done.already ? 'You are already in!' : "You're in!"}</h3>
            <p>
              {t.name}
              {t.startsAt ? ` · ${new Date(t.startsAt).toLocaleString(undefined, { weekday: 'long', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : ''}. Come to the centre on time.
            </p>
            <p className="lp-tm-small">Want to follow the draw and your results? Activate the players app with the same phone number.</p>
            <div className="lp-tm-row">
              <a className="lp-btn lp-btn-pop" href="/portal?signup">
                Get the players app
              </a>
              <button className="lp-btn lp-btn-ghost" onClick={onClose}>
                Close
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={submit}>
            <div className="lp-kicker">Free entry</div>
            <h3 className="lp-tm-title">{t.name}</h3>
            <p className="lp-tm-small">
              {t.gameName} · {t.players}/{t.maxPlayers} players. No account needed — staff will call this number if anything changes.
            </p>
            <label className="lp-tm-field">
              <span>Full name</span>
              <input required minLength={2} maxLength={80} autoComplete="name" value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} />
            </label>
            <label className="lp-tm-field">
              <span>Phone number</span>
              <input required minLength={6} maxLength={24} type="tel" inputMode="tel" autoComplete="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="024 123 4567" />
            </label>
            <label className="lp-tm-field">
              <span>Gamertag (optional)</span>
              <input maxLength={24} value={f.gamertag} onChange={(e) => setF({ ...f, gamertag: e.target.value })} placeholder="Shown on the bracket" />
            </label>
            {err && <div className="lp-tm-err">{err}</div>}
            <button className="lp-btn lp-btn-pop lp-btn-lg" style={{ width: '100%' }} disabled={busy}>
              <UserPlus size={18} /> {busy ? 'Signing you up…' : 'Sign me up'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
