/**
 * v1.5 — score keepers, "To check" results, clearing later results, reopening tournaments, rankings adjustments.
 */
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { ensureAdmin } from '../src/bootstrap.js';
import { openDatabase, type DbHandle } from '../src/db/index.js';
import { ManualClock } from '../src/lib/clock.js';
import { Bus } from '../src/realtime/bus.js';

let handle: DbHandle;
let app: FastifyInstance;
const clock = new ManualClock(Date.parse('2026-12-01T12:00:00Z'));
let admin = '';
let cashier = '';
let fc = '';
const p: Record<string, string> = {};
const tokens: Record<string, string> = {};

async function call(token: string, method: string, url: string, payload?: unknown) {
  const res = await app.inject({ method: method as any, url, payload: payload as any, headers: token ? { authorization: `Bearer ${token}` } : {} });
  return { status: res.statusCode, body: res.json() as any };
}
const ok = async (token: string, method: string, url: string, payload?: unknown) => {
  const r = await call(token, method, url, payload);
  if (r.status !== 200) throw new Error(`${method} ${url} → ${r.status} ${JSON.stringify(r.body)}`);
  return r.body;
};

beforeAll(async () => {
  handle = await openDatabase({ pgliteDir: null });
  app = await buildApp({ db: handle.db, clock, bus: new Bus() }, { jwtSecret: 'test-secret-test-secret-test-secret-123' });
  await ensureAdmin(handle.db, 'admin', 'admin-pass-123');
  admin = (await ok('', 'POST', '/api/auth/login', { username: 'admin', password: 'admin-pass-123' })).token;
  await ok(admin, 'POST', '/api/staff', { username: 'cash1', fullName: 'Cash One', role: 'cashier', password: 'cashier-pass-123' });
  cashier = (await ok('', 'POST', '/api/auth/login', { username: 'cash1', password: 'cashier-pass-123' })).token;
  fc = (await ok(admin, 'GET', '/api/games')).find((g: any) => g.name === 'EA SPORTS FC').id;
  for (const [i, n] of ['Ref', 'Ama', 'Kofi', 'Yaw', 'Esi'].entries()) {
    const r = await ok('', 'POST', '/api/portal/signup', { fullName: `${n} Player`, phone: `02410000${String(i).padStart(2, '0')}`, password: 'secret-pass-1' });
    tokens[n] = r.token;
    p[n] = (await ok(r.token, 'GET', '/api/portal/me')).id;
  }
});

afterAll(async () => {
  await app?.close();
  await handle?.close();
});

