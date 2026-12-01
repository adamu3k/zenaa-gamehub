/**
 * v1.7 — race / free-for-all games, series of matches, heats and points tournaments, website sign-up, entry fees from the wallet.
 */
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { ensureAdmin } from '../src/bootstrap.js';
import { openDatabase, type DbHandle } from '../src/db/index.js';
import { heatPlan } from '../src/competitions/tournaments.js';
import { fieldPlaces, splitHeats } from '../src/competitions/engine.js';
import { ManualClock } from '../src/lib/clock.js';
import { Bus } from '../src/realtime/bus.js';

let handle: DbHandle;
let app: FastifyInstance;
const clock = new ManualClock(Date.parse('2026-12-01T12:00:00Z'));
let admin = '';
let fc = '';
let race = '';
let solo = '';
const ids: string[] = [];
const tokens: string[] = [];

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
  fc = (await ok(admin, 'GET', '/api/games')).find((g: any) => g.name === 'EA SPORTS FC').id;
  race = (await ok(admin, 'POST', '/api/games', { name: 'Gran Turismo 7', scoring: 'score', allowDraws: false, mode: 'field', playersPerMatch: 4, category: 'racing' })).id;
  solo = (await ok(admin, 'POST', '/api/games', { name: 'Spider-Man score run', scoring: 'score', allowDraws: false, mode: 'field', playersPerMatch: 1, category: 'adventure' })).id;
  for (let i = 0; i < 9; i++) {
    const r = await ok('', 'POST', '/api/portal/signup', { fullName: `Racer ${String.fromCharCode(65 + i)}`, phone: `02420000${String(i).padStart(2, '0')}`, password: 'secret-pass-1' });
    tokens.push(r.token);
    ids.push((await ok(r.token, 'GET', '/api/portal/me')).id);
  }
});

afterAll(async () => {
  await app?.close();
  await handle?.close();
});

