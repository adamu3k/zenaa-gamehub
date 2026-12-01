import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ClipboardCheck, Gamepad, History, MonitorPlay, Plus, Settings2, SlidersHorizontal, Trophy, UserCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { ErrorBox, Field, Modal } from '../components/ui';
import { BoardTable, FormDots, Highlights, Podium, ResultFeed, TierBadge, type Board, type BoardRow } from '../competitions/ui';
import { del, get, patch, post, put } from '../lib/api';
import { useApp } from '../lib/app-context';
import { CustomerPicker } from './Stations';
import { EditFieldModal, GamesModal, RecordFieldForm, SeriesForm, gameTypeLine } from './LeaderboardField';
import { fieldSummary, isField, isSolo } from '../competitions/ui';

export function useGames() {
  return useQuery({ queryKey: ['competitions', 'games'], queryFn: () => get<any[]>('/api/games'), staleTime: 60_000 });
}

/** Game + period chips used on the leaderboard hero. */
export function GameChips({ games, value, onChange, light }: { games: any[]; value: string; onChange(id: string): void; light?: boolean }) {
  return (
    <div className={`cx-chips ${light ? 'light' : ''}`}>
      {games
        .filter((g) => g.active !== false)
        .map((g) => (
          <button key={g.id} type="button" className={`cx-chip ${value === g.id ? 'on' : ''}`} onClick={() => onChange(g.id)}>
            {g.shortName || g.name}
          </button>
        ))}
    </div>
  );
}