describe('score keepers', () => {
  let match = '';
  it('only players chosen by a rankings admin can enter scores', async () => {
    match = (await ok(admin, 'POST', '/api/matches', { gameId: fc, homeId: p.Ama, awayId: p.Kofi, withResult: false })).id;
    expect((await call(tokens.Ref, 'GET', '/api/portal/score-keeper/matches')).status).toBe(403);
    expect((await call(cashier, 'PUT', `/api/score-keepers/${p.Ref}`, { on: true })).status).toBe(403);
    await ok(admin, 'PUT', `/api/score-keepers/${p.Ref}`, { on: true });
    expect((await ok(tokens.Ref, 'GET', '/api/portal/me')).scoreKeeper).toBe(true);
    expect((await ok(admin, 'GET', '/api/score-keepers')).map((x: any) => x.id)).toEqual([p.Ref]);
    const list = await ok(tokens.Ref, 'GET', '/api/portal/score-keeper/matches');
    expect(list.map((m: any) => m.id)).toContain(match);
  });

  it('keeper results count at once, wait in To check, and lock once final', async () => {
    await ok(tokens.Ref, 'PUT', `/api/portal/score-keeper/matches/${match}/result`, { homeScore: 2, awayScore: 1 });
    let board = await ok(admin, 'GET', `/api/leaderboard?gameId=${fc}`);
    expect(board.rows.find((r: any) => r.customerId === p.Ama).won).toBe(1);
    let check = await ok(admin, 'GET', `/api/matches/to-check?gameId=${fc}`);
    expect(check).toHaveLength(1);
    expect(check[0].enteredBy.id).toBe(p.Ref);
    expect(check[0].final).toBe(false);
    // The keeper can still fix a typo.
    await ok(tokens.Ref, 'PUT', `/api/portal/score-keeper/matches/${match}/result`, { homeScore: 3, awayScore: 1 });
    // Staff make it final.
    expect((await call(cashier, 'POST', '/api/matches/verify', { ids: [match] })).status).toBe(403);
    expect((await ok(admin, 'POST', '/api/matches/verify', { ids: [match] })).verified).toBe(1);
    check = await ok(admin, 'GET', `/api/matches/to-check?gameId=${fc}`);
    expect(check).toHaveLength(0);
    expect((await call(tokens.Ref, 'PUT', `/api/portal/score-keeper/matches/${match}/result`, { homeScore: 0, awayScore: 1 })).status).toBe(403);
    // A cashier cannot change or delete someone else's final result; the admin can.
    expect((await call(cashier, 'PUT', `/api/matches/${match}/result`, { homeScore: 0, awayScore: 0 })).status).toBe(403);
    expect((await call(cashier, 'DELETE', `/api/matches/${match}`)).status).toBe(403);
    await ok(admin, 'PUT', `/api/matches/${match}/result`, { homeScore: 1, awayScore: 0 });
    board = await ok(admin, 'GET', `/api/leaderboard?gameId=${fc}`);
    expect(board.rows.find((r: any) => r.customerId === p.Ama).gf).toBe(1);
    // A cashier can still correct a result they entered themselves.
    const own = await ok(cashier, 'POST', '/api/matches', { gameId: fc, homeId: p.Yaw, awayId: p.Esi, homeScore: 1, awayScore: 0 });
    await ok(cashier, 'PUT', `/api/matches/${own.id}/result`, { homeScore: 2, awayScore: 0 });
    // Removing a match that was never really played.
    await ok(admin, 'DELETE', `/api/matches/${own.id}`);
  });

  it('player-confirmed friendlies also go to To check', async () => {
    const m = await ok(admin, 'POST', '/api/matches', { gameId: fc, homeId: p.Yaw, awayId: p.Esi, withResult: false });
    await ok(tokens.Yaw, 'POST', `/api/portal/matches/${m.id}/report`, { myScore: 2, opponentScore: 2 });
    await ok(tokens.Esi, 'POST', `/api/portal/matches/${m.id}/confirm`);
    const check = await ok(admin, 'GET', `/api/matches/to-check?gameId=${fc}`);
    expect(check.map((x: any) => x.id)).toEqual([m.id]);
    await ok(admin, 'POST', '/api/matches/verify', { ids: [m.id] });
  });
});

describe('tournament corrections', () => {
  it('keeper runs a cup; admin clears later results, reopens and corrects the final', async () => {
    const t = await ok(admin, 'POST', '/api/tournaments', { name: 'Keeper Cup', gameId: fc, format: 'knockout', maxPlayers: 4, prizes: [{ place: 1, amount: 1000 }] });
    await ok(admin, 'POST', `/api/tournaments/${t.id}/status`, { status: 'registration' });
    for (const n of ['Ama', 'Kofi', 'Yaw', 'Esi']) await ok(tokens[n], 'POST', `/api/portal/tournaments/${t.id}/register`);
    let d = await ok(admin, 'POST', `/api/tournaments/${t.id}/start`, {});
    const keep = (id: string, body: any) => ok(tokens.Ref, 'PUT', `/api/portal/score-keeper/matches/${id}/result`, body);
    const [sf1, sf2] = d.bracket.rounds[0].matches;
    const list = (await ok(tokens.Ref, 'GET', '/api/portal/score-keeper/matches')).map((m: any) => m.id);
    expect(list).toEqual(expect.arrayContaining([sf1.id, sf2.id]));
    // Level knockout needs penalties; a walkover for a match nobody played.
    expect((await call(tokens.Ref, 'PUT', `/api/portal/score-keeper/matches/${sf1.id}/result`, { homeScore: 1, awayScore: 1 })).status).toBe(400);
    await keep(sf1.id, { homeScore: 1, awayScore: 1, homePens: 4, awayPens: 3 });
    await keep(sf2.id, { walkoverWinnerId: sf2.away.id });
    d = await ok(admin, 'GET', `/api/tournaments/${t.id}`);
    const final = d.bracket.rounds[1].matches[0];
    expect([final.home.id, final.away.id]).toEqual([sf1.home.id, sf2.away.id]);
    await keep(final.id, { homeScore: 2, awayScore: 0 });
    d = await ok(admin, 'GET', `/api/tournaments/${t.id}`);
    expect(d.tournament.status).toBe('completed');
    expect(d.champion.id).toBe(sf1.home.id);

    // Finished: nothing changes until an admin reopens it.
    expect((await call(admin, 'POST', `/api/matches/${sf1.id}/clear`)).status).toBe(409);
    expect((await call(cashier, 'POST', `/api/tournaments/${t.id}/reopen`)).status).toBe(403);
    await ok(admin, 'POST', `/api/tournaments/${t.id}/reopen`);
    d = await ok(admin, 'GET', `/api/tournaments/${t.id}`);
    expect(d.tournament.status).toBe('live');
    expect(d.entries.every((e: any) => e.finalPlace == null)).toBe(true);

    // The semi was really won by the other player: plain clear is blocked by the final; cascade clears both.
    expect((await call(admin, 'POST', `/api/matches/${sf1.id}/clear`)).status).toBe(409);
    expect((await call(cashier, 'POST', `/api/matches/${sf1.id}/clear`, { cascade: true })).status).toBe(403);
    expect((await ok(admin, 'POST', `/api/matches/${sf1.id}/clear`, { cascade: true })).cleared).toBe(2);
    d = await ok(admin, 'GET', `/api/tournaments/${t.id}`);
    expect(d.bracket.rounds[1].matches[0].home).toBeNull();
    expect(d.bracket.rounds[1].matches[0].status).toBe('scheduled');
    await ok(admin, 'PUT', `/api/matches/${sf1.id}/result`, { homeScore: 0, awayScore: 2 });
    await ok(admin, 'PUT', `/api/matches/${final.id}/result`, { homeScore: 3, awayScore: 1 });
    d = await ok(admin, 'GET', `/api/tournaments/${t.id}`);
    expect(d.tournament.status).toBe('completed');
    expect(d.champion.id).toBe(sf1.away.id);

    // Once a prize is paid it cannot be reopened.
    const champ = d.entries.find((e: any) => e.finalPlace === 1);
    await ok(admin, 'POST', `/api/tournaments/${t.id}/entries/${champ.id}/prize`, { method: 'cash' });
    expect((await call(admin, 'POST', `/api/tournaments/${t.id}/reopen`)).status).toBe(409);
  });
});

