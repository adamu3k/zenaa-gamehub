import { and, asc, desc, eq, inArray, isNotNull, or, sql } from 'drizzle-orm';
import type { Ctx } from '../context.js';
import type { DbOrTx } from '../db/index.js';
import { leaderboardAdjustments, matchPlayers, matches, tournaments } from '../db/schema.js';
import { getGame, loadPlayers, ref } from './common.js';
import { computeStats, rankPlayers, tierFor, type FieldEntry, type PlayedMatch, type PlayerStats, type SortKey } from './engine.js';

export type FieldRow = typeof matchPlayers.$inferSelect;

/** Players of field matches (races, heats, solo runs), by match id, in finishing order. */
export async function loadField(db: DbOrTx, matchIds: string[]): Promise<Map<string, FieldRow[]>> {
  const out = new Map<string, FieldRow[]>();
  if (!matchIds.length) return out;
  const rows = await db.select().from(matchPlayers).where(inArray(matchPlayers.matchId, matchIds)).orderBy(asc(matchPlayers.slot));
  for (const r of rows) {
    const list = out.get(r.matchId) ?? [];
    list.push(r);
    out.set(r.matchId, list);
  }
  for (const list of out.values()) list.sort((a, b) => (a.place ?? 99) - (b.place ?? 99) || a.slot - b.slot);
  return out;
}

/** Match cards with their players (field matches included). */
export async function viewMatches(db: DbOrTx, rows: (typeof matches.$inferSelect)[], staff: boolean, extraIds: (string | null)[] = []) {
  const field = await loadField(db, rows.filter((m) => m.field).map((m) => m.id));
  const players = await loadPlayers(db, [...rows.flatMap((m) => [m.homeId, m.awayId]), ...[...field.values()].flat().map((f) => f.customerId), ...extraIds]);
  return { players, field, view: (m: typeof matches.$inferSelect) => matchView(m, players, staff, field.get(m.id)) };
}

export type Period = 'all' | 'month' | 'week';

/** Start of the current week (Monday) or month in the server's local time zone (Settings → time zone). */
export function periodStart(period: Period, now: Date) {
  if (period === 'all') return null;
  const d = new Date(now.getFullYear(), now.getMonth(), period === 'month' ? 1 : now.getDate());
  if (period === 'week') d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
}

export async function playedMatches(db: DbOrTx, gameId: string): Promise<PlayedMatch[]> {
  const rows = await db
    .select()
    .from(matches)
    .where(and(eq(matches.gameId, gameId), eq(matches.status, 'completed'), eq(matches.walkover, false)));
  const field = await loadField(db, rows.filter((m) => m.field).map((m) => m.id));
  const fieldMatches: PlayedMatch[] = rows
    .filter((m) => m.field && (field.get(m.id) ?? []).every((f) => f.place != null) && (field.get(m.id) ?? []).length > 0)
    .map((m) => ({
      id: m.id,
      homeId: '',
      awayId: '',
      homeScore: 0,
      awayScore: 0,
      winnerId: m.winnerId,
      playedAt: m.playedAt ?? m.updatedAt,
      tournamentId: m.tournamentId,
      field: field.get(m.id)!.map((f): FieldEntry => ({ customerId: f.customerId, place: f.place!, score: f.score })),
    }));
  return rows
    .filter((m) => !m.field && m.homeId && m.awayId && m.homeScore != null && m.awayScore != null)
    .map((m): PlayedMatch => ({
      id: m.id,
      homeId: m.homeId!,
      awayId: m.awayId!,
      homeScore: m.homeScore!,
      awayScore: m.awayScore!,
      winnerId: m.winnerId,
      playedAt: m.playedAt ?? m.updatedAt,
      tournamentId: m.tournamentId,
    }))
    .concat(fieldMatches);
}

export type Adjustment = typeof leaderboardAdjustments.$inferSelect;

export async function loadAdjustments(db: DbOrTx, gameId: string) {
  const rows = await db.select().from(leaderboardAdjustments).where(eq(leaderboardAdjustments.gameId, gameId));
  return new Map(rows.map((r) => [r.customerId, r]));
}

/** Staff corrections on top of the match maths: rating (always) and points (all-time board only). */
export function applyAdjustments(stats: Map<string, PlayerStats>, adj: Map<string, Adjustment>, opts: { allTime: boolean }) {
  for (const [id, a] of adj) {
    const s = stats.get(id);
    if (!s) continue;
    if (a.rating) {
      s.rating += a.rating;
      s.peakRating = Math.max(s.peakRating, s.rating);
      s.tier = tierFor(s.rating);
    }
    if (a.points && opts.allTime) s.points += a.points;
  }
  return stats;
}