export function LeaderboardPage() {
  const { can } = useApp();
  const games = useGames();
  const [gameId, setGameId] = useState('');
  const [period, setPeriod] = useState<'all' | 'month' | 'week'>('all');
  const [recording, setRecording] = useState(false);
  const [managing, setManaging] = useState(false);
  const [player, setPlayer] = useState<BoardRow | null>(null);
  const [editing, setEditing] = useState<any>(null);
  const [checking, setChecking] = useState(false);
  const [keepers, setKeepers] = useState(false);
  const [history, setHistory] = useState(false);
  const admin = can('competitions.admin');
  const toCheck = useQuery({ queryKey: ['competitions', 'to-check'], queryFn: () => get<any[]>('/api/matches/to-check'), enabled: admin, refetchInterval: 60_000 });
  useEffect(() => {
    if (!gameId && games.data?.length) setGameId(games.data.find((g) => g.active)?.id ?? games.data[0].id);
  }, [games.data, gameId]);
  const board = useQuery({
    queryKey: ['competitions', 'leaderboard', gameId, period],
    queryFn: () => get<Board>(`/api/leaderboard?gameId=${gameId}&period=${period}`),
    enabled: !!gameId,
  });
  const results = useQuery({
    queryKey: ['competitions', 'results', gameId],
    queryFn: () => get<any[]>(`/api/matches?gameId=${gameId}&limit=25`),
    enabled: !!gameId,
  });
  const b = board.data;
  return (
    <>
      <div className="cx-hero">
        <div className="cx-hero-top">
          <div>
            <h1>
              <Trophy size={26} /> Leaderboard
            </h1>
            <div className="muted">{b ? `${b.game.name} · ${b.totals.players} ranked players` : 'Who is leading, who beat who, who is champion'}</div>
          </div>
          <div className="toolbar">
            <a className="btn btn-sm" href="/board" target="_blank" rel="noreferrer" style={{ background: 'rgba(255,255,255,0.1)', color: '#fff', borderColor: 'transparent' }}>
              <MonitorPlay size={15} /> TV board
            </a>
            {admin && (
              <>
                <button className="btn btn-sm" style={{ background: toCheck.data?.length ? 'var(--warning, #d97706)' : 'rgba(255,255,255,0.1)', color: '#fff', borderColor: 'transparent' }} onClick={() => setChecking(true)}>
                  <ClipboardCheck size={15} /> To check{toCheck.data?.length ? ` (${toCheck.data.length})` : ''}
                </button>
                <button className="btn btn-sm" style={{ background: 'rgba(255,255,255,0.1)', color: '#fff', borderColor: 'transparent' }} onClick={() => setKeepers(true)}>
                  <UserCheck size={15} /> Score keepers
                </button>
              </>
            )}
            {can('competitions.manage') && (
              <>
                <button className="btn btn-sm" style={{ background: 'rgba(255,255,255,0.1)', color: '#fff', borderColor: 'transparent' }} onClick={() => setHistory(true)}>
                  <History size={15} /> Match history
                </button>
                <button className="btn btn-sm" style={{ background: 'rgba(255,255,255,0.1)', color: '#fff', borderColor: 'transparent' }} onClick={() => setManaging(true)}>
                  <Settings2 size={15} /> Games
                </button>
                <button className="btn btn-sm btn-primary" onClick={() => setRecording(true)}>
                  <Plus size={15} /> Record result
                </button>
              </>
            )}
          </div>
        </div>
        <div className="cx-hero-top" style={{ marginTop: 14 }}>
          <GameChips games={games.data ?? []} value={gameId} onChange={setGameId} />
          <div className="cx-chips">
            {(
              [
                ['all', 'All time'],
                ['month', 'This month'],
                ['week', 'This week'],
              ] as const
            ).map(([k, l]) => (
              <button key={k} type="button" className={`cx-chip ${period === k ? 'on' : ''}`} onClick={() => setPeriod(k)}>
                {l}
              </button>
            ))}
          </div>
        </div>
        {b && b.rows.some((r) => !r.provisional) ? (
          <Podium rows={b.rows} onPick={setPlayer} mode={b.game.mode} />
        ) : (
          <div className="cx-hero-empty">
            <Gamepad size={34} />
            <div style={{ fontWeight: 700, marginTop: 6 }}>No ranked players yet</div>
            <div style={{ fontSize: 13 }}>
              Players get a rank after 3 recorded {isField(b?.game) ? 'races' : 'matches'}. Record results here, run a tournament{isField(b?.game) ? '' : ', or let players use Find match'}.
            </div>
          </div>
        )}
      </div>
      <ErrorBox error={board.error || games.error} />
      {b && <Highlights h={b.highlights} totals={b.totals} mode={b.game.mode} />}
      <div className="grid two-col">
        <div className="card">
          <div className="card-head">
            <h2>Rankings</h2>
            <span className="dim" style={{ fontSize: 12 }}>
              {b && isSolo(b.game)
                ? 'Sorted by best score'
                : period === 'all'
                  ? 'Sorted by rating · arrows show the last 7 days'
                  : isField(b?.game)
                    ? 'Sorted by points for places this period'
                    : 'Sorted by points (3 win, 1 draw) this period'}
              {b ? ` · ${gameTypeLine(b.game)}` : ''}
            </span>
          </div>
          {b && <BoardTable rows={b.rows} onPick={setPlayer} scoring={b.game.scoring} game={b.game} showCode />}
          {b?.excluded && b.excluded.length > 0 && (
            <div className="card-pad" style={{ borderTop: '1px solid var(--border)' }}>
              <div className="dim" style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }}>TAKEN OFF THE RANKINGS</div>
              {b.excluded.map((x) => (
                <div key={x.customerId} className="toolbar" style={{ fontSize: 13 }}>
                  <strong>{x.name}</strong>
                  <span className="dim">{x.player?.code}</span>
                  {x.note && <span className="dim">· {x.note}</span>}
                  <div className="spacer" />
                  {admin && (
                    <button className="btn btn-sm" onClick={() => setPlayer({ customerId: x.customerId, name: x.name, player: x.player, excludedRow: true } as any)}>
                      Adjust
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="card">
          <div className="card-head">
            <h2>Latest results</h2>
            {can('competitions.manage') && (
              <button className="btn btn-sm btn-ghost" onClick={() => setHistory(true)}>
                <History size={14} /> All matches
              </button>
            )}
          </div>
          <div onClick={(e) => {
            const el = (e.target as HTMLElement).closest('[data-id]');
            if (el && can('competitions.manage')) setEditing(results.data?.find((m) => m.id === el.getAttribute('data-id')));
          }}>
            {(results.data ?? []).length === 0 ? (
              <div className="empty-inline">No results yet</div>
            ) : (
              (results.data ?? []).map((m) => (
                <div key={m.id} data-id={m.id} style={{ cursor: can('competitions.manage') ? 'pointer' : undefined }}>
                  <ResultFeed items={[m]} staff />
                </div>
              ))
            )}
          </div>
        </div>
      </div>
      {recording && <RecordResultModal gameId={gameId} games={games.data ?? []} onClose={() => setRecording(false)} />}
      {managing && <GamesModal games={games.data ?? []} onClose={() => setManaging(false)} />}
      {player && b && <PlayerModal row={player} gameId={b.game.id} gameName={b.game.name} game={b.game} onClose={() => setPlayer(null)} />}
      {checking && <ToCheckModal items={toCheck.data ?? []} onEdit={(m) => setEditing(m)} onClose={() => setChecking(false)} />}
      {keepers && <ScoreKeepersModal onClose={() => setKeepers(false)} />}
      {history && <HistoryModal games={games.data ?? []} gameId={gameId} onEdit={(m) => setEditing(m)} onClose={() => setHistory(false)} />}
      {editing &&
        (editing.field ? (
          <EditFieldModal match={editing} solo={isSolo(games.data?.find((g) => g.id === editing.gameId))} onClose={() => setEditing(null)} />
        ) : (
          <EditResultModal match={editing} onClose={() => setEditing(null)} />
        ))}
    </>
  );
}

function RecordResultModal({ gameId, games, onClose }: { gameId: string; games: any[]; onClose(): void }) {
  const { toast } = useApp();
  const qc = useQueryClient();
  const [g, setG] = useState(gameId);
  const [home, setHome] = useState<any>(null);
  const [away, setAway] = useState<any>(null);
  const [hs, setHs] = useState('');
  const [as, setAs] = useState('');
  const [note, setNote] = useState('');
  const game = games.find((x) => x.id === g);
  const [tab, setTab] = useState<'one' | 'series'>('one');
  const m = useMutation({
    mutationFn: () => post('/api/matches', { gameId: g, homeId: home.id, awayId: away.id, homeScore: Number(hs), awayScore: Number(as), note: note || null }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['competitions'] });
      toast('success', `Result saved: ${home.fullName} ${hs}–${as} ${away.fullName}`);
      onClose();
    },
  });
  const valid = home && away && home.id !== away.id && hs !== '' && as !== '' && (game?.allowDraws || hs !== as);
  const gamePick = (
    <Field label="Game">
      <select className="select" value={g} onChange={(e) => setG(e.target.value)}>
        {games.map((x) => (
          <option key={x.id} value={x.id}>
            {x.name} — {gameTypeLine(x)}
          </option>
        ))}
      </select>
    </Field>
  );
  if (game && isField(game)) {
    return (
      <Modal title={isSolo(game) ? 'Record scores' : 'Record a race / match'} onClose={onClose}>
        {gamePick}
        <RecordFieldForm key={game.id} game={game} onSaved={onClose} />
      </Modal>
    );
  }
  const tabs = (
    <div className="segmented" style={{ marginBottom: 4 }}>
      <button type="button" className={tab === 'one' ? 'on' : ''} onClick={() => setTab('one')}>
        One match
      </button>
      <button type="button" className={tab === 'series' ? 'on' : ''} onClick={() => setTab('series')}>
        Many matches (series)
      </button>
    </div>
  );
  if (game && tab === 'series') {
    return (
      <Modal title="Record a series of matches" onClose={onClose}>
        {gamePick}
        {tabs}
        <SeriesForm key={game.id} game={game} onSaved={onClose} />
      </Modal>
    );
  }
  return (
    <Modal
      title="Record a match result"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary" disabled={!valid || m.isPending} onClick={() => m.mutate()}>
            Save result
          </button>
        </>
      }
    >
      <ErrorBox error={m.error} />
      {gamePick}
      {tabs}
      <Field label="Player 1 (home)">
        <CustomerPicker value={home} onChange={setHome} />
      </Field>
      <Field label="Player 2 (away)">
        <CustomerPicker value={away} onChange={setAway} />
      </Field>
      <div className="form-grid">
        <Field label={`${home?.fullName ?? 'Player 1'} score`}>
          <input className="input num" inputMode="numeric" value={hs} onChange={(e) => setHs(e.target.value.replace(/\D/g, ''))} />
        </Field>
        <Field label={`${away?.fullName ?? 'Player 2'} score`}>
          <input className="input num" inputMode="numeric" value={as} onChange={(e) => setAs(e.target.value.replace(/\D/g, ''))} />
        </Field>
      </div>
      {game && !game.allowDraws && hs !== '' && hs === as && <div className="hint">{game.name} has no draws — enter the deciding score.</div>}
      <Field label="Note (optional)">
        <input className="input" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Station PS-03, extra time" />
      </Field>
      <div className="hint">New players without an account: register them in Customers first (name only is enough). Add a gamertag there to show it on the board.</div>
    </Modal>
  );
}

function EditResultModal({ match, onClose }: { match: any; onClose(): void }) {
  const { toast, can } = useApp();
  const admin = can('competitions.admin');
  const qc = useQueryClient();
  const [hs, setHs] = useState(String(match.homeScore ?? ''));
  const [as, setAs] = useState(String(match.awayScore ?? ''));
  const done = () => {
    qc.invalidateQueries({ queryKey: ['competitions'] });
    onClose();
  };
  const save = useMutation({ mutationFn: () => put(`/api/matches/${match.id}/result`, { homeScore: Number(hs), awayScore: Number(as) }), onSuccess: () => (toast('success', 'Result corrected'), done()) });
  const remove = useMutation({ mutationFn: () => del(`/api/matches/${match.id}`), onSuccess: () => (toast('success', 'Match deleted'), done()) });
  const verify = useMutation({ mutationFn: () => post('/api/matches/verify', { ids: [match.id] }), onSuccess: () => (toast('success', 'Result is final'), done()) });
  const clear = useMutation({
    mutationFn: () => post<{ cleared: number }>(`/api/matches/${match.id}/clear`, { cascade: admin }),
    onSuccess: (r) => (toast('success', r.cleared > 1 ? `${r.cleared} results cleared` : 'Result cleared — the match is waiting to be played'), done()),
  });
  const homeName = match.home?.fullName ?? match.home?.name ?? 'Player 1';
  const awayName = match.away?.fullName ?? match.away?.name ?? 'Player 2';
  const outcome = hs === '' || as === '' ? '' : Number(hs) > Number(as) ? `${homeName} wins` : Number(hs) < Number(as) ? `${awayName} wins` : 'Draw';
  return (
    <Modal
      title={`Match #${match.number}`}
      onClose={onClose}
      footer={
        <>
          {match.tournamentId && (
            <button
              className="btn btn-ghost"
              style={{ color: 'var(--danger)', marginRight: 'auto' }}
              disabled={clear.isPending}
              onClick={() =>
                window.confirm(
                  admin
                    ? 'Clear this result (for example, the match was never played)? Results of later rounds that depended on it are cleared too.'
                    : 'Clear this result? The match goes back to "to play".',
                ) && clear.mutate()
              }
            >
              Clear result
            </button>
          )}
          {!match.tournamentId && (
            <button
              className="btn btn-ghost"
              style={{ color: 'var(--danger)', marginRight: 'auto' }}
              disabled={remove.isPending}
              onClick={() => window.confirm('Delete this match (for example, it was never really played)? It disappears from the leaderboard.') && remove.mutate()}
            >
              Delete match
            </button>
          )}
          {match.final === false && admin && (
            <button className="btn" disabled={verify.isPending} onClick={() => verify.mutate()}>
              Make final
            </button>
          )}
          <button className="btn" onClick={onClose}>
            Close
          </button>
          <button className="btn btn-primary" disabled={save.isPending || hs === '' || as === ''} onClick={() => save.mutate()}>
            Save correction
          </button>
        </>
      }
    >
      <ErrorBox error={save.error || remove.error || verify.error || clear.error} />
      <div className="dim" style={{ fontSize: 13 }}>
        {match.gameName ? `${match.gameName} · ` : ''}
        {match.playedAt ? new Date(match.playedAt).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''}
        {match.walkover ? ' · walkover' : ''}
      </div>
      {match.final === false && (
        <div className="hint">
          {match.enteredBy ? `Entered by score keeper ${match.enteredBy.name}` : match.enteredById ? 'Entered by a score keeper' : 'Reported and confirmed by the players'} — not checked yet. Saving a correction makes it final.
        </div>
      )}
      {match.tournamentId && (
        <div className="hint">
          Tournament match{match.tournamentName ? ` (${match.tournamentName})` : ''} — for penalties, walkovers or clearing later rounds,{' '}
          <Link to={`/tournaments/${match.tournamentId}`} onClick={onClose}>
            open the tournament
          </Link>
          .
        </div>
      )}
      <div className="form-grid">
        <Field label={match.home?.fullName ?? match.home?.name}>
          <input className="input num" inputMode="numeric" value={hs} onChange={(e) => setHs(e.target.value.replace(/\D/g, ''))} />
        </Field>
        <Field label={match.away?.fullName ?? match.away?.name}>
          <input className="input num" inputMode="numeric" value={as} onChange={(e) => setAs(e.target.value.replace(/\D/g, ''))} />
        </Field>
      </div>
      {outcome && (
        <div className="hint">
          After saving: <strong>{outcome}</strong>. Rankings are worked out again from all matches.
        </div>
      )}
      <div className="hint">
        Never played? {match.tournamentId ? <><strong>Clear result</strong> (or give a walkover in the tournament).</> : <><strong>Delete match</strong> — it leaves the rankings.</>}
      </div>
    </Modal>
  );
}

function PlayerModal({ row, gameId, gameName, game, onClose }: { row: BoardRow; gameId: string; gameName: string; game?: any; onClose(): void }) {
  const field = isField(game);
  const { can } = useApp();
  const [vs, setVs] = useState<any>(null);
  if ((row as any).excludedRow) {
    return (
      <Modal title={`${row.name} · ${gameName}`} onClose={onClose}>
        <AdjustCard customerId={row.customerId} gameId={gameId} />
      </Modal>
    );
  }
  const recent = useQuery({ queryKey: ['competitions', 'player', row.customerId, gameId], queryFn: () => get<any[]>(`/api/matches?gameId=${gameId}&customerId=${row.customerId}&limit=10`) });
  const h2h = useQuery({
    queryKey: ['competitions', 'h2h', gameId, row.customerId, vs?.id],
    queryFn: () => get(`/api/head-to-head?gameId=${gameId}&a=${row.customerId}&b=${vs.id}`),
    enabled: !!vs,
  });
  return (
    <Modal wide title={`${row.name}${row.player?.fullName && row.player.fullName !== row.name ? ` · ${row.player.fullName}` : ''}`} onClose={onClose}>
      <div className="toolbar">
        <TierBadge tier={row.tier} />
        <span>
          <strong>{row.provisional ? 'Placement' : `#${row.rank}`}</strong> in {gameName}
        </span>
        <span className="dim mono">{row.player?.code}</span>
        <div className="spacer" />
        <FormDots form={row.form} />
      </div>
      <div className="grid stats">
        {(field
          ? [
              ['Rating', row.rating, `peak ${(row as any).peakRating ?? row.rating}`],
              [isSolo(game) ? 'Runs' : 'Wins', isSolo(game) ? row.played : row.won, isSolo(game) ? `best ${row.bestScore ?? '—'}` : `${row.podiums ?? 0} top-3 finishes of ${row.played}`],
              [isSolo(game) ? 'Total score' : 'Points', isSolo(game) ? row.gf : row.points, row.avgPlace != null ? `average place ${row.avgPlace}` : `${row.gf} scored`],
              ['Best streak', `${row.longestWinStreak} W`, row.titles ? `${row.titles} title${row.titles > 1 ? 's' : ''}` : 'no titles yet'],
            ]
          : [
              ['Rating', row.rating, `peak ${(row as any).peakRating ?? row.rating}`],
              ['Record', `${row.won}-${row.drawn}-${row.lost}`, `${row.winRate}% wins`],
              ['Goals', `${row.gf}:${row.ga}`, `${row.cleanSheets} clean sheets`],
              ['Best streak', `${row.longestWinStreak} W`, row.titles ? `${row.titles} title${row.titles > 1 ? 's' : ''}` : 'no titles yet'],
            ]
        ).map(([l, v, s]) => (
          <div key={l as string} className="card stat">
            <span className="stat-label">{l}</span>
            <span className="stat-value">{v}</span>
            <span className="stat-sub">{s}</span>
          </div>
        ))}
      </div>
      {can('competitions.admin') && <AdjustCard customerId={row.customerId} gameId={gameId} />}
      <div className="grid two-col">
        <div className="card">
          <div className="card-head">
            <h2>Recent matches</h2>
          </div>
          <ResultFeed items={recent.data ?? []} highlightId={row.customerId} staff />
        </div>
        {!field && <div className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h2>Head-to-head</h2>
          <CustomerPicker value={vs} onChange={setVs} />
          {h2h.data && (
            <>
              <div className="toolbar" style={{ justifyContent: 'center', fontSize: 15 }}>
                <strong>{h2h.data.a?.name}</strong>
                <span className="cx-feed-score num">
                  {h2h.data.aWins} – {h2h.data.draws} – {h2h.data.bWins}
                </span>
                <strong>{h2h.data.b?.name}</strong>
              </div>
              <div className="dim" style={{ textAlign: 'center', fontSize: 12 }}>
                {h2h.data.played} matches · goals {h2h.data.aGoals}:{h2h.data.bGoals}
              </div>
              <ResultFeed items={h2h.data.matches} empty="They have not played each other yet" />
            </>
          )}
        </div>}
      </div>
    </Modal>
  );
}

/** Rankings admin: results entered by score keepers or confirmed by players, waiting to be made final. */
function ToCheckModal({ items, onEdit, onClose }: { items: any[]; onEdit(m: any): void; onClose(): void }) {
  const { toast } = useApp();
  const qc = useQueryClient();
  const verify = useMutation({
    mutationFn: (ids: string[]) => post<{ verified: number }>('/api/matches/verify', { ids }),
    onSuccess: (r) => (qc.invalidateQueries({ queryKey: ['competitions'] }), toast('success', `${r.verified} result${r.verified === 1 ? '' : 's'} made final`)),
  });
  const remove = useMutation({
    mutationFn: (id: string) => del(`/api/matches/${id}`),
    onSuccess: () => (qc.invalidateQueries({ queryKey: ['competitions'] }), toast('success', 'Match removed')),
  });
  return (
    <Modal
      wide
      title="Results to check"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Close
          </button>
          <button className="btn btn-primary" disabled={!items.length || verify.isPending} onClick={() => window.confirm(`Make all ${items.length} results final?`) && verify.mutate(items.map((m) => m.id))}>
            Make all final
          </button>
        </>
      }
    >
      <ErrorBox error={verify.error || remove.error} />
      <div className="hint">
        These results already count on the rankings and in tournaments. Check them: <strong>Make final</strong> locks a result (score keepers can no longer change it),{' '}
        <strong>Edit</strong> corrects the score, <strong>Remove</strong> deletes a friendly that was never really played (tournament matches: open the tournament to clear or give a walkover).
      </div>
      {items.length === 0 ? (
        <div className="empty-inline">Nothing to check — every result is final.</div>
      ) : (
        <div className="card list">
          {items.map((m) => (
            <div key={m.id} className="list-item" style={{ flexWrap: 'wrap', gap: 8 }}>
              <span style={{ minWidth: 0, flex: '1 1 260px' }}>
                <strong>{m.home?.fullName ?? m.home?.name}</strong>{' '}
                <span className="num" style={{ fontWeight: 800 }}>
                  {m.walkover ? 'walkover' : `${m.homeScore} – ${m.awayScore}`}
                  {m.homePens != null ? ` (${m.homePens}–${m.awayPens} pens)` : ''}
                </span>{' '}
                <strong>{m.away?.fullName ?? m.away?.name}</strong>
                <div className="dim" style={{ fontSize: 12 }}>
                  #{m.number} · {m.tournamentName ?? 'Friendly'} · {m.enteredBy ? `score keeper ${m.enteredBy.name}` : 'reported by the players'}
                  {m.playedAt ? ` · ${new Date(m.playedAt).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : ''}
                </div>
              </span>
              <button className="btn btn-sm" onClick={() => onEdit(m)}>
                Edit
              </button>
              {!m.tournamentId && (
                <button className="btn btn-sm btn-ghost" style={{ color: 'var(--danger)' }} disabled={remove.isPending} onClick={() => window.confirm('Remove this match? It leaves the rankings.') && remove.mutate(m.id)}>
                  Remove
                </button>
              )}
              <button className="btn btn-sm btn-primary" disabled={verify.isPending} onClick={() => verify.mutate([m.id])}>
                Make final
              </button>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}

/** Rankings admin: players who may enter results themselves in the players app. */
function ScoreKeepersModal({ onClose }: { onClose(): void }) {
  const { toast } = useApp();
  const qc = useQueryClient();
  const [pick, setPick] = useState<any>(null);
  const list = useQuery({ queryKey: ['competitions', 'score-keepers'], queryFn: () => get<any[]>('/api/score-keepers') });
  const set = useMutation({
    mutationFn: ({ id, on }: { id: string; on: boolean }) => put(`/api/score-keepers/${id}`, { on }),
    onSuccess: (_r, v) => {
      qc.invalidateQueries({ queryKey: ['competitions', 'score-keepers'] });
      setPick(null);
      toast('success', v.on ? 'Score keeper added' : 'Score keeper removed');
    },
  });
  return (
    <Modal title="Score keepers" onClose={onClose}>
      <ErrorBox error={list.error || set.error} />
      <div className="hint">
        Score keepers enter match results themselves in the players app (More → Score keeper): friendlies and the matches of live tournaments, including penalties and walkovers.
        Their results count straight away and appear under <strong>To check</strong> until you make them final.
      </div>
      <div className="card list">
        {(list.data ?? []).length === 0 && <div className="empty-inline">No score keepers yet</div>}
        {(list.data ?? []).map((p) => (
          <div key={p.id} className="list-item">
            <span>
              <strong>{p.name}</strong> <span className="dim">{p.fullName !== p.name ? `· ${p.fullName} ` : ''}· {p.code}</span>
            </span>
            <button className="btn btn-sm btn-ghost" style={{ color: 'var(--danger)' }} disabled={set.isPending} onClick={() => set.mutate({ id: p.id, on: false })}>
              Remove
            </button>
          </div>
        ))}
      </div>
      <Field label="Add a player (they need a players-app account)">
        <CustomerPicker value={pick} onChange={setPick} />
      </Field>
      <div>
        <button className="btn btn-primary" disabled={!pick || set.isPending} onClick={() => set.mutate({ id: pick.id, on: true })}>
          Make score keeper
        </button>
      </div>
    </Modal>
  );
}

/** Rankings admin: move a player's rating / points, or take them off the rankings. */
function AdjustCard({ customerId, gameId }: { customerId: string; gameId: string }) {
  const { toast } = useApp();
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ['competitions', 'adjustments', gameId], queryFn: () => get<any[]>(`/api/leaderboard/adjustments?gameId=${gameId}`) });
  const cur = list.data?.find((a) => a.customerId === customerId);
  const [f, setF] = useState<{ rating: string; points: string; excluded: boolean; note: string } | null>(null);
  useEffect(() => {
    if (list.data && !f) setF({ rating: String(cur?.rating ?? 0), points: String(cur?.points ?? 0), excluded: !!cur?.excluded, note: cur?.note ?? '' });
  }, [list.data, cur, f]);
  const save = useMutation({
    mutationFn: () => put('/api/leaderboard/adjustments', { gameId, customerId, rating: Number(f!.rating) || 0, points: Number(f!.points) || 0, excluded: f!.excluded, note: f!.note || null }),
    onSuccess: () => (qc.invalidateQueries({ queryKey: ['competitions'] }), toast('success', 'Rankings updated')),
  });
  if (!f) return null;
  const signed = (v: string) => v.replace(/[^0-9-]/g, '').replace(/(?!^)-/g, '');
  return (
    <div className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <h2 style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <SlidersHorizontal size={18} /> Adjust rankings
      </h2>
      <ErrorBox error={save.error || list.error} />
      <div className="form-grid">
        <Field label="Rating + / − (e.g. 50 or -50)">
          <input className="input num" inputMode="numeric" value={f.rating} onChange={(e) => setF({ ...f, rating: signed(e.target.value) })} />
        </Field>
        <Field label="Points + / − (all-time board)">
          <input className="input num" inputMode="numeric" value={f.points} onChange={(e) => setF({ ...f, points: signed(e.target.value) })} />
        </Field>
      </div>
      <label className="check">
        <input type="checkbox" checked={f.excluded} onChange={(e) => setF({ ...f, excluded: e.target.checked })} /> Take off the rankings (matches still count for their opponents)
      </label>
      <Field label="Reason (staff only)">
        <input className="input" maxLength={200} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="e.g. results entered without playing" />
      </Field>
      <div className="toolbar">
        <span className="dim" style={{ fontSize: 12 }}>
          Set everything to 0 and untick to remove the adjustment. To fix a single match, edit or remove the match instead.
        </span>
        <div className="spacer" />
        <button className="btn btn-primary" disabled={save.isPending} onClick={() => save.mutate()}>
          Save
        </button>
      </div>
    </div>
  );
}

const SOURCE_LABEL: Record<string, string> = { staff: 'Recorded by staff', scorekeeper: 'Score keeper', players: 'Reported by players', findmatch: 'Find match', tournament: 'Tournament' };

/** Every played match, to find and fix wrong results (a win that was a draw, a match that never happened…). */
function HistoryModal({ games, gameId, onEdit, onClose }: { games: any[]; gameId: string; onEdit(m: any): void; onClose(): void }) {
  const [g, setG] = useState(gameId);
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [kind, setKind] = useState('all');
  const [days, setDays] = useState('0');
  useEffect(() => {
    const t = window.setTimeout(() => setQ(text.trim()), 350);
    return () => window.clearTimeout(t);
  }, [text]);
  const list = useInfiniteQuery({
    queryKey: ['competitions', 'history', g, q, kind, days],
    queryFn: ({ pageParam }) =>
      get<{ items: any[]; more: boolean }>(`/api/matches/history?${new URLSearchParams({ ...(g ? { gameId: g } : {}), ...(q ? { q } : {}), kind, days, offset: String(pageParam), limit: '40' })}`),
    initialPageParam: 0,
    getNextPageParam: (last, all) => (last.more ? all.length * 40 : undefined),
  });
  const items = list.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <Modal wide title="Match history" onClose={onClose}>
      <div className="hint">
        Every played match, newest first. Click one to <strong>correct the score</strong> (for example a win that was really a draw) or to <strong>delete</strong> a match that was never played.
        Tournament matches are cleared in the tournament, so the next rounds are fixed too.
      </div>
      <div className="toolbar" style={{ flexWrap: 'wrap', gap: 8 }}>
        <input className="input" style={{ flex: '2 1 200px' }} value={text} onChange={(e) => setText(e.target.value)} placeholder="Search player: name, gamertag, phone or code" autoFocus />
        <select className="select" style={{ flex: '1 1 140px' }} value={g} onChange={(e) => setG(e.target.value)}>
          <option value="">All games</option>
          {games.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
        <select className="select" style={{ flex: '1 1 150px' }} value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="all">All matches</option>
          <option value="friendly">Friendlies (staff, score keepers, players)</option>
          <option value="findmatch">Find match</option>
          <option value="tournament">Tournament matches</option>
          <option value="check">Not final yet</option>
        </select>
        <select className="select" style={{ flex: '1 1 120px' }} value={days} onChange={(e) => setDays(e.target.value)}>
          <option value="0">Any time</option>
          <option value="1">Last 24 hours</option>
          <option value="7">Last 7 days</option>
          <option value="30">Last 30 days</option>
          <option value="90">Last 3 months</option>
        </select>
      </div>
      <ErrorBox error={list.error} />
      {list.isLoading ? (
        <div className="empty-inline">Loading…</div>
      ) : items.length === 0 ? (
        <div className="empty-inline">No matches found</div>
      ) : (
        <div className="card list">
          {items.map((m) => (
            <button key={m.id} type="button" className="list-item hist-row" onClick={() => onEdit(m)}>
              <span style={{ minWidth: 0, flex: '1 1 260px' }}>
                {m.field ? (
                  <strong>{fieldSummary(m, 8)}</strong>
                ) : (
                <>
                <strong className={m.winnerId && m.winnerId === m.home?.id ? 'hist-win' : ''}>{m.home?.fullName ?? m.home?.name ?? '—'}</strong>{' '}
                <span className="num" style={{ fontWeight: 800 }}>
                  {m.walkover ? 'walkover' : `${m.homeScore} – ${m.awayScore}`}
                  {m.homePens != null ? ` (${m.homePens}–${m.awayPens} pens)` : ''}
                </span>{' '}
                <strong className={m.winnerId && m.winnerId === m.away?.id ? 'hist-win' : ''}>{m.away?.fullName ?? m.away?.name ?? '—'}</strong>
                </>
                )}
                <div className="dim" style={{ fontSize: 12 }}>
                  #{m.number} · {m.gameName} · {m.tournamentName ?? SOURCE_LABEL[m.source] ?? 'Friendly'}
                  {m.enteredBy ? ` (${m.enteredBy.name})` : ''}
                  {m.playedAt ? ` · ${new Date(m.playedAt).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}` : ''}
                </div>
              </span>
              {!m.field && !m.walkover && m.homeScore === m.awayScore && m.homePens == null && <span className="badge">Draw</span>}
              {m.final === false && <span className="badge hist-check">To check</span>}
              <span className="btn btn-sm">Edit</span>
            </button>
          ))}
        </div>
      )}
      {list.hasNextPage && (
        <div style={{ textAlign: 'center' }}>
          <button className="btn btn-sm" disabled={list.isFetchingNextPage} onClick={() => list.fetchNextPage()}>
            {list.isFetchingNextPage ? 'Loading…' : 'Show older matches'}
          </button>
        </div>
      )}
    </Modal>
  );
}