describe('rankings adjustments', () => {
  it('admin moves rating and points, or takes a player off the rankings', async () => {
    const before = await ok(admin, 'GET', `/api/leaderboard?gameId=${fc}`);
    const ama = before.rows.find((r: any) => r.customerId === p.Ama);
    expect((await call(cashier, 'PUT', '/api/leaderboard/adjustments', { gameId: fc, customerId: p.Ama, rating: 50 })).status).toBe(403);
    await ok(admin, 'PUT', '/api/leaderboard/adjustments', { gameId: fc, customerId: p.Ama, rating: 50, points: -3, note: 'Penalty reversed' });
    let after = await ok(admin, 'GET', `/api/leaderboard?gameId=${fc}`);
    let row = after.rows.find((r: any) => r.customerId === p.Ama);
    expect(row.rating).toBe(ama.rating + 50);
    expect(row.points).toBe(ama.points - 3);
    expect(row.adjustment).toEqual({ rating: 50, points: -3, note: 'Penalty reversed' });
    // Weekly boards keep match points only.
    const week = await ok(admin, 'GET', `/api/leaderboard?gameId=${fc}&period=week`);
    expect(week.rows.find((r: any) => r.customerId === p.Ama).points).toBe(ama.points);
    // Players don't see the note.
    const pub = await ok(tokens.Kofi, 'GET', `/api/portal/competitions/leaderboard?gameId=${fc}`);
    expect(pub.rows.find((r: any) => r.customerId === p.Ama).adjustment).toBeUndefined();
    expect(pub.excluded).toBeUndefined();

    await ok(admin, 'PUT', '/api/leaderboard/adjustments', { gameId: fc, customerId: p.Esi, excluded: true, note: 'Played matches without playing them' });
    after = await ok(admin, 'GET', `/api/leaderboard?gameId=${fc}`);
    expect(after.rows.some((r: any) => r.customerId === p.Esi)).toBe(false);
    expect(after.excluded.map((x: any) => x.customerId)).toEqual([p.Esi]);
    expect((await ok(tokens.Kofi, 'GET', `/api/portal/competitions/leaderboard?gameId=${fc}`)).rows.some((r: any) => r.customerId === p.Esi)).toBe(false);
    expect((await ok(admin, 'GET', `/api/leaderboard/adjustments?gameId=${fc}`))).toHaveLength(2);

    // All zero = adjustment removed.
    await ok(admin, 'PUT', '/api/leaderboard/adjustments', { gameId: fc, customerId: p.Esi });
    after = await ok(admin, 'GET', `/api/leaderboard?gameId=${fc}`);
    expect(after.rows.some((r: any) => r.customerId === p.Esi)).toBe(true);
    row = after.rows.find((r: any) => r.customerId === p.Ama);
    expect(row.rating).toBe(ama.rating + 50);
  });
});