describe('maths', () => {
  it('splits heats evenly and plans the rounds', () => {
    expect(splitHeats(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10'], 4).map((h) => h.length)).toEqual([4, 3, 3]);
    expect(heatPlan(16, 4, 2)).toEqual([4, 2, 1]);
    expect(heatPlan(16, 4, 1)).toEqual([4, 1]);
    expect(heatPlan(4, 4, 2)).toEqual([1]);
    expect(heatPlan(3, 2, 1)).toEqual([2, 1]);
    expect(fieldPlaces([{ customerId: 'a', score: 5 }, { customerId: 'b', score: 9 }]).map((f) => [f.customerId, f.place])).toEqual([['b', 1], ['a', 2]]);
    expect(() => fieldPlaces([{ customerId: 'a', score: 5 }, { customerId: 'b', score: 5 }])).toThrow(/same score/);
    expect(() => fieldPlaces([{ customerId: 'a', place: 1 }, { customerId: 'b', place: 1 }])).toThrow(/different place/);
  });
});

describe('races on the leaderboard', () => {
  it('a 4-player race gives points by place, podiums and rating', async () => {
    const m = await ok(admin, 'POST', '/api/matches', {
      gameId: race,
      field: [
        { customerId: ids[0], place: 1 },
        { customerId: ids[1], place: 2 },
        { customerId: ids[2], place: 3 },
        { customerId: ids[3], place: 4 },
      ],
    });
    expect(m.field).toBe(true);
    const b = await ok(admin, 'GET', `/api/leaderboard?gameId=${race}&period=month`);
    const row = (i: number) => b.rows.find((r: any) => r.customerId === ids[i]);
    expect(row(0)).toMatchObject({ points: 10, won: 1, podiums: 1, avgPlace: 1 });
    expect(row(3)).toMatchObject({ points: 3, won: 0, lost: 1, podiums: 0, avgPlace: 4 });
    const all = await ok(admin, 'GET', `/api/leaderboard?gameId=${race}`);
    expect(all.rows.find((r: any) => r.customerId === ids[0]).rating).toBeGreaterThan(1000);
    expect(all.rows.find((r: any) => r.customerId === ids[3]).rating).toBeLessThan(1000);
    // Shows in the latest results with every player and place.
    const recent = await ok(admin, 'GET', `/api/matches?gameId=${race}`);
    expect(recent[0].field.map((f: any) => f.place)).toEqual([1, 2, 3, 4]);
    // A player's own results include races.
    expect((await ok(admin, 'GET', `/api/matches?gameId=${race}&customerId=${ids[2]}`)).length).toBe(1);
    expect((await ok(admin, 'GET', `/api/matches/history?q=Racer C`)).items.length).toBe(1);
  });

  it('places can come from the scores; ties and one-v-one games are refused', async () => {
    const r = await call(admin, 'POST', '/api/matches', { gameId: race, field: [{ customerId: ids[0], score: 3 }, { customerId: ids[1], score: 3 }] });
    expect(r.status).toBe(400);
    expect((await call(admin, 'POST', '/api/matches', { gameId: fc, field: [{ customerId: ids[0], place: 1 }, { customerId: ids[1], place: 2 }] })).status).toBe(400);
    const m = await ok(admin, 'POST', '/api/matches', { gameId: solo, field: [{ customerId: ids[4], score: 1200 }] });
    expect(m.winnerId).toBe(ids[4]);
    const b = await ok(admin, 'GET', `/api/leaderboard?gameId=${solo}`);
    expect(b.rows[0]).toMatchObject({ customerId: ids[4], bestScore: 1200, won: 0, lost: 0 });
  });

  it('a race result can be corrected', async () => {
    const m = (await ok(admin, 'GET', `/api/matches?gameId=${race}`))[0];
    await ok(admin, 'PUT', `/api/matches/${m.id}/result`, {
      field: [
        { customerId: ids[0], place: 4 },
        { customerId: ids[1], place: 1 },
        { customerId: ids[2], place: 2 },
        { customerId: ids[3], place: 3 },
      ],
    });
    const b = await ok(admin, 'GET', `/api/leaderboard?gameId=${race}&period=month`);
    expect(b.rows.find((r: any) => r.customerId === ids[1]).points).toBe(10);
    // Missing player → refused.
    expect((await call(admin, 'PUT', `/api/matches/${m.id}/result`, { field: [{ customerId: ids[0], place: 1 }] })).status).toBe(400);
  });
});

describe('series of matches', () => {
  it('records 20 FC games with goals at once', async () => {
    const games = Array.from({ length: 20 }, (_, i) => ({ homeScore: i % 3, awayScore: i % 2 }));
    const r = await ok(admin, 'POST', '/api/matches/series', { gameId: fc, homeId: ids[5], awayId: ids[6], games });
    expect(r.matches).toBe(20);
    expect(r.homeGoals).toBe(games.reduce((s, g) => s + g.homeScore, 0));
    const b = await ok(admin, 'GET', `/api/leaderboard?gameId=${fc}`);
    const row = b.rows.find((x: any) => x.customerId === ids[5]);
    expect(row.played).toBe(20);
    expect(row.won + row.drawn + row.lost).toBe(20);
    expect(row.gf).toBe(r.homeGoals);
    const nba = (await ok(admin, 'POST', '/api/games', { name: 'NBA 2K26 league', scoring: 'points', allowDraws: false, category: 'basketball' })).id;
    const bad = await call(admin, 'POST', '/api/matches/series', { gameId: nba, homeId: ids[5], awayId: ids[6], games: [{ homeScore: 80, awayScore: 70 }, { homeScore: 60, awayScore: 60 }] });
    expect(bad.status).toBe(400);
    expect((await ok(admin, 'GET', `/api/leaderboard?gameId=${nba}`)).rows.length).toBe(0);
  });
});

describe('heats tournament', () => {
  let t = '';
  it('8 racers, heats of 4, top 2 go through, then a final of 4', async () => {
    t = (await ok(admin, 'POST', '/api/tournaments', { name: 'GT Cup', gameId: race, format: 'heats', maxPlayers: 16, playersPerMatch: 4, advancePerMatch: 2 })).id;
    for (const id of ids.slice(0, 8)) await ok(admin, 'POST', `/api/tournaments/${t}/entries`, { customerId: id });
    const d = await ok(admin, 'POST', `/api/tournaments/${t}/start`, {});
    expect(d.heats.length).toBe(1);
    expect(d.heats[0].name).toBe('Semi-final heats');
    expect(d.heats[0].matches.map((m: any) => m.field.length)).toEqual([4, 4]);
    for (const m of d.heats[0].matches) {
      await ok(admin, 'PUT', `/api/matches/${m.id}/result`, { field: m.field.map((f: any, i: number) => ({ customerId: f.customerId, place: i + 1, score: 100 - i })) });
    }
    const d2 = await ok(admin, 'GET', `/api/tournaments/${t}`);
    expect(d2.heats.length).toBe(2);
    expect(d2.heats[1].name).toBe('Final');
    const final = d2.heats[1].matches[0];
    expect(final.field.length).toBe(4);
    // Round 1 cannot change once the final is drawn.
    const r1 = d2.heats[0].matches[0];
    expect((await call(admin, 'PUT', `/api/matches/${r1.id}/result`, { field: r1.field.map((f: any) => ({ customerId: f.customerId, place: 5 - f.place })) })).status).toBe(409);
    await ok(admin, 'PUT', `/api/matches/${final.id}/result`, { field: final.field.map((f: any, i: number) => ({ customerId: f.customerId, place: 4 - i })) });
    const d3 = await ok(admin, 'GET', `/api/tournaments/${t}`);
    expect(d3.tournament.status).toBe('completed');
    expect(d3.champion.id).toBe(final.field[3].customerId);
    expect(d3.entries.filter((e: any) => e.finalPlace === 5).length).toBe(4);
    // The race leaderboard counts the tournament heats too.
    const b = await ok(admin, 'GET', `/api/leaderboard?gameId=${race}`);
    expect(b.rows.length).toBe(8);
  });

  it('a rankings admin can clear a first-round heat and everything after it', async () => {
    await ok(admin, 'POST', `/api/tournaments/${t}/reopen`, {});
    const d = await ok(admin, 'GET', `/api/tournaments/${t}`);
    const r1 = d.heats[0].matches[0];
    const r = await ok(admin, 'POST', `/api/matches/${r1.id}/clear`, { cascade: true });
    expect(r.cleared).toBe(2);
    const d2 = await ok(admin, 'GET', `/api/tournaments/${t}`);
    expect(d2.heats.length).toBe(1);
    expect(d2.entries.every((e: any) => e.status === 'active')).toBe(true);
  });
});

describe('points tournament (one player at a time)', () => {
  it('everyone plays alone each round; the best total score wins', async () => {
    const t = (await ok(admin, 'POST', '/api/tournaments', { name: 'High score night', gameId: solo, format: 'points', maxPlayers: 8, playersPerMatch: 1, pointRounds: 2 })).id;
    for (const id of ids.slice(0, 3)) await ok(admin, 'POST', `/api/tournaments/${t}/entries`, { customerId: id });
    const d = await ok(admin, 'POST', `/api/tournaments/${t}/start`, {});
    expect(d.heats.map((h: any) => h.matches.length)).toEqual([3, 3]);
    const score: Record<string, number> = { [ids[0]]: 50, [ids[1]]: 70, [ids[2]]: 60 };
    for (const h of d.heats) for (const m of h.matches) await ok(admin, 'PUT', `/api/matches/${m.id}/result`, { field: [{ customerId: m.field[0].customerId, score: score[m.field[0].customerId] }] });
    const d2 = await ok(admin, 'GET', `/api/tournaments/${t}`);
    expect(d2.tournament.status).toBe('completed');
    expect(d2.pointsTable.map((r: any) => [r.customerId, r.points])).toEqual([
      [ids[1], 140],
      [ids[2], 120],
      [ids[0], 100],
    ]);
    expect(d2.champion.id).toBe(ids[1]);
  });

  it('heats need more players than go through', async () => {
    expect((await call(admin, 'POST', '/api/tournaments', { name: 'Bad', gameId: race, format: 'heats', playersPerMatch: 4, advancePerMatch: 4 })).status).toBe(400);
  });
});

describe('signing up from the website and the app', () => {
  let free = '';
  let paid = '';
  it('free tournaments: name + phone, no account needed', async () => {
    free = (await ok(admin, 'POST', '/api/tournaments', { name: 'Free FC Cup', gameId: fc, format: 'knockout', maxPlayers: 8 })).id;
    await ok(admin, 'POST', `/api/tournaments/${free}/status`, { status: 'registration' });
    const site = await ok('', 'GET', '/api/public/site-tournaments');
    expect(site.items.find((x: any) => x.id === free)).toMatchObject({ canSignUp: true, entryFee: 0 });
    const r = await ok('', 'POST', `/api/public/tournaments/${free}/signup`, { fullName: 'Walk In', phone: '0249999999', gamertag: 'WalkIn' });
    expect(r).toMatchObject({ ok: true, already: false });
    expect((await ok('', 'POST', `/api/public/tournaments/${free}/signup`, { fullName: 'Walk In', phone: '+233249999999' })).already).toBe(true);
    // An existing customer's phone joins that customer.
    await ok('', 'POST', `/api/public/tournaments/${free}/signup`, { fullName: 'Someone', phone: '0242000000' });
    const d = await ok(admin, 'GET', `/api/tournaments/${free}`);
    expect(d.entries.length).toBe(2);
    expect(d.entries.map((e: any) => e.customerId)).toContain(ids[0]);
  });

  it('paid tournaments need an account and take the fee from the wallet', async () => {
    paid = (await ok(admin, 'POST', '/api/tournaments', { name: 'Paid Cup', gameId: fc, format: 'knockout', maxPlayers: 8, entryFee: 2000 })).id;
    await ok(admin, 'POST', `/api/tournaments/${paid}/status`, { status: 'registration' });
    expect((await call('', 'POST', `/api/public/tournaments/${paid}/signup`, { fullName: 'Walk In', phone: '0249999998' })).status).toBe(409);
    const poor = await call(tokens[8], 'POST', `/api/portal/tournaments/${paid}/register`);
    expect(poor.status).toBe(409);
    expect(poor.body.message).toMatch(/top up/i);
    await ok(admin, 'POST', `/api/customers/${ids[8]}/wallet`, { operation: 'deposit', amount: 5_000, method: 'cash' });
    await ok(tokens[8], 'POST', `/api/portal/tournaments/${paid}/register`);
    expect((await ok(tokens[8], 'GET', '/api/portal/me')).balance).toBe(3_000);
    const d = await ok(admin, 'GET', `/api/tournaments/${paid}`);
    expect(d.entries[0]).toMatchObject({ paid: true, paidNote: 'Wallet' });
    await ok(tokens[8], 'POST', `/api/portal/tournaments/${paid}/withdraw`);
    expect((await ok(tokens[8], 'GET', '/api/portal/me')).balance).toBe(5_000);
  });
});
