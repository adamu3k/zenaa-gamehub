/**
 * v1.7 leaderboard tools: game types (1 v 1, races / free-for-all, solo score runs), recording races,
 * recording a whole series between two players, and correcting a race.
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowDownWideNarrow, Download, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ErrorBox, Field, Modal } from '../components/ui';
import { isField, isSolo, ordinal } from '../competitions/ui';
import { del, patch, post, put } from '../lib/api';
import { useApp } from '../lib/app-context';
import { CustomerPicker } from './Stations';

// ───────────────────────── Game types ─────────────────────────

export interface GamePreset {
  key: string;
  label: string;
  hint: string;
  category: string;
  scoring: string;
  allowDraws: boolean;
  mode: 'duel' | 'field';
  playersPerMatch: number;
}

/** Ready-made game types: pick one, then adjust if needed. */
export const GAME_PRESETS: GamePreset[] = [
  { key: 'football', label: 'Football (FC, eFootball)', hint: '1 v 1 · goals · draws allowed', category: 'football', scoring: 'goals', allowDraws: true, mode: 'duel', playersPerMatch: 2 },
  { key: 'basketball', label: 'Basketball (NBA 2K)', hint: '1 v 1 · points · no draws', category: 'basketball', scoring: 'points', allowDraws: false, mode: 'duel', playersPerMatch: 2 },
  { key: 'fighting', label: 'Fighting 1 v 1 (Mortal Kombat, Tekken, Street Fighter)', hint: '1 v 1 · rounds · no draws', category: 'fighting', scoring: 'rounds', allowDraws: false, mode: 'duel', playersPerMatch: 2 },
  { key: 'shooter', label: 'Shooter 1 v 1 (Call of Duty, Valorant)', hint: '1 v 1 · kills or rounds · no draws', category: 'shooter', scoring: 'kills', allowDraws: false, mode: 'duel', playersPerMatch: 2 },
  { key: 'wrestling', label: 'Wrestling 1 v 1 (WWE 2K)', hint: '1 v 1 · falls · no draws', category: 'wrestling', scoring: 'rounds', allowDraws: false, mode: 'duel', playersPerMatch: 2 },
  { key: 'sports', label: 'Other sports 1 v 1 (tennis, UFC, cricket)', hint: '1 v 1 · points', category: 'sports', scoring: 'points', allowDraws: false, mode: 'duel', playersPerMatch: 2 },
  { key: 'racing', label: 'Racing (Gran Turismo, F1, Forza, Mario Kart)', hint: '2–8 players · finishing places · points per place', category: 'racing', scoring: 'score', allowDraws: false, mode: 'field', playersPerMatch: 4 },
  { key: 'party_fight', label: 'Fighting 3–4 players (Smash Bros, 4-player brawl)', hint: '3–4 players · places', category: 'fighting', scoring: 'kills', allowDraws: false, mode: 'field', playersPerMatch: 4 },
  { key: 'battle_royale', label: 'Battle royale (Fortnite, Warzone)', hint: 'up to 8 players · places + kills', category: 'battle_royale', scoring: 'kills', allowDraws: false, mode: 'field', playersPerMatch: 8 },
  { key: 'solo', label: 'One player, best score (adventure, arcade, time trial)', hint: '1 player at a time · highest score wins', category: 'adventure', scoring: 'score', allowDraws: false, mode: 'field', playersPerMatch: 1 },
];

export const CATEGORY_LABEL: Record<string, string> = {
  football: 'Football',
  basketball: 'Basketball',
  fighting: 'Fighting',
  racing: 'Racing',
  shooter: 'Shooter',
  wrestling: 'Wrestling',
  battle_royale: 'Battle royale',
  sports: 'Sports',
  adventure: 'Adventure',
  other: 'Other',
};

export const SCORE_LABEL: Record<string, string> = { goals: 'Goals', points: 'Points', rounds: 'Rounds', kills: 'Kills', score: 'Score' };

