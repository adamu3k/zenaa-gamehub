/**
 * Matches and tournaments: recording results, fixture generation, knockout progression, completion, prizes.
 * Every result goes through recordResult(), so friendlies, Find-match games and tournament games all feed
 * the same leaderboard.
 */
import { and, asc, desc, eq, inArray, isNotNull, isNull, ne, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Actor, Ctx } from '../context.js';
import type { DbOrTx } from '../db/index.js';
import { customers, games, matchPlayers, matches, posts, tournamentEntries, tournaments, type Prize } from '../db/schema.js';
import { normalizePhone } from '../lib/countries.js';
import { badRequest, conflict, forbidden, notFound } from '../lib/errors.js';
import { audit } from '../services/audit.js';
import { getSettings } from '../services/settings.js';
import { postWallet } from '../services/wallet.js';
import { loadPlayers, ref } from './common.js';
import { fieldPlaces, firstRound, mix, pointsTable, roundName, roundRobin, snakeGroups, splitHeats, standings, type FieldEntry } from './engine.js';
import { inPlayers, loadField, viewMatches } from './leaderboard.js';

type MatchRow = typeof matches.$inferSelect;
type TournamentRow = typeof tournaments.$inferSelect;

const KNOCKOUT_STAGES = ['knockout', 'third_place'];
const emit = (ctx: Ctx) => ctx.bus.emit({ type: 'competitions.changed' });

// ───────────────────────── Results ─────────────────────────

export const ResultSchema = z.object({
  homeScore: z.number().int().min(0).max(999).nullish(),
  awayScore: z.number().int().min(0).max(999).nullish(),
  homePens: z.number().int().min(0).max(99).nullish(),
  awayPens: z.number().int().min(0).max(99).nullish(),
  /** Forfeit: this player goes through without a score (no rating change). */
  walkoverWinnerId: z.string().uuid().nullish(),
  playedAt: z.string().datetime({ offset: true }).nullish(),
  stationId: z.string().uuid().nullish(),
  note: z.string().max(300).nullish(),
});
export type ResultInput = z.infer<typeof ResultSchema>;

function decideWinner(m: MatchRow, game: { allowDraws: boolean }, r: ResultInput) {
  if (r.walkoverWinnerId) {
    if (r.walkoverWinnerId !== m.homeId && r.walkoverWinnerId !== m.awayId) throw badRequest('The walkover winner must be one of the two players');
    return { winnerId: r.walkoverWinnerId, walkover: true };
  }
  if (r.homeScore == null || r.awayScore == null) throw badRequest('Enter both scores');
  if (r.homeScore !== r.awayScore) return { winnerId: r.homeScore > r.awayScore ? m.homeId : m.awayId, walkover: false };
  if (KNOCKOUT_STAGES.includes(m.stage)) {
    if (r.homePens == null || r.awayPens == null || r.homePens === r.awayPens) {
      throw badRequest('A knockout match needs a winner — enter the penalty shoot-out (or deciding game) score');
    }
    return { winnerId: r.homePens > r.awayPens ? m.homeId : m.awayId, walkover: false };
  }
  if (!game.allowDraws) throw badRequest('This game has no draws — enter the deciding score');
  return { winnerId: null, walkover: false };
}

/**
 * A final (checked) result may only be changed by a rankings admin, or by the staff member who entered it.
 * Score keepers can change their own entries until staff make them final.
 */
export function assertMayChange(actor: Actor, m: MatchRow, keeperId?: string | null) {
  if (!m.verifiedAt) return;
  if (keeperId || !actor.staffId) throw forbidden('This result is final — ask staff to change it');
  if (actor.permissions && !actor.permissions.includes('competitions.admin') && m.recordedBy !== actor.staffId) {
    throw forbidden('This result is final — only a rankings admin can change it');
  }
}

/**
 * Records (or corrects) a result and moves the tournament on.
 * Staff results are final at once; results from players (confirmed reports) or score keepers count straight away
 * but wait in "To check" until staff make them final.
 */
export async function recordResult(ctx: Ctx, actor: Actor, matchId: string, raw: unknown, opts: { keeperId?: string | null } = {}) {
  const [peek] = await ctx.db.select({ field: matches.field }).from(matches).where(eq(matches.id, matchId));
  if (peek?.field) {
    if (opts.keeperId) throw forbidden('Races and heats are entered by staff');
    return recordFieldResult(ctx, actor, matchId, raw);
  }
  const r = ResultSchema.parse(raw);
  const out = await ctx.db.transaction(async (tx) => {
    const [m] = await tx.select().from(matches).where(eq(matches.id, matchId)).for('update');
    if (!m) throw notFound('Match');
    if (!m.homeId || !m.awayId) throw badRequest('Both players must be known before a result can be entered');
    if (m.status === 'cancelled') throw conflict('This match was cancelled');
    if (m.status === 'completed') assertMayChange(actor, m, opts.keeperId);
    const [game] = await tx.select().from(games).where(eq(games.id, m.gameId));
    let t: TournamentRow | undefined;
    if (m.tournamentId) {
      [t] = await tx.select().from(tournaments).where(eq(tournaments.id, m.tournamentId)).for('update');
      if (t.status !== 'live') throw conflict(t.status === 'completed' ? 'This tournament is finished — its results are final' : 'Start the tournament first');
      if (m.status === 'completed') await assertEditable(tx, t, m);
    }
    const { winnerId, walkover } = decideWinner(m, game, r);
    const now = ctx.clock.now();
    const [saved] = await tx
      .update(matches)
      .set({
        homeScore: walkover ? null : r.homeScore,
        awayScore: walkover ? null : r.awayScore,
        homePens: walkover || r.homeScore !== r.awayScore ? null : (r.homePens ?? null),
        awayPens: walkover || r.homeScore !== r.awayScore ? null : (r.awayPens ?? null),
        winnerId,
        walkover,
        status: 'completed',
        reportedBy: null,
        recordedBy: actor.staffId,
        enteredBy: opts.keeperId ?? null,
        verifiedAt: actor.staffId ? now : null,
        verifiedBy: actor.staffId,
        playedAt: r.playedAt ? new Date(r.playedAt) : (m.playedAt ?? now),
        stationId: r.stationId ?? m.stationId,
        note: r.note ?? m.note,
        updatedAt: now,
      })
      .where(eq(matches.id, m.id))
      .returning();
    if (t) await progress(ctx, tx, t, saved);
    await audit(tx, actor, m.status === 'completed' ? 'match.correct' : 'match.result', { type: 'match', id: m.id }, {
      score: walkover ? 'walkover' : `${r.homeScore}-${r.awayScore}`,
      tournament: t?.name,
      ...(opts.keeperId ? { scoreKeeper: opts.keeperId } : {}),
    });
    return saved;
  });
  emit(ctx);
  return out;
}

/** A knockout result can only change while the next-round match has not been played. */
async function assertEditable(tx: DbOrTx, t: TournamentRow, m: MatchRow) {
  if (m.stage === 'heat') {
    const [later] = await tx
      .select({ id: matches.id })
      .from(matches)
      .where(and(eq(matches.tournamentId, t.id), eq(matches.stage, 'heat'), sql`${matches.round} > ${m.round}`))
      .limit(1);
    if (later) throw conflict('The next round of heats has been drawn — clear it first (Clear this + later results)');
  }
  if (m.stage === 'group') {
    const [ko] = await tx.select({ id: matches.id }).from(matches).where(and(eq(matches.tournamentId, t.id), eq(matches.stage, 'knockout'))).limit(1);
    if (ko) throw conflict('The knockout stage has already been drawn — group results can no longer change');
  }
  if (m.stage === 'knockout') {
    const ko = await tx.select().from(matches).where(and(eq(matches.tournamentId, t.id), inArray(matches.stage, KNOCKOUT_STAGES)));
    const R = maxRound(ko);
    const played = (x: MatchRow) => x.status === 'completed' && !x.walkover;
    const blocked = ko.some(
      (x) =>
        played(x) &&
        ((x.stage === 'knockout' && x.round === m.round! + 1 && x.bracketSlot === Math.floor(m.bracketSlot! / 2)) || (x.stage === 'third_place' && m.round === R - 1)),
    );
    if (blocked) throw conflict('The next match for these players has been played — clear that result first');
  }
}

const maxRound = (ms: MatchRow[]) => Math.max(0, ...ms.filter((x) => x.stage === 'knockout').map((x) => x.round ?? 0));

/**
 * Clears a result (back to "to be played"), if nothing depends on it yet.
 * cascade (rankings admin): also clears the later results that depend on it — the next knockout rounds, or the whole
 * knockout stage when a group result changes (it is drawn again once the groups are finished).
 */
