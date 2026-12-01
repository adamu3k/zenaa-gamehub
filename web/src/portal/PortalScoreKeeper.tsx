/**
 * Score keeper (players the venue trusts to enter results): friendlies and live tournament matches.
 * Results count straight away; staff check them later and make them final.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ClipboardPen } from 'lucide-react';
import { useState } from 'react';
import { ErrorBox, Field } from '../components/ui';
import { papi, pget } from './portal-api';

interface KeeperMatch {
  id: string;
  number: number;
  status: string;
  stage: string;
  groupName: string | null;
  home: { id: string; name: string } | null;
  away: { id: string; name: string } | null;
  homeScore: number | null;
  awayScore: number | null;
  homePens: number | null;
  awayPens: number | null;
  walkover: boolean;
  winnerId: string | null;
  game: { name: string; allowDraws: boolean } | null;
  tournamentName: string | null;
  knockout: boolean;
}

export function PortalScoreKeeper() {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const list = useQuery({ queryKey: ['portal', 'score-keeper'], queryFn: () => pget<KeeperMatch[]>('/api/portal/score-keeper/matches'), refetchInterval: 30_000 });
  const rows = (list.data ?? []).filter((m) => !q || `${m.home?.name} ${m.away?.name} ${m.tournamentName ?? ''}`.toLowerCase().includes(q.toLowerCase()));
  const toPlay = rows.filter((m) => m.status !== 'completed');
  const entered = rows.filter((m) => m.status === 'completed');
  return (
    <>
      <h1 style={{ margin: '4px 0 0', display: 'flex', gap: 8, alignItems: 'center' }}>
        <ClipboardPen size={24} /> Score keeper
      </h1>
      <div className="dim" style={{ fontSize: 13 }}>
        Enter the score when a match ends. It counts straight away; staff check it and make it final. You can correct your entry until then.
      </div>
      <ErrorBox error={list.error} />
      <input className="input" placeholder="Search a player or tournament" value={q} onChange={(e) => setQ(e.target.value)} />
      <h2 style={{ margin: '8px 0 0' }}>To play ({toPlay.length})</h2>
      {list.isLoading && <div className="dim">Loading…</div>}
      {!list.isLoading && toPlay.length === 0 && <div className="card card-pad dim">No matches waiting for a score.</div>}
      {toPlay.map((m) => (
        <MatchCard key={m.id} m={m} open={open === m.id} onToggle={() => setOpen(open === m.id ? null : m.id)} />
      ))}
      {entered.length > 0 && (
        <>
          <h2 style={{ margin: '8px 0 0' }}>Waiting for staff ({entered.length})</h2>
          {entered.map((m) => (
            <MatchCard key={m.id} m={m} open={open === m.id} onToggle={() => setOpen(open === m.id ? null : m.id)} />
          ))}
        </>
      )}
    </>
  );
}

function MatchCard({ m, open, onToggle }: { m: KeeperMatch; open: boolean; onToggle(): void }) {
  const done = m.status === 'completed';
  const where = m.tournamentName
    ? `${m.tournamentName} · ${m.stage === 'third_place' ? '3rd place' : m.stage === 'knockout' ? 'Knockout' : m.groupName ? `Group ${m.groupName}` : 'League'}`
    : 'Friendly';
  return (
    <div className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <button type="button" onClick={onToggle} style={{ all: 'unset', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 4 }}>
        <span className="dim" style={{ fontSize: 12 }}>
          #{m.number} · {m.game?.name ?? ''} · {where}
          {m.status === 'pending_confirmation' ? ' · a player reported a score' : ''}
        </span>
        <span style={{ display: 'flex', gap: 8, alignItems: 'center', fontWeight: 700 }}>
          <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>{m.home?.name}</span>
          <span className="num" style={{ fontSize: 18 }}>
            {done ? (m.walkover ? 'W/O' : `${m.homeScore} – ${m.awayScore}`) : 'vs'}
          </span>
          <span style={{ flex: 1, minWidth: 0, textAlign: 'right', overflow: 'hidden', textOverflow: 'ellipsis' }}>{m.away?.name}</span>
        </span>
      </button>
      {open && <ScoreForm m={m} onDone={onToggle} />}
    </div>
  );
}

function ScoreForm({ m, onDone }: { m: KeeperMatch; onDone(): void }) {
  const qc = useQueryClient();
  const [hs, setHs] = useState(m.homeScore != null ? String(m.homeScore) : '');
  const [as, setAs] = useState(m.awayScore != null ? String(m.awayScore) : '');
  const [hp, setHp] = useState(m.homePens != null ? String(m.homePens) : '');
  const [ap, setAp] = useState(m.awayPens != null ? String(m.awayPens) : '');
  const send = useMutation({
    mutationFn: (body: unknown) => papi('PUT', `/api/portal/score-keeper/matches/${m.id}/result`, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['portal'] });
      onDone();
    },
  });
  const level = hs !== '' && hs === as;
  const allowDraws = m.game?.allowDraws ?? true;
  const valid = hs !== '' && as !== '' && (!level || (m.knockout ? hp !== '' && ap !== '' && hp !== ap : allowDraws));
  const digits = (fn: (v: string) => void) => (e: any) => fn(e.target.value.replace(/\D/g, '').slice(0, 3));
  const big = { fontSize: 22, height: 50, textAlign: 'center' as const };
  return (
    <>
      <ErrorBox error={send.error} />
      {/* Two columns even on phones: home score left, away score right. */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <Field label={m.home?.name ?? 'Home'}>
          <input className="input num" inputMode="numeric" value={hs} onChange={digits(setHs)} style={big} />
        </Field>
        <Field label={m.away?.name ?? 'Away'}>
          <input className="input num" inputMode="numeric" value={as} onChange={digits(setAs)} style={big} />
        </Field>
        {m.knockout && level && (
          <>
            <Field label="Penalties">
              <input className="input num" inputMode="numeric" value={hp} onChange={digits(setHp)} />
            </Field>
            <Field label="Penalties">
              <input className="input num" inputMode="numeric" value={ap} onChange={digits(setAp)} />
            </Field>
          </>
        )}
      </div>
      {level && !m.knockout && !allowDraws && <div className="dim" style={{ fontSize: 12 }}>This game has no draws — enter the deciding score.</div>}
      {m.knockout && level && <div className="dim" style={{ fontSize: 12 }}>A knockout match needs a winner — enter the penalty shoot-out.</div>}
      <button
        className="btn btn-primary"
        disabled={!valid || send.isPending}
        onClick={() =>
          send.mutate({ homeScore: Number(hs), awayScore: Number(as), ...(m.knockout && level ? { homePens: Number(hp), awayPens: Number(ap) } : {}) })
        }
      >
        Save score
      </button>
      {m.tournamentName && m.home && m.away && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <span className="dim" style={{ fontSize: 12 }}>Not played (no-show)?</span>
          {[m.home, m.away].map((p) => (
            <button
              key={p.id}
              className="btn btn-sm"
              disabled={send.isPending}
              onClick={() => window.confirm(`${p.name} goes through without playing (walkover)?`) && send.mutate({ walkoverWinnerId: p.id })}
            >
              {p.name} goes through
            </button>
          ))}
        </div>
      )}
    </>
  );
}