/** Guess the type from a game name / genre (Settings → Public home page → Games). */
export function presetFor(name: string, tag = ''): GamePreset {
  const t = `${name} ${tag}`.toLowerCase();
  const by = (k: string) => GAME_PRESETS.find((p) => p.key === k)!;
  if (/fc ?\d|fifa|efootball|pes|football|soccer/.test(t)) return by('football');
  if (/nba|basket/.test(t)) return by('basketball');
  if (/wwe|wrestl/.test(t)) return by('wrestling');
  if (/smash|brawl/.test(t)) return by('party_fight');
  if (/mortal|kombat|tekken|street fighter|fighting|dragon ball|naruto/.test(t)) return by('fighting');
  if (/call of duty|cod|valorant|shooter|halo|counter/.test(t)) return by('shooter');
  if (/fortnite|warzone|pubg|battle royale|apex/.test(t)) return by('battle_royale');
  if (/gran turismo|forza|\bf1\b|racing|kart|need for speed|wheel|crew/.test(t)) return by('racing');
  if (/spider|adventure|god of war|arcade|platform|story|solo/.test(t)) return by('solo');
  if (/ufc|tennis|cricket|golf|sport/.test(t)) return by('sports');
  return by('football');
}

export function gameTypeLine(g: any) {
  if (g.mode === 'field') {
    return g.playersPerMatch <= 1 ? `One player at a time · best ${(SCORE_LABEL[g.scoring] ?? 'score').toLowerCase()}` : `Up to ${g.playersPerMatch} players · places`;
  }
  return `1 v 1 · ${(SCORE_LABEL[g.scoring] ?? g.scoring).toLowerCase()}${g.allowDraws ? ' · draws allowed' : ' · no draws'}`;
}

const blankGame = { name: '', shortName: '', preset: 'football', scoring: 'goals', allowDraws: true, mode: 'duel', playersPerMatch: 2, category: 'football', placePoints: '' };

