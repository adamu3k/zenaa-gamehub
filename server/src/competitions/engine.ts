/**
 * Pure competition maths — no database. Ratings, leaderboards, standings, fixtures and brackets.
 *
 * Rating: Elo (start 1000, K = 32) with the World Football Elo goal-difference multiplier, so a 5–0 counts
 * for more than a 1–0. Walkovers (byes, forfeits) never change ratings or stats.
 */

export interface PlayedMatch {
  id: string;
  homeId: string;
  awayId: string;
  homeScore: number;
  awayScore: number;
  /** Penalties decide a knockout winner but the match still counts as a draw for stats and rating. */
  winnerId: string | null;
  playedAt: Date;
  tournamentId?: string | null;
  /** Field match (race, heat, battle royale, solo run): every player's place. homeId / awayId are empty then. */
  field?: FieldEntry[];
}

export interface FieldEntry {
  customerId: string;
  place: number;
  score: number | null;
}

/** Leaderboard / heat points for 1st, 2nd, 3rd … when a game or tournament sets none. */
export const DEFAULT_PLACE_POINTS = [10, 6, 4, 3, 2, 1];
export const placePoints = (place: number, table?: number[] | null) => ((table?.length ? table : DEFAULT_PLACE_POINTS)[place - 1] ?? 0);

export type Outcome = 'W' | 'D' | 'L';

export const START_RATING = 1000;
const K = 32;
/** Players with fewer matches than this are "provisional" and listed after ranked players. */
export const MIN_RANKED_MATCHES = 3;

export const TIERS = [
  { name: 'Legend', min: 1500 },
  { name: 'Diamond', min: 1350 },
  { name: 'Platinum', min: 1200 },
  { name: 'Gold', min: 1050 },
  { name: 'Silver', min: 900 },
  { name: 'Bronze', min: -Infinity },
] as const;
export const tierFor = (rating: number) => TIERS.find((t) => rating >= t.min)!.name;

const gdMultiplier = (gd: number) => (gd <= 1 ? 1 : gd === 2 ? 1.5 : (11 + gd) / 8);

/** Rating change for the home player (the away player gets the negative). */
export function eloDelta(homeRating: number, awayRating: number, homeScore: number, awayScore: number) {
  const expected = 1 / (1 + 10 ** ((awayRating - homeRating) / 400));
  const actual = homeScore > awayScore ? 1 : homeScore === awayScore ? 0.5 : 0;
  return Math.round(K * gdMultiplier(Math.abs(homeScore - awayScore)) * (actual - expected));
}

export interface PlayerStats {
  customerId: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  gf: number;
  ga: number;
  gd: number;
  points: number;
  winRate: number;
  rating: number;
  ratingChange: number;
  peakRating: number;
  tier: string;
  /** Most recent last: e.g. ['W','W','D','L','W']. */
  form: Outcome[];
  streak: { type: Outcome; count: number } | null;
  longestWinStreak: number;
  cleanSheets: number;
  provisional: boolean;
  lastPlayedAt: string | null;
  allTimePlayed: number;
  /** Field games: top-3 finishes (races of 3+ players), average finishing place, best score. */
  podiums: number;
  avgPlace: number | null;
  bestScore: number | null;
}

interface Acc extends Omit<PlayerStats, 'winRate' | 'tier' | 'provisional' | 'ratingChange' | 'gd' | 'avgPlace'> {
  ratingAtStart: number;
  placeSum: number;
  placed: number;
  results: Outcome[];
  curWin: number;
}

/**
 * Builds per-player stats. Ratings always use every match ever played; the other numbers only count
 * matches inside [from, to) when given (weekly / monthly boards).
 */