export async function leaderboard(
  ctx: Ctx,
  opts: { gameId?: string | null; period?: Period; sort?: SortKey; limit?: number; staff?: boolean; viewerId?: string | null },
) {
  const now = ctx.clock.now();
  const game = await getGame(ctx.db, opts.gameId);
  const period = opts.period ?? 'all';
  const from = periodStart(period, now);
  const all = await playedMatches(ctx.db, game.id);
  const stats = computeStats(all, { from, changeSince: from ?? new Date(now.getTime() - 7 * 86_400_000), placePoints: game.placePoints });
  const adj = await loadAdjustments(ctx.db, game.id);
  applyAdjustments(stats, adj, { allTime: period === 'all' });
  const players = await loadPlayers(ctx.db, [...stats.keys()]);
  const champs = await ctx.db
    .select({ championId: tournaments.championId })
    .from(tournaments)
    .where(and(eq(tournaments.gameId, game.id), eq(tournaments.status, 'completed'), isNotNull(tournaments.championId)));
  const titles = new Map<string, number>();
  for (const c of champs) titles.set(c.championId!, (titles.get(c.championId!) ?? 0) + 1);

  const excluded = [...stats.values()].filter((s) => adj.get(s.customerId)?.excluded);
  const visible = [...stats.values()].filter(
    (s) => !adj.get(s.customerId)?.excluded && (opts.staff || !players.get(s.customerId)?.hidden || s.customerId === opts.viewerId),
  );
  const solo = game.mode === 'field' && game.playersPerMatch <= 1;
  const ranked = rankPlayers(visible, opts.sort ?? (solo ? 'best' : period === 'all' ? 'rating' : 'points')).map((s) => {
    const p = players.get(s.customerId);
    const a = adj.get(s.customerId);
    return {
      ...s,
      player: ref(p, !!opts.staff),
      name: p?.name ?? '?',
      avatarUrl: p && (opts.staff || !p.hidden) ? p.avatarUrl : null,
      titles: titles.get(s.customerId) ?? 0,
      ...(opts.staff && a && (a.rating || a.points) ? { adjustment: { rating: a.rating, points: a.points, note: a.note } } : {}),
    };
  });

  // Highlights for the window.
  const windowMatches = all.filter((m) => !from || m.playedAt >= from);
  const big = windowMatches
    .filter((m) => !m.field).sort((a, b) => Math.abs(b.homeScore - b.awayScore) - Math.abs(a.homeScore - a.awayScore) || b.playedAt.getTime() - a.playedAt.getTime())[0];
  const best = (f: (r: (typeof ranked)[number]) => number) => [...ranked].sort((a, b) => f(b) - f(a))[0];
  const pick = (r: (typeof ranked)[number] | undefined, value: number | undefined) => (r && value ? { name: r.name, player: r.player, value } : null);
  const topScorer = best((r) => r.gf);
  const streaker = best((r) => r.longestWinStreak);
  const busiest = best((r) => r.played);
  const hot = best((r) => (r.streak?.type === 'W' ? r.streak.count : 0));
  const highlights = {
    biggestWin:
      big && big.homeScore !== big.awayScore
        ? {
            winner: ref(players.get(big.homeScore > big.awayScore ? big.homeId : big.awayId), !!opts.staff),
            loser: ref(players.get(big.homeScore > big.awayScore ? big.awayId : big.homeId), !!opts.staff),
            score: `${Math.max(big.homeScore, big.awayScore)}–${Math.min(big.homeScore, big.awayScore)}`,
            playedAt: big.playedAt.toISOString(),
          }
        : null,
    topScorer: pick(topScorer, topScorer?.gf),
    longestStreak: pick(streaker, streaker?.longestWinStreak),
    mostActive: pick(busiest, busiest?.played),
    onFire: hot?.streak?.type === 'W' && hot.streak.count >= 2 ? { name: hot.name, player: hot.player, value: hot.streak.count } : null,
  };
  const me = opts.viewerId ? (ranked.find((r) => r.customerId === opts.viewerId) ?? null) : null;
  return {
    game,
    period,
    from: from?.toISOString() ?? null,
    totals: {
      matches: windowMatches.length,
      goals: windowMatches.reduce((t, m) => t + (m.field ? m.field.reduce((x, f) => x + (f.score ?? 0), 0) : m.homeScore + m.awayScore), 0),
      players: ranked.length,
    },
    rows: ranked.slice(0, opts.limit ?? 100),
    me,
    /** Staff only: players taken off the rankings. */
    excluded: opts.staff
      ? excluded.map((s) => ({ customerId: s.customerId, name: players.get(s.customerId)?.name ?? '?', player: ref(players.get(s.customerId), true), note: adj.get(s.customerId)?.note ?? null }))
      : undefined,
    highlights,
  };
}