function GameForm({ game, onDone }: { game?: any; onDone(): void }) {
  const qc = useQueryClient();
  const [f, setF] = useState(() =>
    game
      ? { ...blankGame, ...game, shortName: game.shortName ?? '', preset: '', placePoints: (game.placePoints ?? []).join(', ') }
      : { ...blankGame },
  );
  const pick = (key: string) => {
    const p = GAME_PRESETS.find((x) => x.key === key);
    if (p) setF({ ...f, preset: key, scoring: p.scoring, allowDraws: p.allowDraws, mode: p.mode, playersPerMatch: p.playersPerMatch, category: p.category });
  };
  const body = () => ({
    name: f.name.trim(),
    shortName: f.shortName.trim() || null,
    scoring: f.scoring,
    allowDraws: f.mode === 'duel' ? f.allowDraws : false,
    mode: f.mode,
    playersPerMatch: f.mode === 'duel' ? 2 : Number(f.playersPerMatch),
    category: f.category,
    placePoints: String(f.placePoints)
      .split(/[,\s]+/)
      .filter(Boolean)
      .map(Number)
      .filter((n) => Number.isFinite(n) && n >= 0)
      .slice(0, 8),
  });
  const save = useMutation({
    mutationFn: () => (game ? patch(`/api/games/${game.id}`, body()) : post('/api/games', body())),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['competitions'] });
      onDone();
    },
  });
  const field = f.mode === 'field';
  return (
    <div className="card card-pad" style={{ display: 'grid', gap: 10 }}>
      <ErrorBox error={save.error} />
      {!game && (
        <Field label="Type of game">
          <select className="select" value={f.preset} onChange={(e) => pick(e.target.value)}>
            {GAME_PRESETS.map((p) => (
              <option key={p.key} value={p.key}>
                {p.label} — {p.hint}
              </option>
            ))}
          </select>
        </Field>
      )}
      <div className="form-grid">
        <Field label="Name">
          <input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="EA SPORTS FC 26, Gran Turismo 7…" />
        </Field>
        <Field label="Short name (chips, TV)">
          <input className="input" value={f.shortName} maxLength={16} onChange={(e) => setF({ ...f, shortName: e.target.value })} placeholder="FC 26" />
        </Field>
        <Field label="How a match is played">
          <select className="select" value={f.mode} onChange={(e) => setF({ ...f, mode: e.target.value, playersPerMatch: e.target.value === 'duel' ? 2 : Math.max(1, Number(f.playersPerMatch) || 4) })}>
            <option value="duel">1 v 1 with a score</option>
            <option value="field">Several players finish in places (race, battle royale, 4-player) or one player for a score</option>
          </select>
        </Field>
        {field ? (
          <Field label="Players in one race / match" hint="1 = one player alone, best score wins">
            <select className="select" value={f.playersPerMatch} onChange={(e) => setF({ ...f, playersPerMatch: Number(e.target.value) })}>
              {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                <option key={n} value={n}>
                  {n === 1 ? '1 (solo score run)' : `up to ${n}`}
                </option>
              ))}
            </select>
          </Field>
        ) : (
          <Field label="Draws">
            <label className="check">
              <input type="checkbox" checked={f.allowDraws} onChange={(e) => setF({ ...f, allowDraws: e.target.checked })} /> A match can end level
            </label>
          </Field>
        )}
        <Field label={field ? 'Score counted (optional)' : 'Scored in'}>
          <select className="select" value={f.scoring} onChange={(e) => setF({ ...f, scoring: e.target.value })}>
            {Object.entries(SCORE_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Category">
          <select className="select" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>
            {Object.entries(CATEGORY_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </Field>
        {field && Number(f.playersPerMatch) > 1 && (
          <Field label="Leaderboard points for 1st, 2nd, 3rd…" hint="Empty = 10, 6, 4, 3, 2, 1">
            <input className="input" value={f.placePoints} onChange={(e) => setF({ ...f, placePoints: e.target.value })} placeholder="10, 6, 4, 3, 2, 1" />
          </Field>
        )}
      </div>
      <div className="toolbar">
        <button className="btn btn-primary" disabled={f.name.trim().length < 2 || save.isPending} onClick={() => save.mutate()}>
          {game ? 'Save game' : 'Add game'}
        </button>
        <button className="btn" onClick={onDone}>
          Cancel
        </button>
      </div>
    </div>
  );
}

export function GamesModal({ games, onClose }: { games: any[]; onClose(): void }) {
  const { settings } = useApp();
  const qc = useQueryClient();
  const [editing, setEditing] = useState<any>(null);
  const [adding, setAdding] = useState(false);
  const toggle = useMutation({
    mutationFn: (g: any) => patch(`/api/games/${g.id}`, { active: !g.active }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['competitions'] }),
  });
  // Games on the home page (Settings → Public home page) that are not on the leaderboard yet.
  const known = new Set(games.map((g) => g.name.toLowerCase()));
  const venue = ((settings as any).website?.games ?? []).filter((g: any) => g.name && !known.has(g.name.trim().toLowerCase()));
  const addOne = (g: any) => {
    const p = presetFor(g.name, g.tag);
    return post('/api/games', { name: g.name.trim().slice(0, 60), scoring: p.scoring, allowDraws: p.allowDraws, mode: p.mode, playersPerMatch: p.playersPerMatch, category: p.category });
  };
  const importOne = useMutation({ mutationFn: addOne, onSettled: () => qc.invalidateQueries({ queryKey: ['competitions'] }) });
  const importAll = useMutation({
    mutationFn: async () => {
      for (const g of venue) await addOne(g);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['competitions'] }),
  });
  return (
    <Modal wide title="Leaderboard games" onClose={onClose}>
      <ErrorBox error={toggle.error || importAll.error || importOne.error} />
      <div className="hint">
        Each game has its own leaderboard. <strong>1 v 1</strong> games (FC, NBA, Mortal Kombat, Call of Duty…) are scored like a match. <strong>Race / free-for-all</strong> games (racing, battle royale, 4-player fighting) record
        each player's finishing place; a game for <strong>one player</strong> records the best score.
      </div>
      <div className="card list">
        {games.map((g) =>
          editing?.id === g.id ? (
            <div key={g.id} style={{ padding: 8 }}>
              <GameForm game={g} onDone={() => setEditing(null)} />
            </div>
          ) : (
            <div key={g.id} className="list-item">
              <span style={{ minWidth: 0 }}>
                <strong>{g.name}</strong> {!g.active && <span className="badge">hidden</span>}
                <div className="dim" style={{ fontSize: 12 }}>
                  {CATEGORY_LABEL[g.category] ?? 'Other'} · {gameTypeLine(g)}
                </div>
              </span>
              <span className="toolbar" style={{ gap: 6 }}>
                <button className="btn btn-sm" onClick={() => setEditing(g)}>
                  <Pencil size={13} /> Edit
                </button>
                <button className="btn btn-sm" onClick={() => toggle.mutate(g)}>
                  {g.active ? 'Hide' : 'Show'}
                </button>
              </span>
            </div>
          ),
        )}
      </div>
      {venue.length > 0 && (
        <div className="card card-pad" style={{ display: 'grid', gap: 8 }}>
          <div className="toolbar" style={{ flexWrap: 'wrap' }}>
            <span style={{ flex: '1 1 260px' }}>
              <strong>Games on your home page</strong> that are not on the leaderboard yet. Add the ones you run competitions for (the type is guessed — edit it after if needed).
            </span>
            <button className="btn btn-sm" disabled={importAll.isPending} onClick={() => importAll.mutate()}>
              <Download size={14} /> {importAll.isPending ? 'Adding…' : 'Add all'}
            </button>
          </div>
          <div className="toolbar" style={{ flexWrap: 'wrap', gap: 6 }}>
            {venue.map((g: any) => (
              <button key={g.name} className="btn btn-sm" disabled={importOne.isPending} onClick={() => importOne.mutate(g)} title={presetFor(g.name, g.tag).label}>
                <Plus size={13} /> {g.name} <span className="dim">· {CATEGORY_LABEL[presetFor(g.name, g.tag).category]}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {adding ? (
        <GameForm onDone={() => setAdding(false)} />
      ) : (
        <div>
          <button className="btn btn-primary" onClick={() => setAdding(true)}>
            <Plus size={15} /> Add a game
          </button>
        </div>
      )}
    </Modal>
  );
}

// ───────────────────────── Places & scores editor ─────────────────────────

export interface FieldRowInput {
  customerId: string;
  name: string;
  place: string;
  score: string;
}

/** One line per player: finishing place and (optional) score. "Order by score" fills the places. */
export function FieldEditor({ rows, onChange, scoring, solo, onRemove }: { rows: FieldRowInput[]; onChange(rows: FieldRowInput[]): void; scoring?: string; solo?: boolean; onRemove?(i: number): void }) {
  const n = rows.length;
  const set = (i: number, k: 'place' | 'score', v: string) => onChange(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const byScore = () => {
    const sorted = [...rows].map((r, i) => ({ r, i })).sort((a, b) => Number(b.r.score || -1) - Number(a.r.score || -1));
    const places = new Map(sorted.map((x, k) => [x.i, String(k + 1)]));
    onChange(rows.map((r, i) => ({ ...r, place: places.get(i)! })));
  };
  const word = SCORE_LABEL[scoring ?? 'score'] ?? 'Score';
  return (
    <div>
      <div className="cx-field-row dim" style={{ fontSize: 12, fontWeight: 700 }}>
        <span>Player</span>
        <span>{solo ? '' : 'Place'}</span>
        <span>
          {word}
          {solo ? '' : ' (optional)'}
        </span>
        <span />
      </div>
      {rows.map((r, i) => (
        <div key={r.customerId} className="cx-field-row">
          <strong style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.name}</strong>
          {solo ? (
            <span />
          ) : (
            <select className="select" value={r.place} onChange={(e) => set(i, 'place', e.target.value)} aria-label={`${r.name} place`}>
              <option value="">—</option>
              {Array.from({ length: n }, (_, k) => (
                <option key={k} value={k + 1}>
                  {ordinal(k + 1)}
                </option>
              ))}
            </select>
          )}
          <input className="input num" inputMode="numeric" value={r.score} onChange={(e) => set(i, 'score', e.target.value.replace(/\D/g, ''))} aria-label={`${r.name} ${word}`} />
          {onRemove ? (
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => onRemove(i)} aria-label={`Remove ${r.name}`}>
              <X size={14} />
            </button>
          ) : (
            <span />
          )}
        </div>
      ))}
      {!solo && n > 1 && (
        <button type="button" className="btn btn-sm btn-ghost" style={{ marginTop: 6 }} disabled={rows.some((r) => r.score === '')} onClick={byScore}>
          <ArrowDownWideNarrow size={14} /> Places from the scores
        </button>
      )}
    </div>
  );
}

/** What the server expects: places if all are set, otherwise scores (the server orders them). */
export function fieldPayload(rows: FieldRowInput[]) {
  const allPlaces = rows.every((r) => r.place !== '');
  return rows.map((r) => ({ customerId: r.customerId, place: allPlaces ? Number(r.place) : null, score: r.score === '' ? null : Number(r.score) }));
}

export function fieldReady(rows: FieldRowInput[], solo?: boolean) {
  if (!rows.length) return false;
  if (solo) return rows.every((r) => r.score !== '');
  const places = rows.map((r) => r.place);
  if (places.every((p) => p !== '')) return new Set(places).size === rows.length;
  return rows.every((r) => r.score !== '');
}

// ───────────────────────── Record a race / solo run ─────────────────────────

export function RecordFieldForm({ game, onSaved }: { game: any; onSaved(): void }) {
  const { toast } = useApp();
  const qc = useQueryClient();
  const solo = isSolo(game);
  const max = Math.max(1, Math.min(8, solo ? 8 : game.playersPerMatch || 8));
  const [rows, setRows] = useState<FieldRowInput[]>([]);
  const [note, setNote] = useState('');
  const save = useMutation({
    mutationFn: () => post('/api/matches', { gameId: game.id, field: fieldPayload(rows), note: note || null }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['competitions'] });
      toast('success', solo ? 'Score saved' : 'Race result saved');
      onSaved();
    },
  });
  return (
    <>
      <ErrorBox error={save.error} />
      <div className="hint">
        {solo
          ? 'Add each player who had a run and their score. Several players in one go are ranked against each other (highest score wins).'
          : `Add the ${max} players of this ${game.category === 'racing' ? 'race' : 'match'}, then set each one's finishing place — or type the scores and press "Places from the scores".`}
      </div>
      {rows.length < 8 && (
        <Field label={`Add a player (${rows.length}/${solo ? 8 : max})`}>
          <CustomerPicker
            value={null}
            onChange={(c) => c && !rows.some((r) => r.customerId === c.id) && rows.length < 8 && setRows([...rows, { customerId: c.id, name: c.gamertag || c.fullName, place: '', score: '' }])}
          />
        </Field>
      )}
      {rows.length > 0 && <FieldEditor rows={rows} onChange={setRows} scoring={game.scoring} solo={solo} onRemove={(i) => setRows(rows.filter((_, j) => j !== i))} />}
      <Field label="Note (optional)">
        <input className="input" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Suzuka, 5 laps" />
      </Field>
      <div>
        <button className="btn btn-primary" disabled={!fieldReady(rows, solo) || (!solo && rows.length < 2) || save.isPending} onClick={() => save.mutate()}>
          Save result
        </button>
      </div>
    </>
  );
}

// ───────────────────────── Series: many matches between two players ─────────────────────────

export function SeriesForm({ game, onSaved }: { game: any; onSaved(): void }) {
  const { toast } = useApp();
  const qc = useQueryClient();
  const [home, setHome] = useState<any>(null);
  const [away, setAway] = useState<any>(null);
  const [rows, setRows] = useState(() => Array.from({ length: 5 }, () => ({ h: '', a: '' })));
  const filled = rows.filter((r) => r.h !== '' && r.a !== '');
  const partial = rows.some((r) => (r.h === '') !== (r.a === ''));
  const level = !game.allowDraws && filled.some((r) => r.h === r.a);
  const hw = filled.filter((r) => Number(r.h) > Number(r.a)).length;
  const aw = filled.filter((r) => Number(r.a) > Number(r.h)).length;
  const hg = filled.reduce((s, r) => s + Number(r.h), 0);
  const ag = filled.reduce((s, r) => s + Number(r.a), 0);
  const hn = home ? home.gamertag || home.fullName : 'Player 1';
  const an = away ? away.gamertag || away.fullName : 'Player 2';
  const save = useMutation({
    mutationFn: () => post<any>('/api/matches/series', { gameId: game.id, homeId: home.id, awayId: away.id, games: filled.map((r) => ({ homeScore: Number(r.h), awayScore: Number(r.a) })) }),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ['competitions'] });
      toast('success', `${r.matches} matches saved: ${hn} ${r.homeWins} wins, ${an} ${r.awayWins} wins, ${r.draws} draws`);
      onSaved();
    },
  });
  const set = (i: number, k: 'h' | 'a', v: string) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v.replace(/\D/g, '') } : r)));
  return (
    <>
      <ErrorBox error={save.error} />
      <div className="hint">For two players who played many games (for example 20 games of FC): type each game's score. Every game counts on its own in the leaderboard, with its goals.</div>
      <div className="form-grid">
        <Field label="Player 1">
          <CustomerPicker value={home} onChange={setHome} />
        </Field>
        <Field label="Player 2">
          <CustomerPicker value={away} onChange={setAway} />
        </Field>
      </div>
      <div>
        <div className="cx-series-row dim" style={{ fontSize: 12, fontWeight: 700 }}>
          <span>#</span>
          <span style={{ textAlign: 'center' }}>{hn}</span>
          <span />
          <span style={{ textAlign: 'center' }}>{an}</span>
          <span />
        </div>
        {rows.map((r, i) => (
          <div key={i} className="cx-series-row">
            <span className="dim num">{i + 1}</span>
            <input className="input num" inputMode="numeric" value={r.h} onChange={(e) => set(i, 'h', e.target.value)} aria-label={`Game ${i + 1} ${hn}`} />
            <span className="dim">–</span>
            <input className="input num" inputMode="numeric" value={r.a} onChange={(e) => set(i, 'a', e.target.value)} aria-label={`Game ${i + 1} ${an}`} />
            <button type="button" className="btn btn-sm btn-ghost" disabled={rows.length <= 1} onClick={() => setRows(rows.filter((_, j) => j !== i))} aria-label={`Remove game ${i + 1}`}>
              <Trash2 size={13} />
            </button>
          </div>
        ))}
        <div className="toolbar" style={{ gap: 6 }}>
          <button type="button" className="btn btn-sm" disabled={rows.length >= 50} onClick={() => setRows([...rows, { h: '', a: '' }])}>
            <Plus size={13} /> 1 more game
          </button>
          <button type="button" className="btn btn-sm" disabled={rows.length >= 50} onClick={() => setRows([...rows, ...Array.from({ length: Math.min(5, 50 - rows.length) }, () => ({ h: '', a: '' }))])}>
            <Plus size={13} /> 5 more
          </button>
        </div>
      </div>
      {filled.length > 0 && (
        <div className="card card-pad" style={{ textAlign: 'center' }}>
          <strong>
            {filled.length} game{filled.length > 1 ? 's' : ''}: {hn} {hw} – {filled.length - hw - aw} – {aw} {an}
          </strong>
          <div className="dim" style={{ fontSize: 12 }}>
            wins – draws – wins · goals {hg}:{ag}
          </div>
        </div>
      )}
      {level && <div className="hint">{game.name} has no draws — fix the level scores.</div>}
      {partial && <div className="hint">A game has only one score — fill both or clear it.</div>}
      <div>
        <button className="btn btn-primary" disabled={!home || !away || home.id === away.id || !filled.length || partial || level || save.isPending} onClick={() => save.mutate()}>
          Save {filled.length || ''} game{filled.length === 1 ? '' : 's'}
        </button>
      </div>
    </>
  );
}