export function computeStats(
  all: PlayedMatch[],
  opts: {
    from?: Date | null;
    to?: Date | null;
    /** ratingChange is measured from here (default: from). */ changeSince?: Date | null;
    /** Field games: points per finishing place. */ placePoints?: number[] | null;
  } = {},
): Map<string, PlayerStats> {
  const pivot = opts.changeSince ?? opts.from ?? null;
  const ms = [...all].sort((a, b) => a.playedAt.getTime() - b.playedAt.getTime() || a.id.localeCompare(b.id));
  const acc = new Map<string, Acc>();
  const get = (id: string) => {
    let a = acc.get(id);
    if (!a) {
      a = {
        customerId: id, played: 0, won: 0, drawn: 0, lost: 0, gf: 0, ga: 0, points: 0, rating: START_RATING, ratingAtStart: START_RATING,
        peakRating: START_RATING, form: [], streak: null, longestWinStreak: 0, cleanSheets: 0, lastPlayedAt: null, allTimePlayed: 0, results: [], curWin: 0,
        podiums: 0, bestScore: null, placeSum: 0, placed: 0,
      };
      acc.set(id, a);
    }
    return a;
  };
  const inWindow = (d: Date) => (!opts.from || d >= opts.from) && (!opts.to || d < opts.to);
  for (const m of ms) {
    if (m.field) {
      fieldMatch(m, m.field);
      continue;
    }
    const h = get(m.homeId);
    const a = get(m.awayId);
    const d = eloDelta(h.rating, a.rating, m.homeScore, m.awayScore);
    h.rating += d;
    a.rating -= d;
    h.peakRating = Math.max(h.peakRating, h.rating);
    a.peakRating = Math.max(a.peakRating, a.rating);
    h.allTimePlayed++;
    a.allTimePlayed++;
    if (pivot && m.playedAt < pivot) {
      h.ratingAtStart = h.rating;
      a.ratingAtStart = a.rating;
    }
    if (!inWindow(m.playedAt)) continue;
    const side = (p: Acc, gf: number, ga: number) => {
      const r: Outcome = gf > ga ? 'W' : gf === ga ? 'D' : 'L';
      p.played++;
      p.gf += gf;
      p.ga += ga;
      if (ga === 0) p.cleanSheets++;
      if (r === 'W') p.won++;
      else if (r === 'D') p.drawn++;
      else p.lost++;
      p.points += r === 'W' ? 3 : r === 'D' ? 1 : 0;
      p.results.push(r);
      p.curWin = r === 'W' ? p.curWin + 1 : 0;
      p.longestWinStreak = Math.max(p.longestWinStreak, p.curWin);
      p.lastPlayedAt = m.playedAt.toISOString();
    };
    side(h, m.homeScore, m.awayScore);
    side(a, m.awayScore, m.homeScore);
  }
  function fieldMatch(m: PlayedMatch, field: FieldEntry[]) {
    const ps = field.map((f) => ({ f, a: get(f.customerId) }));
    const n = ps.length;
    // Rating: every pair of players is a small 1-v-1 (better place wins), worth K / (n - 1) each.
    if (n >= 2) {
      const before = ps.map((p) => p.a.rating);
      const deltas = ps.map(() => 0);
      for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n; j++) {
          const e = 1 / (1 + 10 ** ((before[j] - before[i]) / 400));
          const act = ps[i].f.place < ps[j].f.place ? 1 : ps[i].f.place === ps[j].f.place ? 0.5 : 0;
          const d = (K / (n - 1)) * (act - e);
          deltas[i] += d;
          deltas[j] -= d;
        }
      }
      ps.forEach((p, i) => {
        p.a.rating += Math.round(deltas[i]);
        p.a.peakRating = Math.max(p.a.peakRating, p.a.rating);
      });
    }
    for (const { a } of ps) {
      a.allTimePlayed++;
      if (pivot && m.playedAt < pivot) a.ratingAtStart = a.rating;
    }
    if (!inWindow(m.playedAt)) return;
    for (const { f, a } of ps) {
      a.played++;
      a.lastPlayedAt = m.playedAt.toISOString();
      if (f.score != null) {
        a.gf += f.score;
        a.bestScore = a.bestScore == null ? f.score : Math.max(a.bestScore, f.score);
      }
      if (n < 2) continue; // a run on your own: score only
      a.placeSum += f.place;
      a.placed++;
      a.points += placePoints(f.place, opts.placePoints);
      if (n >= 3 && f.place <= 3) a.podiums++;
      const r: Outcome = f.place === 1 ? 'W' : 'L';
      if (r === 'W') a.won++;
      else a.lost++;
      a.results.push(r);
      a.curWin = r === 'W' ? a.curWin + 1 : 0;
      a.longestWinStreak = Math.max(a.longestWinStreak, a.curWin);
    }
  }

  const out = new Map<string, PlayerStats>();
  for (const a of acc.values()) {
    if (a.played === 0 && (opts.from || opts.to)) continue;
    let streak: PlayerStats['streak'] = null;
    for (let i = a.results.length - 1; i >= 0; i--) {
      if (!streak) streak = { type: a.results[i], count: 1 };
      else if (a.results[i] === streak.type) streak.count++;
      else break;
    }
    const { results, curWin, ratingAtStart, placeSum, placed, ...rest } = a;
    out.set(a.customerId, {
      ...rest,
      avgPlace: placed ? Math.round((placeSum / placed) * 10) / 10 : null,
      gd: a.gf - a.ga,
      form: results.slice(-5),
      streak,
      winRate: a.won + a.drawn + a.lost ? Math.round((a.won / (a.won + a.drawn + a.lost)) * 1000) / 10 : 0,
      ratingChange: a.rating - ratingAtStart,
      tier: tierFor(a.rating),
      provisional: a.allTimePlayed < MIN_RANKED_MATCHES,
    });
  }
  return out;
}

export type SortKey = 'rating' | 'points' | 'wins' | 'goals' | 'winrate' | 'best';