/** Latest results, optionally for one player or tournament. */
export async function recentResults(ctx: Ctx, opts: { gameId?: string | null; customerId?: string | null; tournamentId?: string | null; limit?: number; staff?: boolean }) {
  const conds = [eq(matches.status, 'completed'), eq(matches.walkover, false)];
  if (opts.gameId) conds.push(eq(matches.gameId, opts.gameId));
  if (opts.tournamentId) conds.push(eq(matches.tournamentId, opts.tournamentId));
  if (opts.customerId) conds.push(or(eq(matches.homeId, opts.customerId), eq(matches.awayId, opts.customerId), inPlayers(opts.customerId))!);
  const rows = await ctx.db
    .select()
    .from(matches)
    .where(and(...conds))
    .orderBy(desc(matches.playedAt), desc(matches.number))
    .limit(opts.limit ?? 20);
  const { view } = await viewMatches(ctx.db, rows, !!opts.staff);
  return rows.map(view);
}

/** Field matches this player took part in. */
export const inPlayers = (customerId: string | string[]) =>
  sql`${matches.id} in (select ${matchPlayers.matchId} from ${matchPlayers} where ${Array.isArray(customerId) ? inArray(matchPlayers.customerId, customerId) : eq(matchPlayers.customerId, customerId)})`;

export function matchView(m: typeof matches.$inferSelect, players: Awaited<ReturnType<typeof loadPlayers>>, staff: boolean, field?: FieldRow[]) {
  return {
    /** Field match: players with place and score (home / away are empty). */
    field: m.field
      ? (field ?? []).map((f) => ({ customerId: f.customerId, player: ref(players.get(f.customerId), staff), place: f.place, score: f.score, slot: f.slot }))
      : null,
    id: m.id,
    number: m.number,
    gameId: m.gameId,
    tournamentId: m.tournamentId,
    stage: m.stage,
    round: m.round,
    groupName: m.groupName,
    bracketSlot: m.bracketSlot,
    status: m.status,
    home: ref(players.get(m.homeId ?? ''), staff),
    away: ref(players.get(m.awayId ?? ''), staff),
    homeScore: m.homeScore,
    awayScore: m.awayScore,
    homePens: m.homePens,
    awayPens: m.awayPens,
    winnerId: m.winnerId,
    walkover: m.walkover,
    reportedBy: m.reportedBy,
    /** Checked by staff. Unchecked results count but can still be changed by the score keeper. */
    final: m.status === 'completed' ? !!m.verifiedAt : false,
    enteredById: m.enteredBy,
    stationId: m.stationId,
    scheduledAt: m.scheduledAt?.toISOString() ?? null,
    playedAt: m.playedAt?.toISOString() ?? null,
    note: m.note,
  };
}

/** Head-to-head record between two players in one game. */
export async function headToHead(ctx: Ctx, gameId: string, a: string, b: string, staff = false) {
  const rows = await ctx.db
    .select()
    .from(matches)
    .where(
      and(
        eq(matches.gameId, gameId),
        eq(matches.status, 'completed'),
        eq(matches.walkover, false),
        or(and(eq(matches.homeId, a), eq(matches.awayId, b)), and(eq(matches.homeId, b), eq(matches.awayId, a))),
      ),
    )
    .orderBy(desc(matches.playedAt));
  const players = await loadPlayers(ctx.db, [a, b]);
  let aw = 0;
  let bw = 0;
  let d = 0;
  let ag = 0;
  let bg = 0;
  for (const m of rows) {
    const as = m.homeId === a ? m.homeScore! : m.awayScore!;
    const bs = m.homeId === a ? m.awayScore! : m.homeScore!;
    ag += as;
    bg += bs;
    if (as > bs) aw++;
    else if (bs > as) bw++;
    else d++;
  }
  return {
    a: ref(players.get(a), staff),
    b: ref(players.get(b), staff),
    played: rows.length,
    aWins: aw,
    bWins: bw,
    draws: d,
    aGoals: ag,
    bGoals: bg,
    matches: rows.slice(0, 20).map((m) => matchView(m, players, staff)),
  };
}