// ───────────────────────── Correct a race ─────────────────────────

export function EditFieldModal({ match, solo, onClose }: { match: any; solo?: boolean; onClose(): void }) {
  const { toast, can } = useApp();
  const admin = can('competitions.admin');
  const qc = useQueryClient();
  const [rows, setRows] = useState<FieldRowInput[]>(() =>
    [...(match.field ?? [])]
      .sort((a: any, b: any) => (a.place ?? 99) - (b.place ?? 99) || a.slot - b.slot)
      .map((f: any) => ({ customerId: f.customerId, name: f.player?.fullName ?? f.player?.name ?? '?', place: f.place ? String(f.place) : '', score: f.score != null ? String(f.score) : '' })),
  );
  const single = rows.length === 1;
  const done = () => {
    qc.invalidateQueries({ queryKey: ['competitions'] });
    qc.invalidateQueries({ queryKey: ['tournament'] });
    onClose();
  };
  const save = useMutation({
    mutationFn: () => put(`/api/matches/${match.id}/result`, { field: single ? [{ customerId: rows[0].customerId, place: 1, score: rows[0].score === '' ? null : Number(rows[0].score) }] : fieldPayload(rows) }),
    onSuccess: () => (toast('success', match.status === 'completed' ? 'Result corrected' : 'Result saved'), done()),
  });
  const remove = useMutation({ mutationFn: () => del(`/api/matches/${match.id}`), onSuccess: () => (toast('success', 'Match deleted'), done()) });
  const clear = useMutation({
    mutationFn: () => post<{ cleared: number }>(`/api/matches/${match.id}/clear`, { cascade: admin }),
    onSuccess: (r) => (toast('success', r.cleared > 1 ? `${r.cleared} results cleared` : 'Result cleared'), done()),
  });
  const played = match.status === 'completed';
  return (
    <Modal
      title={match.stage === 'heat' ? `Heat ${(match.bracketSlot ?? 0) + 1}` : match.stage === 'points' ? `Round ${match.round} · ${single ? 'run' : `heat ${(match.bracketSlot ?? 0) + 1}`}` : `Match #${match.number}`}
      onClose={onClose}
      footer={
        <>
          {played && match.tournamentId && (
            <button className="btn btn-ghost" style={{ color: 'var(--danger)', marginRight: 'auto' }} disabled={clear.isPending} onClick={() => window.confirm(admin ? 'Clear this result? Later rounds drawn from it are cleared too.' : 'Clear this result?') && clear.mutate()}>
              Clear result
            </button>
          )}
          {!match.tournamentId && (
            <button className="btn btn-ghost" style={{ color: 'var(--danger)', marginRight: 'auto' }} disabled={remove.isPending} onClick={() => window.confirm('Delete this race / run? It leaves the leaderboard.') && remove.mutate()}>
              Delete
            </button>
          )}
          <button className="btn" onClick={onClose}>
            Close
          </button>
          <button className="btn btn-primary" disabled={save.isPending || !(single ? rows[0].score !== '' || !solo : fieldReady(rows, solo))} onClick={() => save.mutate()}>
            {played ? 'Save correction' : 'Save result'}
          </button>
        </>
      }
    >
      <ErrorBox error={save.error || remove.error || clear.error} />
      {match.gameName && <div className="dim" style={{ fontSize: 13 }}>{match.gameName}</div>}
      {match.tournamentId && match.tournamentName && (
        <div className="hint">
          Tournament: <Link to={`/tournaments/${match.tournamentId}`} onClick={onClose}>{match.tournamentName}</Link>
        </div>
      )}
      <FieldEditor rows={rows} onChange={setRows} scoring={match.scoring} solo={solo || single} />
      <div className="hint">Rankings are worked out again from all results after saving.</div>
    </Modal>
  );
}

export { isField };