/** Orders players; provisional players (fewer than 3 matches) always come after ranked ones. */
export function rankPlayers(stats: PlayerStats[], sort: SortKey = 'rating') {
  const key: Record<SortKey, (p: PlayerStats) => number[]> = {
    rating: (p) => [p.rating, p.points, p.gd, p.gf],
    points: (p) => [p.points, p.gd, p.gf, p.rating],
    wins: (p) => [p.won, p.winRate, p.gd, p.rating],
    goals: (p) => [p.gf, p.gd, p.rating],
    winrate: (p) => [p.winRate, p.played, p.rating],
    best: (p) => [p.bestScore ?? -Infinity, p.gf, p.rating],
  };
  const cmp = (a: PlayerStats, b: PlayerStats) => {
    if (a.provisional !== b.provisional) return a.provisional ? 1 : -1;
    const ka = key[sort](a);
    const kb = key[sort](b);
    for (let i = 0; i < ka.length; i++) if (ka[i] !== kb[i]) return kb[i] - ka[i];
    return a.customerId.localeCompare(b.customerId);
  };
  return [...stats].sort(cmp).map((p, i) => ({ ...p, rank: i + 1 }));
}

// ───────────────────────── League / group tables ─────────────────────────

export interface StandingRow {
  customerId: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  gf: number;
  ga: number;
  gd: number;
  points: number;
  form: Outcome[];
}

/** Group/league table: points, then goal difference, goals scored, head-to-head points, then seed order. */
export function standings(
  playerIds: string[],
  ms: Pick<PlayedMatch, 'homeId' | 'awayId' | 'homeScore' | 'awayScore'>[],
  pts = { win: 3, draw: 1 },
): StandingRow[] {
  const rows = new Map(playerIds.map((id) => [id, { customerId: id, played: 0, won: 0, drawn: 0, lost: 0, gf: 0, ga: 0, gd: 0, points: 0, form: [] as Outcome[] }]));
  for (const m of ms) {
    const h = rows.get(m.homeId);
    const a = rows.get(m.awayId);
    if (!h || !a) continue;
    const apply = (r: StandingRow, gf: number, ga: number) => {
      r.played++;
      r.gf += gf;
      r.ga += ga;
      r.gd = r.gf - r.ga;
      const o: Outcome = gf > ga ? 'W' : gf === ga ? 'D' : 'L';
      if (o === 'W') (r.won++, (r.points += pts.win));
      else if (o === 'D') (r.drawn++, (r.points += pts.draw));
      else r.lost++;
      r.form = [...r.form, o].slice(-5);
    };
    apply(h, m.homeScore, m.awayScore);
    apply(a, m.awayScore, m.homeScore);
  }
  const h2h = (x: string, y: string) => {
    let px = 0;
    let py = 0;
    for (const m of ms) {
      if ((m.homeId === x && m.awayId === y) || (m.homeId === y && m.awayId === x)) {
        const xs = m.homeId === x ? m.homeScore : m.awayScore;
        const ys = m.homeId === x ? m.awayScore : m.homeScore;
        if (xs > ys) px += pts.win;
        else if (ys > xs) py += pts.win;
        else (px += pts.draw, (py += pts.draw));
      }
    }
    return py - px;
  };
  const order = new Map(playerIds.map((id, i) => [id, i]));
  return [...rows.values()].sort(
    (a, b) => b.points - a.points || b.gd - a.gd || b.gf - a.gf || h2h(a.customerId, b.customerId) || order.get(a.customerId)! - order.get(b.customerId)!,
  );
}

// ───────────────────────── Fixtures ─────────────────────────

/** Round-robin fixtures (circle method). Everyone plays everyone once, or twice with swapped sides. */
export function roundRobin(ids: string[], double = false): { round: number; homeId: string; awayId: string }[] {
  const list: (string | null)[] = [...ids];
  if (list.length % 2) list.push(null);
  const n = list.length;
  const out: { round: number; homeId: string; awayId: string }[] = [];
  for (let r = 0; r < n - 1; r++) {
    for (let i = 0; i < n / 2; i++) {
      const a = list[i];
      const b = list[n - 1 - i];
      if (a && b) out.push(r % 2 === 0 ? { round: r + 1, homeId: a, awayId: b } : { round: r + 1, homeId: b, awayId: a });
    }
    list.splice(1, 0, list.pop()!); // rotate everyone except the first
  }
  if (double) {
    const first = out.length;
    for (let i = 0; i < first; i++) out.push({ round: out[i].round + n - 1, homeId: out[i].awayId, awayId: out[i].homeId });
  }
  return out;
}