export async function clearResult(ctx: Ctx, actor: Actor, matchId: string, opts: { cascade?: boolean } = {}) {
  let cleared = 0;
  await ctx.db.transaction(async (tx) => {
    const [m] = await tx.select().from(matches).where(eq(matches.id, matchId)).for('update');
    if (!m) throw notFound('Match');
    if (m.status !== 'completed' && m.status !== 'pending_confirmation') throw badRequest('This match has no result to clear');
    if (m.status === 'completed') assertMayChange(actor, m);
    let t: TournamentRow | undefined;
    if (m.tournamentId) {
      [t] = await tx.select().from(tournaments).where(eq(tournaments.id, m.tournamentId));
      if (t.status !== 'live') throw conflict('This tournament is finished — reopen it first to change results');
      if (m.walkover && m.stage === 'knockout' && m.round === 1 && (!m.homeId || !m.awayId)) throw conflict('Byes cannot be cleared');
      if (opts.cascade) cleared += await clearDependents(ctx, tx, t, m);
      else await assertEditable(tx, t, m);
    }
    await clearOne(ctx, tx, t, m);
    cleared++;
    await audit(tx, actor, 'match.clear', { type: 'match', id: m.id }, opts.cascade ? { cascade: true, cleared } : undefined);
  });
  emit(ctx);
  return { ok: true, cleared };
}

async function clearOne(ctx: Ctx, tx: DbOrTx, t: TournamentRow | undefined, m: MatchRow) {
  if (m.field) await tx.update(matchPlayers).set({ place: null, score: null }).where(eq(matchPlayers.matchId, m.id));
  if (t && m.stage === 'knockout' && m.status === 'completed') {
    // Take the winner out of the next round (and the loser out of the third-place match) again.
    const next = await nextMatch(tx, t.id, m);
    if (next) await tx.update(matches).set(m.bracketSlot! % 2 === 0 ? { homeId: null } : { awayId: null }).where(eq(matches.id, next.id));
    const R = maxRound(await tx.select().from(matches).where(and(eq(matches.tournamentId, t.id), eq(matches.stage, 'knockout'))));
    if (m.round === R - 1 && t.thirdPlaceMatch) {
      await tx
        .update(matches)
        .set(m.bracketSlot! % 2 === 0 ? { homeId: null } : { awayId: null })
        .where(and(eq(matches.tournamentId, t.id), eq(matches.stage, 'third_place')));
    }
    for (const id of [m.homeId, m.awayId]) if (id) await setEntryStatus(tx, t.id, id, 'active');
  }
  await tx
    .update(matches)
    .set({
      homeScore: null,
      awayScore: null,
      homePens: null,
      awayPens: null,
      winnerId: null,
      walkover: false,
      status: 'scheduled',
      reportedBy: null,
      enteredBy: null,
      verifiedAt: null,
      verifiedBy: null,
      updatedAt: ctx.clock.now(),
    })
    .where(eq(matches.id, m.id));
}

/** Clears every result that depends on m (or deletes a knockout stage drawn from the groups). Returns how many results went. */
async function clearDependents(ctx: Ctx, tx: DbOrTx, t: TournamentRow, m: MatchRow): Promise<number> {
  const all = await tx.select().from(matches).where(eq(matches.tournamentId, t.id));
  if (m.stage === 'group') {
    const ko = all.filter((x) => KNOCKOUT_STAGES.includes(x.stage));
    if (!ko.length) return 0;
    await tx.delete(matches).where(and(eq(matches.tournamentId, t.id), inArray(matches.stage, KNOCKOUT_STAGES)));
    await tx
      .update(tournamentEntries)
      .set({ status: 'active' })
      .where(and(eq(tournamentEntries.tournamentId, t.id), ne(tournamentEntries.status, 'withdrawn')));
    return ko.filter((x) => x.status === 'completed' && !x.walkover).length;
  }
  if (m.stage === 'heat') {
    const later = all.filter((x) => x.stage === 'heat' && (x.round ?? 0) > (m.round ?? 0));
    if (!later.length) return 0;
    await tx.delete(matches).where(inArray(matches.id, later.map((x) => x.id)));
    // Everyone who played this round is back in until it is finished again.
    const inRound = await loadField(tx, all.filter((x) => x.stage === 'heat' && x.round === m.round).map((x) => x.id));
    const ids = [...inRound.values()].flat().map((f) => f.customerId);
    if (ids.length) await tx.update(tournamentEntries).set({ status: 'active' }).where(and(eq(tournamentEntries.tournamentId, t.id), inArray(tournamentEntries.customerId, ids)));
    return later.filter((x) => x.status === 'completed' && !x.walkover).length;
  }
  if (m.stage !== 'knockout') return 0;
  const R = maxRound(all);
  const deps = all.filter(
    (x) =>
      (x.stage === 'knockout' && x.round === m.round! + 1 && x.bracketSlot === Math.floor(m.bracketSlot! / 2)) ||
      (x.stage === 'third_place' && m.round === R - 1),
  );
  let n = 0;
  for (const d of deps) {
    if (d.status !== 'completed' && d.status !== 'pending_confirmation') continue;
    n += await clearDependents(ctx, tx, t, d);
    await clearOne(ctx, tx, t, d);
    n++;
  }
  return n;
}

// ───────────────────────── Checking results, reopening ─────────────────────────

/** Results that count but have not been checked by staff (player-confirmed or entered by a score keeper). */
export async function resultsToCheck(ctx: Ctx, opts: { gameId?: string | null } = {}) {
  const conds = [eq(matches.status, 'completed'), isNull(matches.verifiedAt), eq(matches.walkover, false)];
  if (opts.gameId) conds.push(eq(matches.gameId, opts.gameId));
  const rows = await ctx.db.select().from(matches).where(and(...conds)).orderBy(desc(matches.playedAt)).limit(200);
  // Walkovers entered by a score keeper also need a look.
  const wo = await ctx.db
    .select()
    .from(matches)
    .where(and(eq(matches.status, 'completed'), isNull(matches.verifiedAt), eq(matches.walkover, true), isNotNull(matches.enteredBy), ...(opts.gameId ? [eq(matches.gameId, opts.gameId)] : [])));
  const all = [...rows, ...wo];
  const { players, view } = await viewMatches(ctx.db, all, true, all.map((m) => m.enteredBy));
  const tNames = new Map((await ctx.db.select({ id: tournaments.id, name: tournaments.name }).from(tournaments)).map((t) => [t.id, t.name]));
  return all.map((m) => ({
    ...view(m),
    tournamentName: m.tournamentId ? (tNames.get(m.tournamentId) ?? null) : null,
    enteredBy: m.enteredBy ? ref(players.get(m.enteredBy), true) : null,
  }));
}

export const HistoryQuery = z.object({
  gameId: z.string().uuid().optional(),
  /** Player name, gamertag, phone or customer code. */
  q: z.string().trim().max(60).optional(),
  /** friendly = recorded by staff/score keeper outside tournaments, findmatch = Find match, tournament, check = not final yet */
  kind: z.enum(['all', 'friendly', 'findmatch', 'tournament', 'check']).default('all'),
  /** Days back (0 = all). */
  days: z.coerce.number().int().min(0).max(3650).default(0),
  offset: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(40),
});

/** Staff: every played match (walkovers too), newest first, to find and correct old results. */
export async function matchHistory(ctx: Ctx, raw: unknown) {
  const o = HistoryQuery.parse(raw);
  const conds = [eq(matches.status, 'completed')];
  if (o.gameId) conds.push(eq(matches.gameId, o.gameId));
  if (o.kind === 'tournament') conds.push(isNotNull(matches.tournamentId));
  if (o.kind === 'findmatch') conds.push(isNotNull(matches.matchRequestId), isNull(matches.tournamentId));
  if (o.kind === 'friendly') conds.push(isNull(matches.matchRequestId), isNull(matches.tournamentId));
  if (o.kind === 'check') conds.push(isNull(matches.verifiedAt));
  if (o.days) conds.push(sql`${matches.playedAt} >= ${new Date(ctx.clock.now().getTime() - o.days * 86_400_000)}`);
  if (o.q) {
    const q = o.q.replace(/[%_\\]/g, (c) => `\\${c}`);
    const num = /^(?:[a-z]{2}-?)?0*(\d{1,9})$/i.exec(o.q)?.[1];
    const digits = o.q.replace(/\D/g, '');
    const who = await ctx.db
      .select({ id: customers.id })
      .from(customers)
      .where(
        sql`(${customers.fullName} ilike ${`%${q}%`} or ${customers.gamertag} ilike ${`%${q}%`}${digits.length >= 6 ? sql` or ${customers.phone} like ${`%${digits.slice(-9)}%`}` : sql``}${num ? sql` or ${customers.number} = ${Number(num)}` : sql``})`,
      )
      .limit(50);
    if (!who.length) return { items: [], more: false };
    const ids = who.map((w) => w.id);
    conds.push(sql`(${inArray(matches.homeId, ids)} or ${inArray(matches.awayId, ids)} or ${inPlayers(ids)})`);
  }
  const rows = await ctx.db
    .select()
    .from(matches)
    .where(and(...conds))
    .orderBy(desc(matches.playedAt), desc(matches.number))
    .limit(o.limit + 1)
    .offset(o.offset);
  const more = rows.length > o.limit;
  const page = rows.slice(0, o.limit);
  const { players, view } = await viewMatches(ctx.db, page, true, page.map((m) => m.enteredBy));
  const tIds = [...new Set(page.map((m) => m.tournamentId).filter((x): x is string => !!x))];
  const tNames = new Map(tIds.length ? (await ctx.db.select({ id: tournaments.id, name: tournaments.name }).from(tournaments).where(inArray(tournaments.id, tIds))).map((t) => [t.id, t.name]) : []);
  const gNames = new Map((await ctx.db.select({ id: games.id, name: games.name }).from(games)).map((g) => [g.id, g.name]));
  return {
    more,
    items: page.map((m) => ({
      ...view(m),
      gameName: gNames.get(m.gameId) ?? '',
      tournamentName: m.tournamentId ? (tNames.get(m.tournamentId) ?? null) : null,
      enteredBy: m.enteredBy ? ref(players.get(m.enteredBy), true) : null,
      source: m.tournamentId ? 'tournament' : m.matchRequestId ? 'findmatch' : m.enteredBy ? 'scorekeeper' : m.reportedBy ? 'players' : 'staff',
    })),
  };
}