/** Splits seeded players into groups in snake order (A B C D D C B A …) so groups are balanced. */
export function snakeGroups(seeded: string[], groupCount: number): Map<string, string[]> {
  const names = Array.from({ length: groupCount }, (_, i) => String.fromCharCode(65 + i));
  const groups = new Map(names.map((n) => [n, [] as string[]]));
  seeded.forEach((id, i) => {
    const row = Math.floor(i / groupCount);
    const col = i % groupCount;
    groups.get(names[row % 2 === 0 ? col : groupCount - 1 - col])!.push(id);
  });
  return groups;
}

export const nextPow2 = (n: number) => 2 ** Math.ceil(Math.log2(Math.max(2, n)));

/** Standard bracket seeding order: 1 v 8, 4 v 5, 2 v 7, 3 v 6 … so top seeds meet as late as possible. */
export function seedOrder(size: number): number[] {
  let order = [1];
  while (order.length < size) {
    const n = order.length * 2;
    order = order.flatMap((s) => [s, n + 1 - s]);
  }
  return order;
}

/** First-round pairs for a knockout bracket; null = bye (the other player goes through). */
export function firstRound(seeded: string[]): [string | null, string | null][] {
  const size = nextPow2(seeded.length);
  const order = seedOrder(size);
  const at = (seed: number) => seeded[seed - 1] ?? null;
  const out: [string | null, string | null][] = [];
  for (let i = 0; i < size; i += 2) out.push([at(order[i]), at(order[i + 1])]);
  return out;
}

export function roundName(round: number, totalRounds: number) {
  const left = totalRounds - round;
  if (left === 0) return 'Final';
  if (left === 1) return 'Semi-finals';
  if (left === 2) return 'Quarter-finals';
  return `Round of ${2 ** (left + 1)}`;
}

// ───────────────────────── Field games: heats, places, points ─────────────────────────

/** Splits players into heats of at most `size`, balanced (sizes differ by one at most), snake order by seed. */
export function splitHeats(seeded: string[], size: number): string[][] {
  const count = Math.max(1, Math.ceil(seeded.length / Math.max(1, size)));
  const heats: string[][] = Array.from({ length: count }, () => []);
  seeded.forEach((id, i) => {
    const row = Math.floor(i / count);
    const col = i % count;
    heats[row % 2 === 0 ? col : count - 1 - col].push(id);
  });
  // Bigger heats first (stable).
  return heats.map((h, i) => ({ h, i })).sort((a, b) => b.h.length - a.h.length || a.i - b.i).map((x) => x.h);
}

/** Turns what was entered into places 1..n: given places (each used once), else from the scores (higher is better). */
export function fieldPlaces(rows: { customerId: string; place?: number | null; score?: number | null }[]): FieldEntry[] {
  const n = rows.length;
  if (rows.every((r) => r.place != null)) {
    const seen = new Set(rows.map((r) => r.place));
    if (seen.size !== n || rows.some((r) => r.place! < 1 || r.place! > n)) throw new Error(`Give each player a different place from 1 to ${n}`);
    return rows.map((r) => ({ customerId: r.customerId, place: r.place!, score: r.score ?? null }));
  }
  if (rows.every((r) => r.score != null)) {
    const sorted = [...rows].sort((a, b) => b.score! - a.score!);
    for (let i = 1; i < sorted.length; i++) if (sorted[i].score === sorted[i - 1].score) throw new Error('Two players have the same score — set their places by hand');
    return sorted.map((r, i) => ({ customerId: r.customerId, place: i + 1, score: r.score! }));
  }
  throw new Error("Enter every player's place (or every player's score)");
}

export interface PointsRow {
  customerId: string;
  played: number;
  wins: number;
  points: number;
  score: number;
}

/**
 * Points-format table: points per place in each heat; a heat of one player (solo runs) scores its score.
 * Ties: wins, then total score, then seed order.
 */
export function pointsTable(seeded: string[], heats: FieldEntry[][], table?: number[] | null): PointsRow[] {
  const rows = new Map(seeded.map((id) => [id, { customerId: id, played: 0, wins: 0, points: 0, score: 0 }]));
  for (const h of heats) {
    for (const f of h) {
      const r = rows.get(f.customerId);
      if (!r) continue;
      r.played++;
      r.score += f.score ?? 0;
      if (h.length === 1) r.points += f.score ?? 0;
      else {
        r.points += placePoints(f.place, table);
        if (f.place === 1) r.wins++;
      }
    }
  }
  const order = new Map(seeded.map((id, i) => [id, i]));
  return [...rows.values()].sort((a, b) => b.points - a.points || b.wins - a.wins || b.score - a.score || order.get(a.customerId)! - order.get(b.customerId)!);
}

/** Deterministic shuffle (points format: a different heat mix each round). */
export function mix<T>(list: T[], seed: number): T[] {
  const out = [...list];
  let x = (seed * 2654435761) | 0 || 1;
  for (let i = out.length - 1; i > 0; i--) {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    const j = Math.abs(x) % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