/** Staff check results: they become final (score keepers can no longer change them). */
export async function verifyResults(ctx: Ctx, actor: Actor, ids: string[]) {
  if (!ids.length) return { ok: true, verified: 0 };
  const now = ctx.clock.now();
  const done = await ctx.db
    .update(matches)
    .set({ verifiedAt: now, verifiedBy: actor.staffId })
    .where(and(inArray(matches.id, ids), eq(matches.status, 'completed'), isNull(matches.verifiedAt)))
    .returning({ id: matches.id });
  for (const d of done) await audit(ctx.db, actor, 'match.verify', { type: 'match', id: d.id });
  emit(ctx);
  return { ok: true, verified: done.length };
}

/** Rankings admin: a finished tournament goes back to live so results can be corrected. Not once a prize was paid. */
export async function reopenTournament(ctx: Ctx, actor: Actor, id: string) {
  await ctx.db.transaction(async (tx) => {
    const [t] = await tx.select().from(tournaments).where(eq(tournaments.id, id)).for('update');
    if (!t) throw notFound('Tournament');
    if (t.status !== 'completed') throw conflict('Only a finished tournament can be reopened');
    const entries = await tx.select().from(tournamentEntries).where(eq(tournamentEntries.tournamentId, id));
    if (entries.some((e) => e.prizePaidAt)) throw conflict('A prize has already been paid — undo it (refund the wallet) before reopening');
    for (const e of entries) {
      await tx
        .update(tournamentEntries)
        .set({ finalPlace: null, prizeAmount: null, status: e.status === 'winner' ? 'active' : e.status })
        .where(eq(tournamentEntries.id, e.id));
    }
    await tx.update(tournaments).set({ status: 'live', championId: null, completedAt: null, updatedAt: ctx.clock.now() }).where(eq(tournaments.id, id));
    await audit(tx, actor, 'tournament.reopen', { type: 'tournament', id }, { name: t.name });
  });
  emit(ctx);
  return { ok: true };
}

async function nextMatch(tx: DbOrTx, tournamentId: string, m: MatchRow) {
  const [n] = await tx
    .select()
    .from(matches)
    .where(and(eq(matches.tournamentId, tournamentId), eq(matches.stage, 'knockout'), eq(matches.round, m.round! + 1), eq(matches.bracketSlot, Math.floor(m.bracketSlot! / 2))));
  return n ?? null;
}

// ───────────────────────── Progression ─────────────────────────

async function progress(ctx: Ctx, tx: DbOrTx, t: TournamentRow, m: MatchRow) {
  const all = await tx.select().from(matches).where(eq(matches.tournamentId, t.id));
  if (m.stage === 'heat') return progressHeats(ctx, tx, t, all, m.round ?? 1);
  if (m.stage === 'points') {
    if (all.every((x) => x.stage !== 'points' || x.status === 'completed')) await completeTournament(ctx, tx, t, all);
    return;
  }
  if (KNOCKOUT_STAGES.includes(m.stage)) {
    const loser = m.winnerId === m.homeId ? m.awayId : m.homeId;
    const R = maxRound(all);
    if (m.stage === 'knockout' && m.round! < R) {
      const next = await nextMatch(tx, t.id, m);
      if (next) await tx.update(matches).set(m.bracketSlot! % 2 === 0 ? { homeId: m.winnerId } : { awayId: m.winnerId }).where(eq(matches.id, next.id));
      if (m.round === R - 1 && t.thirdPlaceMatch && loser) {
        await tx
          .update(matches)
          .set(m.bracketSlot! % 2 === 0 ? { homeId: loser } : { awayId: loser })
          .where(and(eq(matches.tournamentId, t.id), eq(matches.stage, 'third_place')));
      }
    }
    if (m.winnerId) await setEntryStatus(tx, t.id, m.winnerId, 'active');
    if (loser) await setEntryStatus(tx, t.id, loser, 'eliminated');
    const fresh = await tx.select().from(matches).where(eq(matches.tournamentId, t.id));
    const final = fresh.find((x) => x.stage === 'knockout' && x.round === R);
    const third = fresh.find((x) => x.stage === 'third_place');
    if (final?.status === 'completed' && (!third || third.status === 'completed')) await completeTournament(ctx, tx, t, fresh);
    return;
  }
  if (all.some((x) => (x.stage === 'group' || x.stage === 'league') && x.status !== 'completed')) return;
  if (t.format === 'league') return completeTournament(ctx, tx, t, all);
  if (t.format === 'groups_knockout' && !all.some((x) => x.stage === 'knockout')) await drawKnockoutFromGroups(tx, t, all);
}

async function setEntryStatus(tx: DbOrTx, tournamentId: string, customerId: string, status: 'active' | 'eliminated') {
  await tx
    .update(tournamentEntries)
    .set({ status })
    .where(and(eq(tournamentEntries.tournamentId, tournamentId), eq(tournamentEntries.customerId, customerId)));
}

function groupTables(t: TournamentRow, entries: (typeof tournamentEntries.$inferSelect)[], ms: MatchRow[]) {
  const names = [...new Set(entries.map((e) => e.groupName).filter((g): g is string => !!g))].sort();
  return names.map((g) => {
    const ids = entries.filter((e) => e.groupName === g).sort((a, b) => (a.seed ?? 999) - (b.seed ?? 999)).map((e) => e.customerId);
    const played = ms.filter((m) => m.groupName === g && m.status === 'completed' && !m.walkover && m.homeScore != null) as (MatchRow & { homeId: string; awayId: string; homeScore: number; awayScore: number })[];
    return { name: g, table: standings(ids, played, { win: t.pointsWin, draw: t.pointsDraw }) };
  });
}

async function drawKnockoutFromGroups(tx: DbOrTx, t: TournamentRow, ms: MatchRow[]) {
  const entries = await tx.select().from(tournamentEntries).where(and(eq(tournamentEntries.tournamentId, t.id), ne(tournamentEntries.status, 'withdrawn')));
  const tables = groupTables(t, entries, ms);
  const qualifiers: string[] = [];
  for (let pos = 0; pos < t.advancePerGroup; pos++) for (const g of tables) if (g.table[pos]) qualifiers.push(g.table[pos].customerId);
  for (const e of entries) if (!qualifiers.includes(e.customerId)) await setEntryStatus(tx, t.id, e.customerId, 'eliminated');
  await createBracket(tx, t, qualifiers);
}

async function createBracket(tx: DbOrTx, t: TournamentRow, seeded: string[]) {
  const pairs = firstRound(seeded);
  const size = pairs.length * 2;
  const R = Math.log2(size);
  const rows: (typeof matches.$inferInsert)[] = [];
  for (let r = 1; r <= R; r++) {
    for (let slot = 0; slot < size / 2 ** r; slot++) {
      rows.push({
        gameId: t.gameId,
        tournamentId: t.id,
        stage: 'knockout',
        round: r,
        bracketSlot: slot,
        homeId: r === 1 ? pairs[slot][0] : null,
        awayId: r === 1 ? pairs[slot][1] : null,
      });
    }
  }
  if (t.thirdPlaceMatch && R >= 2) rows.push({ gameId: t.gameId, tournamentId: t.id, stage: 'third_place', round: R, bracketSlot: 0 });
  const created = await tx.insert(matches).values(rows).returning();
  // Byes: a lone player goes straight through.
  for (const m of created.filter((x) => x.round === 1 && (!x.homeId || !x.awayId))) {
    const winner = m.homeId ?? m.awayId;
    if (!winner) continue;
    await tx.update(matches).set({ status: 'completed', walkover: true, winnerId: winner, note: 'Bye' }).where(eq(matches.id, m.id));
    if (R > 1) {
      const next = created.find((x) => x.stage === 'knockout' && x.round === 2 && x.bracketSlot === Math.floor(m.bracketSlot! / 2))!;
      await tx.update(matches).set(m.bracketSlot! % 2 === 0 ? { homeId: winner } : { awayId: winner }).where(eq(matches.id, next.id));
    }
  }
}

async function completeTournament(ctx: Ctx, tx: DbOrTx, t: TournamentRow, ms: MatchRow[]) {
  const places = new Map<string, number>();
  if (t.format === 'heats' || t.format === 'points') {
    for (const [id, place] of await fieldFinalPlaces(tx, t, ms)) places.set(id, place);
  } else if (t.format === 'league') {
    const entries = await tx.select().from(tournamentEntries).where(and(eq(tournamentEntries.tournamentId, t.id), ne(tournamentEntries.status, 'withdrawn')));
    const [table] = groupTables(t, entries.map((e) => ({ ...e, groupName: e.groupName ?? 'A' })), ms.map((m) => ({ ...m, groupName: m.groupName ?? 'A' })));
    table.table.forEach((row, i) => places.set(row.customerId, i + 1));
  } else {
    const R = maxRound(ms);
    const final = ms.find((x) => x.stage === 'knockout' && x.round === R)!;
    const loserOf = (m: MatchRow) => (m.winnerId === m.homeId ? m.awayId : m.homeId);
    if (final.winnerId) places.set(final.winnerId, 1);
    const ru = loserOf(final);
    if (ru) places.set(ru, 2);
    const third = ms.find((x) => x.stage === 'third_place');
    if (third?.winnerId) {
      places.set(third.winnerId, 3);
      const fourth = loserOf(third);
      if (fourth) places.set(fourth, 4);
    } else {
      for (const semi of ms.filter((x) => x.stage === 'knockout' && x.round === R - 1)) {
        const l = loserOf(semi);
        if (l && !places.has(l)) places.set(l, 3);
      }
    }
  }
  const prizeFor = (place: number) => t.prizes.find((p) => p.place === place)?.amount ?? null;
  const entries = await tx.select().from(tournamentEntries).where(eq(tournamentEntries.tournamentId, t.id));
  for (const e of entries) {
    const place = places.get(e.customerId) ?? null;
    await tx
      .update(tournamentEntries)
      .set({ finalPlace: place, prizeAmount: place ? prizeFor(place) : null, status: e.status === 'withdrawn' ? 'withdrawn' : place === 1 ? 'winner' : 'eliminated' })
      .where(eq(tournamentEntries.id, e.id));
  }
  const championId = [...places.entries()].find(([, p]) => p === 1)?.[0] ?? null;
  await tx.update(tournaments).set({ status: 'completed', championId, completedAt: ctx.clock.now(), updatedAt: ctx.clock.now() }).where(eq(tournaments.id, t.id));
  if (championId) {
    const players = await loadPlayers(tx, [championId]);
    ctx.bus.emit({ type: 'alert', level: 'info', message: `🏆 ${players.get(championId)?.name} won ${t.name}!` });
  }
}

// ───────────────────────── Tournament setup ─────────────────────────

const PrizeSchema = z.object({ place: z.number().int().min(1).max(64), amount: z.number().int().min(0), label: z.string().max(60).nullish().transform((v) => v ?? undefined) });

export const TournamentSchema = z.object({
  name: z.string().trim().min(2).max(80),
  gameId: z.string().uuid(),
  format: z.enum(['knockout', 'league', 'groups_knockout', 'heats', 'points']),
  maxPlayers: z.number().int().min(2).max(256).default(16),
  groupCount: z.number().int().min(1).max(16).default(1),
  advancePerGroup: z.number().int().min(1).max(8).default(2),
  doubleRoundRobin: z.boolean().default(false),
  thirdPlaceMatch: z.boolean().default(false),
  pointsWin: z.number().int().min(0).max(10).default(3),
  pointsDraw: z.number().int().min(0).max(10).default(1),
  /** Heats / points: players in one heat (1 = everyone alone, best score). */
  playersPerMatch: z.number().int().min(1).max(8).default(4),
  advancePerMatch: z.number().int().min(1).max(7).default(2),
  pointRounds: z.number().int().min(1).max(30).default(3),
  placePoints: z.array(z.number().int().min(0).max(1000)).max(8).default([]),
  bannerUrl: z
    .string()
    .trim()
    .max(500)
    .refine((v) => !v || /^https:\/\//i.test(v) || /^\/api\/public\/media\/[0-9a-f-]{36}$/.test(v), 'The banner must be an uploaded picture or an https:// link')
    .nullish(),
  entryFee: z.number().int().min(0).default(0),
  prizes: z.array(PrizeSchema).max(32).default([]),
  publicRegistration: z.boolean().default(true),
  startsAt: z.string().datetime({ offset: true }).nullish(),
  description: z.string().max(2000).nullish(),
  rules: z.string().max(4000).nullish(),
});

function checkShape(b: { format: string; groupCount: number; advancePerGroup: number; maxPlayers: number; playersPerMatch: number; advancePerMatch: number }) {
  if (b.format === 'heats') {
    if (b.playersPerMatch < 2) throw badRequest('Heats need at least 2 players each (use the Points format for one player at a time)');
    if (b.advancePerMatch >= b.playersPerMatch) throw badRequest('Fewer players must go through than play in each heat');
  }
  if (b.format === 'groups_knockout') {
    if (b.groupCount < 2) throw badRequest('Use at least 2 groups (or choose the League format for one group)');
    if (b.groupCount * b.advancePerGroup < 2) throw badRequest('At least 2 players must go through to the knockout stage');
    if (b.maxPlayers < b.groupCount * 2) throw badRequest('Each group needs at least 2 players — raise the player limit');
  }
}

export async function createTournament(ctx: Ctx, actor: Actor, raw: unknown) {
  const b = TournamentSchema.parse(raw);
  checkShape(b);
  const [t] = await ctx.db
    .insert(tournaments)
    .values({ ...b, prizes: b.prizes as Prize[], startsAt: b.startsAt ? new Date(b.startsAt) : null, createdBy: actor.staffId, status: 'draft' })
    .returning();
  await audit(ctx.db, actor, 'tournament.create', { type: 'tournament', id: t.id }, { name: t.name, format: t.format });
  emit(ctx);
  return t;
}

export async function updateTournament(ctx: Ctx, actor: Actor, id: string, raw: unknown) {
  const b = TournamentSchema.partial().parse(raw);
  const [cur] = await ctx.db.select().from(tournaments).where(eq(tournaments.id, id));
  if (!cur) throw notFound('Tournament');
  const structural = ['format', 'groupCount', 'advancePerGroup', 'doubleRoundRobin', 'thirdPlaceMatch', 'gameId', 'pointsWin', 'pointsDraw', 'playersPerMatch', 'advancePerMatch', 'pointRounds'] as const;
  if (!['draft', 'registration'].includes(cur.status) && structural.some((k) => b[k] !== undefined && b[k] !== cur[k])) {
    throw conflict('The format, groups and game cannot change after the tournament has started');
  }
  checkShape({ ...cur, ...b });
  const [t] = await ctx.db
    .update(tournaments)
    .set({ ...b, prizes: b.prizes as Prize[] | undefined, startsAt: b.startsAt === undefined ? undefined : b.startsAt ? new Date(b.startsAt) : null, updatedAt: ctx.clock.now() })
    .where(eq(tournaments.id, id))
    .returning();
  // Prizes changed after the finish: refresh what each place has won (unpaid ones only).
  if (t.status === 'completed' && b.prizes) {
    const entries = await ctx.db.select().from(tournamentEntries).where(eq(tournamentEntries.tournamentId, id));
    for (const e of entries) {
      if (e.finalPlace && !e.prizePaidAt) {
        await ctx.db
          .update(tournamentEntries)
          .set({ prizeAmount: t.prizes.find((p) => p.place === e.finalPlace)?.amount ?? null })
          .where(eq(tournamentEntries.id, e.id));
      }
    }
  }
  await audit(ctx.db, actor, 'tournament.update', { type: 'tournament', id }, b);
  emit(ctx);
  return t;
}

export async function setTournamentStatus(ctx: Ctx, actor: Actor, id: string, status: 'draft' | 'registration' | 'cancelled') {
  const [cur] = await ctx.db.select().from(tournaments).where(eq(tournaments.id, id));
  if (!cur) throw notFound('Tournament');
  if (cur.status === 'completed') throw conflict('This tournament is finished');
  if (cur.status === 'live' && status !== 'cancelled') throw conflict('A running tournament can only be cancelled');
  await ctx.db.update(tournaments).set({ status, updatedAt: ctx.clock.now() }).where(eq(tournaments.id, id));
  await audit(ctx.db, actor, `tournament.${status}`, { type: 'tournament', id });
  if (status === 'registration') await announceTournament(ctx, cur, actor).catch(() => {});
  emit(ctx);
  return { ok: true };
}

export async function deleteTournament(ctx: Ctx, actor: Actor, id: string) {
  const [cur] = await ctx.db.select().from(tournaments).where(eq(tournaments.id, id));
  if (!cur) throw notFound('Tournament');
  if (cur.status === 'live' || cur.status === 'completed') {
    const [played] = await ctx.db
      .select({ id: matches.id })
      .from(matches)
      .where(and(eq(matches.tournamentId, id), eq(matches.status, 'completed'), eq(matches.walkover, false)))
      .limit(1);
    if (played) throw conflict('Results have been recorded in this tournament — cancel it instead of deleting it');
  }
  await ctx.db.delete(tournaments).where(eq(tournaments.id, id));
  await audit(ctx.db, actor, 'tournament.delete', { type: 'tournament', id }, { name: cur.name });
  emit(ctx);
  return { ok: true };
}

export const EntrySchema = z.union([
  z.object({ customerId: z.string().uuid(), seed: z.number().int().min(1).max(256).nullish() }),
  z.object({
    newPlayer: z.object({
      fullName: z.string().trim().min(2).max(80),
      phone: z.string().trim().max(24).nullish(),
      gamertag: z.string().trim().min(2).max(24).nullish(),
    }),
    seed: z.number().int().min(1).max(256).nullish(),
  }),
]);

/** Adds a player (existing customer, or a new one created on the spot) before the tournament starts. */
export async function addEntry(ctx: Ctx, actor: Actor, tournamentId: string, raw: unknown, opts: { self?: boolean } = {}) {
  const b = EntrySchema.parse(raw);
  const out = await ctx.db.transaction(async (tx) => {
    const [t] = await tx.select().from(tournaments).where(eq(tournaments.id, tournamentId)).for('update');
    if (!t) throw notFound('Tournament');
    if (opts.self) {
      if (t.status !== 'registration' || !t.publicRegistration) throw conflict('Registration for this tournament is closed');
    } else if (!['draft', 'registration'].includes(t.status)) {
      throw conflict('Players can only be added before the tournament starts');
    }
    const [{ n }] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(tournamentEntries)
      .where(and(eq(tournamentEntries.tournamentId, t.id), ne(tournamentEntries.status, 'withdrawn')));
    if (n >= t.maxPlayers) throw conflict(`The tournament is full (${t.maxPlayers} players)`);
    let customerId: string;
    if ('customerId' in b) {
      customerId = b.customerId;
      const [c] = await tx.select({ id: customers.id, status: customers.status }).from(customers).where(eq(customers.id, customerId));
      if (!c) throw notFound('Customer');
      if (c.status !== 'active') throw conflict('This customer account is suspended');
    } else {
      const s = await getSettings(tx);
      const phone = b.newPlayer.phone ? normalizePhone(b.newPlayer.phone.replace(/[^0-9+]/g, ''), s.phonePrefix) : null;
      if (phone) {
        const [exists] = await tx.select({ id: customers.id }).from(customers).where(eq(customers.phone, phone));
        if (exists) throw conflict('A customer with this phone number already exists — search for them instead');
      }
      const [c] = await tx
        .insert(customers)
        .values({ fullName: b.newPlayer.fullName, phone, gamertag: b.newPlayer.gamertag || null })
        .returning();
      customerId = c.id;
    }
    const [existing] = await tx
      .select()
      .from(tournamentEntries)
      .where(and(eq(tournamentEntries.tournamentId, t.id), eq(tournamentEntries.customerId, customerId)));
    if (existing && existing.status !== 'withdrawn') throw conflict('This player is already in the tournament');
    // Players signing up themselves pay the entry fee from their wallet (top up with mobile money first).
    const pay = opts.self && t.entryFee > 0;
    if (pay) {
      const [c] = await tx.select({ balance: customers.balance }).from(customers).where(eq(customers.id, customerId));
      if ((c?.balance ?? 0) < t.entryFee) throw conflict('Not enough money in your wallet for the entry fee — top up first (Wallet → Top up)');
      await postWallet(tx, { customerId, type: 'charge', amount: -t.entryFee, actor, note: `Entry fee: ${t.name}`, at: ctx.clock.now() });
    }
    const paid = pay ? { paid: true, paidNote: 'Wallet' } : {};
    const [e] = existing
      ? await tx.update(tournamentEntries).set({ status: 'registered', seed: b.seed ?? null, ...paid }).where(eq(tournamentEntries.id, existing.id)).returning()
      : await tx.insert(tournamentEntries).values({ tournamentId: t.id, customerId, seed: b.seed ?? null, ...paid }).returning();
    await audit(tx, actor, 'tournament.entry_add', { type: 'tournament', id: t.id }, { customerId, self: !!opts.self, ...(pay ? { paid: t.entryFee } : {}) });
    return e;
  });
  emit(ctx);
  return out;
}

export async function removeEntry(ctx: Ctx, actor: Actor, tournamentId: string, entryId: string, opts: { customerId?: string } = {}) {
  const [t] = await ctx.db.select().from(tournaments).where(eq(tournaments.id, tournamentId));
  if (!t) throw notFound('Tournament');
  const [e] = await ctx.db.select().from(tournamentEntries).where(and(eq(tournamentEntries.id, entryId), eq(tournamentEntries.tournamentId, tournamentId)));
  if (!e || (opts.customerId && e.customerId !== opts.customerId)) throw notFound('Entry');
  if (!['draft', 'registration'].includes(t.status)) throw conflict('Players cannot leave after the tournament has started — record a walkover instead');
  const refund = e.paid && e.paidNote === 'Wallet' && t.entryFee > 0;
  await ctx.db.transaction(async (tx) => {
    if (refund) await postWallet(tx, { customerId: e.customerId, type: 'refund', amount: t.entryFee, actor, note: `Entry fee back: ${t.name}`, at: ctx.clock.now() });
    await tx.delete(tournamentEntries).where(eq(tournamentEntries.id, e.id));
  });
  await audit(ctx.db, actor, 'tournament.entry_remove', { type: 'tournament', id: t.id }, { customerId: e.customerId, ...(refund ? { refunded: t.entryFee } : {}) });
  emit(ctx);
  return { ok: true };
}

export const EntryPatchSchema = z.object({
  seed: z.number().int().min(1).max(256).nullish(),
  paid: z.boolean().optional(),
  paidNote: z.string().max(120).nullish(),
  /** Take the entry fee from the customer's wallet. */
  chargeWallet: z.boolean().optional(),
});

export async function patchEntry(ctx: Ctx, actor: Actor, tournamentId: string, entryId: string, raw: unknown) {
  const b = EntryPatchSchema.parse(raw);
  const out = await ctx.db.transaction(async (tx) => {
    const [t] = await tx.select().from(tournaments).where(eq(tournaments.id, tournamentId));
    const [e] = await tx.select().from(tournamentEntries).where(and(eq(tournamentEntries.id, entryId), eq(tournamentEntries.tournamentId, tournamentId)));
    if (!t || !e) throw notFound('Entry');
    if (b.seed !== undefined && !['draft', 'registration'].includes(t.status)) throw conflict('Seeds are fixed once the tournament starts');
    let paidNote = b.paidNote;
    if (b.chargeWallet) {
      if (e.paid) throw conflict('The entry fee is already paid');
      if (t.entryFee <= 0) throw badRequest('This tournament has no entry fee');
      await postWallet(tx, { customerId: e.customerId, type: 'charge', amount: -t.entryFee, actor, note: `Entry fee: ${t.name}`, at: ctx.clock.now() });
      paidNote = 'Wallet';
    }
    const [row] = await tx
      .update(tournamentEntries)
      .set({ seed: b.seed, paid: b.chargeWallet ? true : b.paid, paidNote })
      .where(eq(tournamentEntries.id, e.id))
      .returning();
    await audit(tx, actor, 'tournament.entry_update', { type: 'tournament', id: t.id }, { entryId, ...b });
    return row;
  });
  emit(ctx);
  return out;
}

/** Locks the player list, draws groups / bracket and creates every fixture. */
export async function startTournament(ctx: Ctx, actor: Actor, id: string, opts: { shuffle?: boolean } = {}) {
  await ctx.db.transaction(async (tx) => {
    const [t] = await tx.select().from(tournaments).where(eq(tournaments.id, id)).for('update');
    if (!t) throw notFound('Tournament');
    if (!['draft', 'registration'].includes(t.status)) throw conflict('This tournament has already started');
    const entries = (await tx.select().from(tournamentEntries).where(and(eq(tournamentEntries.tournamentId, id), ne(tournamentEntries.status, 'withdrawn')))).sort(
      (a, b) => (a.seed ?? 9999) - (b.seed ?? 9999) || a.createdAt.getTime() - b.createdAt.getTime(),
    );
    const n = entries.length;
    if (n < 2) throw badRequest('Add at least 2 players first');
    if (t.format === 'groups_knockout') {
      if (n < t.groupCount * 2) throw badRequest(`${t.groupCount} groups need at least ${t.groupCount * 2} players (you have ${n})`);
      if (Math.floor(n / t.groupCount) < t.advancePerGroup) throw badRequest(`Each group must have more than ${t.advancePerGroup} players — use fewer groups or fewer going through`);
    }
    let seeded = entries.map((e) => e.customerId);
    if (opts.shuffle) {
      for (let i = seeded.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [seeded[i], seeded[j]] = [seeded[j], seeded[i]];
      }
    }
    for (const [i, cid] of seeded.entries()) {
      await tx
        .update(tournamentEntries)
        .set({ seed: i + 1, status: 'active' })
        .where(and(eq(tournamentEntries.tournamentId, id), eq(tournamentEntries.customerId, cid)));
    }
    if (t.format === 'knockout') {
      await createBracket(tx, t, seeded);
    } else if (t.format === 'heats') {
      await createHeats(tx, t, 1, seeded);
    } else if (t.format === 'points') {
      for (let r = 1; r <= t.pointRounds; r++) {
        // Round 1 by seed, later rounds mixed so players meet different opponents.
        await createFieldMatches(tx, t, 'points', r, splitHeats(r === 1 ? seeded : mix(seeded, t.number * 97 + r), t.playersPerMatch));
      }
    } else {
      const groups = t.format === 'league' ? new Map([['A', seeded]]) : snakeGroups(seeded, t.groupCount);
      const rows: (typeof matches.$inferInsert)[] = [];
      for (const [g, ids] of groups) {
        if (t.format === 'groups_knockout') {
          await tx.update(tournamentEntries).set({ groupName: g }).where(and(eq(tournamentEntries.tournamentId, id), inArray(tournamentEntries.customerId, ids)));
        }
        for (const f of roundRobin(ids, t.doubleRoundRobin)) {
          rows.push({ gameId: t.gameId, tournamentId: id, stage: t.format === 'league' ? 'league' : 'group', groupName: t.format === 'league' ? null : g, round: f.round, homeId: f.homeId, awayId: f.awayId });
        }
      }
      if (rows.length) await tx.insert(matches).values(rows);
    }
    await tx.update(tournaments).set({ status: 'live', startedAt: ctx.clock.now(), updatedAt: ctx.clock.now() }).where(eq(tournaments.id, id));
    await audit(tx, actor, 'tournament.start', { type: 'tournament', id }, { players: n, shuffle: !!opts.shuffle });
    // A 2-player knockout with a bye cannot happen, but a bracket of byes could already finish a round.
  });
  emit(ctx);
  return tournamentDetail(ctx, id, { staff: true });
}

export const PrizePayoutSchema = z.object({
  method: z.enum(['wallet', 'cash', 'mobile_money', 'bank_transfer', 'other']),
  note: z.string().max(120).nullish(),
});

/** Marks a prize as paid; "wallet" credits the winner's wallet straight away. */
export async function payPrize(ctx: Ctx, actor: Actor, tournamentId: string, entryId: string, raw: unknown) {
  const b = PrizePayoutSchema.parse(raw);
  const out = await ctx.db.transaction(async (tx) => {
    const [t] = await tx.select().from(tournaments).where(eq(tournaments.id, tournamentId));
    const [e] = await tx.select().from(tournamentEntries).where(and(eq(tournamentEntries.id, entryId), eq(tournamentEntries.tournamentId, tournamentId))).for('update');
    if (!t || !e) throw notFound('Entry');
    if (t.status !== 'completed') throw conflict('Prizes are paid after the tournament has finished');
    if (!e.prizeAmount) throw badRequest('This player has no prize');
    if (e.prizePaidAt) throw conflict('This prize has already been paid');
    if (b.method === 'wallet') {
      if (!actor.permissions?.includes('wallet.adjust')) throw badRequest('Paying a prize into a wallet needs the "wallet adjustments" permission');
      await postWallet(tx, { customerId: e.customerId, type: 'bonus', amount: e.prizeAmount, actor, note: `Prize: ${t.name} (place ${e.finalPlace})`, at: ctx.clock.now() });
    }
    const label = { wallet: 'Wallet', cash: 'Cash', mobile_money: 'Mobile money', bank_transfer: 'Bank transfer', other: 'Other' }[b.method];
    const [row] = await tx
      .update(tournamentEntries)
      .set({ prizePaidAt: ctx.clock.now(), prizePaidNote: [label, b.note].filter(Boolean).join(' · ') })
      .where(eq(tournamentEntries.id, e.id))
      .returning();
    await audit(tx, actor, 'tournament.prize_paid', { type: 'tournament', id: t.id }, { customerId: e.customerId, amount: e.prizeAmount, method: b.method });
    return row;
  });
  emit(ctx);
  return out;
}

// ───────────────────────── Views ─────────────────────────

export async function listTournaments(ctx: Ctx, opts: { publicOnly?: boolean; viewerId?: string | null } = {}) {
  const rows = await ctx.db
    .select({ t: tournaments, gameName: games.name })
    .from(tournaments)
    .innerJoin(games, eq(games.id, tournaments.gameId))
    .orderBy(desc(tournaments.createdAt));
  const visible = rows.filter((r) => !opts.publicOnly || r.t.status !== 'draft');
  const ids = visible.map((r) => r.t.id);
  const entries = ids.length ? await ctx.db.select().from(tournamentEntries).where(and(inArray(tournamentEntries.tournamentId, ids), ne(tournamentEntries.status, 'withdrawn'))) : [];
  const champs = await loadPlayers(ctx.db, visible.map((r) => r.t.championId));
  const order = { live: 0, registration: 1, draft: 2, completed: 3, cancelled: 4 } as const;
  return visible
    .map(({ t, gameName }) => ({
      id: t.id,
      number: t.number,
      name: t.name,
      gameId: t.gameId,
      gameName,
      format: t.format,
      status: t.status,
      maxPlayers: t.maxPlayers,
      players: entries.filter((e) => e.tournamentId === t.id).length,
      entryFee: t.entryFee,
      prizePool: t.prizes.reduce((s, p) => s + p.amount, 0),
      startsAt: t.startsAt?.toISOString() ?? null,
      publicRegistration: t.publicRegistration,
      bannerUrl: t.bannerUrl,
      playersPerMatch: t.playersPerMatch,
      description: t.description,
      prizes: t.prizes,
      champion: ref(champs.get(t.championId ?? ''), !opts.publicOnly),
      registered: opts.viewerId ? entries.some((e) => e.tournamentId === t.id && e.customerId === opts.viewerId) : undefined,
    }))
    .sort((a, b) => order[a.status] - order[b.status] || (b.startsAt ?? '').localeCompare(a.startsAt ?? ''));
}

export async function tournamentDetail(ctx: Ctx, id: string, opts: { staff?: boolean; viewerId?: string | null } = {}) {
  const staff = !!opts.staff;
  const [row] = await ctx.db.select({ t: tournaments, game: games }).from(tournaments).innerJoin(games, eq(games.id, tournaments.gameId)).where(eq(tournaments.id, id));
  if (!row || (!staff && row.t.status === 'draft')) throw notFound('Tournament');
  const { t, game } = row;
  const entries = (await ctx.db.select().from(tournamentEntries).where(eq(tournamentEntries.tournamentId, id)).orderBy(asc(tournamentEntries.seed), asc(tournamentEntries.createdAt))).filter(
    (e) => e.status !== 'withdrawn',
  );
  const ms = await ctx.db.select().from(matches).where(eq(matches.tournamentId, id)).orderBy(asc(matches.round), asc(matches.bracketSlot), asc(matches.number));
  const { players, field, view } = await viewMatches(ctx.db, ms, staff, entries.map((e) => e.customerId));

  const groups =
    t.format === 'knockout' || t.format === 'heats' || t.format === 'points'
      ? []
      : groupTables(
          t,
          entries.map((e) => ({ ...e, groupName: e.groupName ?? (t.format === 'league' ? 'A' : null) })),
          ms.filter((m) => m.stage === 'league' || m.stage === 'group').map((m) => ({ ...m, groupName: m.groupName ?? 'A' })),
        ).map((g) => ({
          name: t.format === 'league' ? 'League' : `Group ${g.name}`,
          key: g.name,
          table: g.table.map((r, i) => ({ ...r, position: i + 1, player: ref(players.get(r.customerId), staff), qualifies: t.format === 'groups_knockout' && i < t.advancePerGroup })),
        }));

  const ko = ms.filter((m) => m.stage === 'knockout');
  const R = Math.max(0, ...ko.map((m) => m.round ?? 0));
  const bracket = {
    rounds: Array.from({ length: R }, (_, i) => ({ round: i + 1, name: roundName(i + 1, R), matches: ko.filter((m) => m.round === i + 1).map(view) })),
    thirdPlace: ms.find((m) => m.stage === 'third_place') ? view(ms.find((m) => m.stage === 'third_place')!) : null,
  };
  const rr = ms.filter((m) => m.stage === 'league' || m.stage === 'group');
  const rounds = [...new Set(rr.map((m) => m.round ?? 0))].sort((a, b) => a - b).map((r) => ({ round: r, matches: rr.filter((m) => m.round === r).map(view) }));

  const goals = new Map<string, { goals: number; played: number; conceded: number }>();
  for (const m of ms) {
    if (m.status !== 'completed' || m.walkover || m.homeScore == null) continue;
    for (const [pid, gf, ga] of [
      [m.homeId!, m.homeScore, m.awayScore!],
      [m.awayId!, m.awayScore!, m.homeScore],
    ] as const) {
      const g = goals.get(pid) ?? { goals: 0, played: 0, conceded: 0 };
      g.goals += gf;
      g.conceded += ga;
      g.played++;
      goals.set(pid, g);
    }
  }
  for (const m of ms) {
    if (!m.field || m.status !== 'completed' || m.walkover) continue;
    for (const f of field.get(m.id) ?? []) {
      if (f.score == null) continue;
      const g = goals.get(f.customerId) ?? { goals: 0, played: 0, conceded: 0 };
      g.goals += f.score;
      g.played++;
      goals.set(f.customerId, g);
    }
  }
  const topScorers = [...goals.entries()]
    .map(([pid, g]) => ({ player: ref(players.get(pid), staff), ...g }))
    .sort((a, b) => b.goals - a.goals || a.played - b.played)
    .slice(0, 10);

  const real = ms.filter((m) => !(m.walkover && m.note === 'Bye'));
  // Heats (field knockout) and points rounds.
  const fieldStage = ms.filter((m) => m.stage === 'heat' || m.stage === 'points');
  const fieldRounds = [...new Set(fieldStage.map((m) => m.round ?? 1))].sort((a, b) => a - b);
  const seededIds = entries.map((e) => e.customerId);
  const plan = t.format === 'heats' ? heatPlan(seededIds.length, t.playersPerMatch, t.advancePerMatch) : [];
  const heats = fieldRounds.map((r) => {
    const list = fieldStage.filter((m) => m.round === r);
    return {
      round: r,
      name: t.format === 'points' ? `Round ${r}` : heatRoundName(r, plan.length || r),
      matches: list.map(view),
    };
  });
  const pointsRows =
    t.format === 'points'
      ? pointsTable(
          seededIds,
          fieldStage.filter((m) => m.status === 'completed').map((m) => fieldEntries(field.get(m.id) ?? [])),
          t.placePoints.length ? t.placePoints : game.placePoints,
        ).map((r, i) => ({ ...r, position: i + 1, player: ref(players.get(r.customerId), staff) }))
      : [];
  return {
    heats,
    pointsTable: pointsRows,
    tournament: { ...t, gameName: game.name, scoring: game.scoring, allowDraws: game.allowDraws, gameMode: game.mode },
    entries: entries.map((e) => ({
      id: e.id,
      player: ref(players.get(e.customerId), staff),
      seed: e.seed,
      groupName: e.groupName,
      status: e.status,
      finalPlace: e.finalPlace,
      prizeAmount: e.prizeAmount,
      prizePaid: !!e.prizePaidAt,
      ...(staff ? { paid: e.paid, paidNote: e.paidNote, prizePaidNote: e.prizePaidNote, customerId: e.customerId } : {}),
    })),
    groups,
    rounds,
    bracket,
    topScorers,
    progress: { played: real.filter((m) => m.status === 'completed').length, total: real.length },
    prizePool: t.prizes.reduce((s, p) => s + p.amount, 0),
    entryFeesCollected: staff ? entries.filter((e) => e.paid).length * t.entryFee : undefined,
    champion: ref(players.get(t.championId ?? ''), staff),
    myEntry: opts.viewerId ? (entries.find((e) => e.customerId === opts.viewerId)?.id ?? null) : undefined,
    /** The viewer's entry fee is paid (in the app from the wallet, or at the counter). */
    myPaid: opts.viewerId ? !!entries.find((e) => e.customerId === opts.viewerId)?.paid : undefined,
    upcoming: ms.filter((m) => m.status === 'scheduled' && (m.field || (m.homeId && m.awayId))).slice(0, 12).map(view),
  };
}

/** Opening registration posts the tournament on the portal News page (once). */
async function announceTournament(ctx: Ctx, t: typeof tournaments.$inferSelect, actor: Actor) {
  const [exists] = await ctx.db.select({ id: posts.id }).from(posts).where(eq(posts.tournamentId, t.id)).limit(1);
  if (exists) return;
  const settings = await getSettings(ctx.db);
  const money = (v: number) => `${settings.currencyCode} ${(v / 10 ** settings.currencyMinorUnits).toFixed(settings.currencyMinorUnits)}`;
  const prizes = (t.prizes ?? []).filter((p) => p.amount > 0);
  const lines = [
    t.description ?? '',
    t.startsAt ? `Starts: ${t.startsAt.toLocaleString('en-GB', { timeZone: settings.timezone, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : '',
    `Players: up to ${t.maxPlayers}`,
    t.entryFee > 0 ? `Entry: ${money(t.entryFee)}` : 'Entry: free',
    prizes.length ? `Prizes: ${prizes.map((p) => `#${p.place} ${money(p.amount)}`).join(' · ')}` : '',
    t.publicRegistration ? 'Register in the app (Cups tab) or at the counter.' : 'Register at the counter.',
  ].filter(Boolean);
  const now = ctx.clock.now();
  await ctx.db.insert(posts).values({
    kind: 'tournament',
    title: `🏆 ${t.name} — registration open`,
    body: lines.join(String.fromCharCode(10)),
    linkUrl: '/portal/cups',
    linkLabel: 'Register',
    eventAt: t.startsAt,
    tournamentId: t.id,
    createdBy: actor.staffId,
    createdAt: now,
    updatedAt: now,
  });
  ctx.bus.emit({ type: 'posts.changed' });
}

// ───────────────────────── Field matches: races, heats, battle royale, solo runs ─────────────────────────

const FieldPlayer = z.object({
  customerId: z.string().uuid(),
  place: z.number().int().min(1).max(8).nullish(),
  score: z.number().int().min(0).max(9_999_999).nullish(),
});

export const FieldResultSchema = z.object({
  field: z.array(FieldPlayer).min(1).max(8),
  playedAt: z.string().datetime({ offset: true }).nullish(),
  stationId: z.string().uuid().nullish(),
  note: z.string().max(300).nullish(),
});

const fieldEntries = (rows: { customerId: string; place: number | null; score: number | null }[]): FieldEntry[] =>
  rows.filter((r) => r.place != null).map((r) => ({ customerId: r.customerId, place: r.place!, score: r.score }));

/** Places (and scores) for a race / heat / solo run. Staff only; tournament heats move the tournament on. */
export async function recordFieldResult(ctx: Ctx, actor: Actor, matchId: string, raw: unknown) {
  const b = FieldResultSchema.parse(raw);
  const out = await ctx.db.transaction(async (tx) => {
    const [m] = await tx.select().from(matches).where(eq(matches.id, matchId)).for('update');
    if (!m) throw notFound('Match');
    if (!m.field) throw badRequest('This is a one-against-one match — enter the two scores');
    if (m.status === 'cancelled') throw conflict('This match was cancelled');
    if (m.status === 'completed') assertMayChange(actor, m);
    let t: TournamentRow | undefined;
    if (m.tournamentId) {
      [t] = await tx.select().from(tournaments).where(eq(tournaments.id, m.tournamentId)).for('update');
      if (t.status !== 'live') throw conflict(t.status === 'completed' ? 'This tournament is finished — its results are final' : 'Start the tournament first');
      if (m.status === 'completed') await assertEditable(tx, t, m);
    }
    const rows = await tx.select().from(matchPlayers).where(eq(matchPlayers.matchId, m.id));
    const want = new Set(rows.map((r) => r.customerId));
    if (b.field.length !== want.size || b.field.some((f) => !want.has(f.customerId))) throw badRequest('Enter a place for every player in this race / heat');
    let placed: FieldEntry[];
    try {
      placed = fieldPlaces(b.field);
    } catch (e) {
      throw badRequest((e as Error).message);
    }
    for (const f of placed) {
      await tx
        .update(matchPlayers)
        .set({ place: f.place, score: f.score })
        .where(and(eq(matchPlayers.matchId, m.id), eq(matchPlayers.customerId, f.customerId)));
    }
    const now = ctx.clock.now();
    const [saved] = await tx
      .update(matches)
      .set({
        winnerId: placed.find((f) => f.place === 1)?.customerId ?? null,
        walkover: false,
        status: 'completed',
        reportedBy: null,
        recordedBy: actor.staffId,
        enteredBy: null,
        verifiedAt: actor.staffId ? now : null,
        verifiedBy: actor.staffId,
        playedAt: b.playedAt ? new Date(b.playedAt) : (m.playedAt ?? now),
        stationId: b.stationId ?? m.stationId,
        note: b.note ?? m.note,
        updatedAt: now,
      })
      .where(eq(matches.id, m.id))
      .returning();
    if (t) await progress(ctx, tx, t, saved);
    await audit(tx, actor, m.status === 'completed' ? 'match.correct' : 'match.result', { type: 'match', id: m.id }, {
      places: [...placed].sort((x, y) => x.place - y.place).map((f) => `${f.place}:${f.customerId}${f.score != null ? `=${f.score}` : ''}`),
      tournament: t?.name,
    });
    return saved;
  });
  emit(ctx);
  return out;
}

export const FieldFriendlySchema = FieldResultSchema.extend({ gameId: z.string().uuid() });

/** Staff: a race / free-for-all / solo run outside tournaments, with its result. */
export async function createFieldMatch(ctx: Ctx, actor: Actor, raw: unknown) {
  const b = FieldFriendlySchema.parse(raw);
  const [game] = await ctx.db.select().from(games).where(eq(games.id, b.gameId));
  if (!game) throw notFound('Game');
  if (game.mode !== 'field') throw badRequest(`${game.name} is played one against one — record it with two scores`);
  if (new Set(b.field.map((f) => f.customerId)).size !== b.field.length) throw badRequest('A player is in the list twice');
  const [m] = await ctx.db.insert(matches).values({ gameId: game.id, stage: 'friendly', field: true, recordedBy: actor.staffId, note: b.note ?? null }).returning();
  await ctx.db.insert(matchPlayers).values(b.field.map((f, i) => ({ matchId: m.id, customerId: f.customerId, slot: i })));
  try {
    return await recordFieldResult(ctx, actor, m.id, b);
  } catch (err) {
    await ctx.db.delete(matches).where(eq(matches.id, m.id));
    throw err;
  }
}

/** Creates one field match per heat; a heat of one player in a knockout of heats is a bye (straight through). */
async function createFieldMatches(tx: DbOrTx, t: TournamentRow, stage: 'heat' | 'points', round: number, heats: string[][]) {
  for (const [i, ids] of heats.entries()) {
    if (!ids.length) continue;
    const bye = stage === 'heat' && ids.length === 1;
    const [m] = await tx
      .insert(matches)
      .values({
        gameId: t.gameId,
        tournamentId: t.id,
        stage,
        round,
        bracketSlot: i,
        field: true,
        ...(bye ? { status: 'completed' as const, walkover: true, winnerId: ids[0], note: 'Bye' } : {}),
      })
      .returning();
    await tx.insert(matchPlayers).values(ids.map((cid, j) => ({ matchId: m.id, customerId: cid, slot: j, place: bye ? 1 : null })));
  }
}

async function createHeats(tx: DbOrTx, t: TournamentRow, round: number, ids: string[]) {
  await createFieldMatches(tx, t, 'heat', round, ids.length <= t.playersPerMatch ? [ids] : splitHeats(ids, t.playersPerMatch));
}

/** How many from a heat of this size go through (a lone player always does; a heat always knocks someone out). */
const goThrough = (size: number, advance: number) => (size <= 1 ? size : Math.min(advance, size - 1));

/** Number of heats in each round, from the first round to the final (always one heat). */
export function heatPlan(players: number, size: number, advance: number): number[] {
  const out: number[] = [];
  let left = players;
  for (let guard = 0; guard < 20; guard++) {
    if (left <= size) {
      out.push(1);
      break;
    }
    const sizes = splitHeats(Array.from({ length: left }, (_, i) => String(i)), size).map((h) => h.length);
    out.push(sizes.length);
    left = sizes.reduce((s, z) => s + goThrough(z, advance), 0);
  }
  return out;
}

export function heatRoundName(round: number, total: number) {
  if (round >= total) return 'Final';
  if (round === total - 1) return 'Semi-final heats';
  return `Round ${round} heats`;
}

/** After every heat of a round is played: the best of each heat go into the next round (or the final is done). */
async function progressHeats(ctx: Ctx, tx: DbOrTx, t: TournamentRow, all: MatchRow[], round: number) {
  const inRound = all.filter((x) => x.stage === 'heat' && x.round === round).sort((a, b) => (a.bracketSlot ?? 0) - (b.bracketSlot ?? 0));
  if (inRound.some((x) => x.status !== 'completed')) return;
  if (all.some((x) => x.stage === 'heat' && (x.round ?? 0) > round)) return;
  if (inRound.length === 1) return completeTournament(ctx, tx, t, all);
  const field = await loadField(tx, inRound.map((x) => x.id));
  const byPlace: { id: string; place: number; heat: number }[] = [];
  const out: string[] = [];
  inRound.forEach((h, heat) => {
    const rows = [...(field.get(h.id) ?? [])].sort((a, b) => (a.place ?? 99) - (b.place ?? 99));
    const k = goThrough(rows.length, t.advancePerMatch);
    rows.forEach((r, i) => (i < k ? byPlace.push({ id: r.customerId, place: r.place ?? i + 1, heat }) : out.push(r.customerId)));
  });
  // Seed the next round: every heat winner first, then the second places, …
  const next = byPlace.sort((a, b) => a.place - b.place || a.heat - b.heat).map((x) => x.id);
  if (out.length) await tx.update(tournamentEntries).set({ status: 'eliminated' }).where(and(eq(tournamentEntries.tournamentId, t.id), inArray(tournamentEntries.customerId, out)));
  await createHeats(tx, t, round + 1, next);
}

/** Final places for the heats and points formats. */
async function fieldFinalPlaces(tx: DbOrTx, t: TournamentRow, ms: MatchRow[]): Promise<Map<string, number>> {
  const places = new Map<string, number>();
  const fieldMs = ms.filter((m) => m.field && (m.stage === 'heat' || m.stage === 'points'));
  const field = await loadField(tx, fieldMs.map((m) => m.id));
  if (t.format === 'points') {
    const entries = (await tx.select().from(tournamentEntries).where(and(eq(tournamentEntries.tournamentId, t.id), ne(tournamentEntries.status, 'withdrawn')))).sort(
      (a, b) => (a.seed ?? 999) - (b.seed ?? 999),
    );
    const [game] = await tx.select().from(games).where(eq(games.id, t.gameId));
    const table = pointsTable(
      entries.map((e) => e.customerId),
      fieldMs.filter((m) => m.status === 'completed').map((m) => fieldEntries(field.get(m.id) ?? [])),
      t.placePoints.length ? t.placePoints : game?.placePoints,
    );
    table.forEach((r, i) => places.set(r.customerId, i + 1));
    return places;
  }
  const R = Math.max(0, ...fieldMs.map((m) => m.round ?? 0));
  const final = fieldMs.find((m) => m.round === R);
  for (const f of final ? (field.get(final.id) ?? []) : []) places.set(f.customerId, f.place ?? 99);
  // Knocked out earlier: everyone out in the same round shares the next place.
  for (let r = R - 1; r >= 1; r--) {
    const shared = places.size + 1;
    for (const m of fieldMs.filter((x) => x.round === r)) for (const f of field.get(m.id) ?? []) if (!places.has(f.customerId)) places.set(f.customerId, shared);
  }
  return places;
}

// ───────────────────────── Sign up from the website (no account) ─────────────────────────

export const GuestSignupSchema = z.object({
  fullName: z.string().trim().min(2).max(80),
  phone: z.string().trim().min(6).max(24),
  gamertag: z.string().trim().min(2).max(24).nullish().or(z.literal('')),
});

/**
 * Free tournaments only: a visitor signs up with name + phone. An existing customer with that phone is used;
 * otherwise a customer record is made (they can activate the app later with the same phone).
 */
export async function guestSignup(ctx: Ctx, tournamentId: string, raw: unknown, ip: string) {
  const b = GuestSignupSchema.parse(raw);
  const [t] = await ctx.db.select().from(tournaments).where(eq(tournaments.id, tournamentId));
  if (!t || t.status === 'draft') throw notFound('Tournament');
  if (t.status !== 'registration' || !t.publicRegistration) throw conflict('Sign-up for this tournament is closed');
  if (t.entryFee > 0) throw conflict('This tournament has an entry fee — create an account in the app to sign up and pay from your wallet');
  const s = await getSettings(ctx.db);
  const phone = normalizePhone(b.phone.replace(/[^0-9+]/g, ''), s.phonePrefix);
  if (!phone || phone.replace(/\D/g, '').length < 8) throw badRequest('Enter a valid phone number');
  const [{ n }] = await ctx.db
    .select({ n: sql<number>`count(*)::int` })
    .from(tournamentEntries)
    .where(and(eq(tournamentEntries.tournamentId, t.id), ne(tournamentEntries.status, 'withdrawn')));
  if (n >= t.maxPlayers) throw conflict(`The tournament is full (${t.maxPlayers} players)`);
  let [c] = await ctx.db.select({ id: customers.id, status: customers.status }).from(customers).where(eq(customers.phone, phone));
  if (c && c.status !== 'active') throw conflict('Please sign up at the counter');
  if (!c) {
    const tag = b.gamertag || null;
    if (tag) {
      const [taken] = await ctx.db.select({ id: customers.id }).from(customers).where(sql`lower(${customers.gamertag}) = ${tag.toLowerCase()}`);
      if (taken) throw conflict('That gamertag is already used — choose another one');
    }
    [c] = await ctx.db.insert(customers).values({ fullName: b.fullName, phone, gamertag: tag }).returning({ id: customers.id, status: customers.status });
  } else {
    const [entered] = await ctx.db
      .select({ id: tournamentEntries.id })
      .from(tournamentEntries)
      .where(and(eq(tournamentEntries.tournamentId, t.id), eq(tournamentEntries.customerId, c.id), ne(tournamentEntries.status, 'withdrawn')));
    if (entered) return { ok: true, already: true, name: t.name };
  }
  await addEntry(ctx, { staffId: null, ip }, t.id, { customerId: c.id }, { self: true });
  return { ok: true, already: false, name: t.name };
}

/** The website's tournament cards: open for sign-up or running, newest first. */
export async function websiteTournaments(ctx: Ctx) {
  const list = await listTournaments(ctx, { publicOnly: true });
  const st = await getSettings(ctx.db);
  const items = list
    .filter((t) => t.status === 'registration' || t.status === 'live' || (t.status === 'completed' && t.champion))
    .slice(0, 8)
    .map((t) => ({
      id: t.id,
      name: t.name,
      gameName: t.gameName,
      format: t.format,
      status: t.status,
      maxPlayers: t.maxPlayers,
      players: t.players,
      entryFee: t.entryFee,
      prizePool: t.prizePool,
      prizes: t.prizes.filter((p) => p.amount > 0),
      startsAt: t.startsAt,
      bannerUrl: t.bannerUrl,
      description: t.description,
      playersPerMatch: t.playersPerMatch,
      canSignUp: t.status === 'registration' && t.publicRegistration && t.players < t.maxPlayers,
      champion: t.champion?.name ?? null,
    }));
  return { currencyCode: st.currencyCode, minorUnits: st.currencyMinorUnits, items };
}
