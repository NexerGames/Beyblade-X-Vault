import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, ChevronDown, ChevronRight, ExternalLink, FlaskConical, Info, MapPin, RefreshCw, Search, Trophy, Users, Wrench, XCircle } from 'lucide-react';
import { call } from '../lib/api';
import { useData, useDebounced, useLocalState } from '../lib/hooks';
import { fmtDate, fmtRelative } from '../lib/format';
import { Alert, Empty, Loading, Spinner, Tabs, VaultImg, useErrorHandler, useToast } from '../components/ui';

import { t as tr } from '../i18n';
import { MountComboModal, type MountableCombo } from '../components/MountCombo';

type Period = '30d' | '90d' | 'all';
type Combo = Awaited<ReturnType<typeof call<'meta.combos'>>>[number];
type ResolvedParts = Combo['parts'];

const PERIOD_LABEL: Record<Period, string> = { '30d': tr("Últimos 30 días"), '90d': tr("Últimos 90 días"), all: tr("Histórico") };
const TYPE_LABEL: Record<string, string> = { attack: tr("Ataque"), defense: tr("Defensa"), stamina: tr("Resistencia"), balance: tr("Equilibrio") };
const TIERS = ['X', 'S', 'A', 'B', 'C', 'D'];
const pct = (v: number | null | undefined) => (v === null || v === undefined ? '—' : `${(v * 100).toFixed(1).replace('.', ',')}%`);

export function TierBadge({ tier }: { tier: string | null }) {
  if (!tier) return <span className="tier tier-none">—</span>;
  return <span className={`tier tier-${tier.toLowerCase()}`}>{tier}</span>;
}

/** Enlace a la ficha de una pieza (imagen, descripción, packs que la incluyen, unidades que tienes). */
function PartLink({ p, children }: { p: ResolvedParts[number]; children: React.ReactNode }) {
  const navigate = useNavigate();
  if (!p.partId) return <>{children}</>;
  return (
    <button
      type="button"
      className="part-link"
      title={tr("Ver {0}: dónde conseguirla y unidades que tienes", p.name)}
      onClick={(e) => {
        e.stopPropagation();
        navigate(`/catalogo/pieza/${p.partId}`);
      }}
    >
      {children}
    </button>
  );
}

function Availability({ a, missing, parts }: { a: string; missing: string[]; parts: ResolvedParts }) {
  if (a === 'ready')
    return (
      <span className="badge ok" title={tr("Tienes todas las piezas libres ahora mismo")}>
        <CheckCircle2 size={12} /> {tr("Puedes montarlo ya")}
      </span>
    );
  if (a === 'owned') {
    const busy = parts.filter((p) => p.free === 0);
    return (
      <span className="badge warn" title={tr("Tienes todas las piezas, pero alguna está montada o reservada. Pulsa una pieza para ver dónde está.")}>
        {tr("En uso:")}{' '}
        {busy.map((p, i) => (
          <React.Fragment key={p.slot}>
            {i > 0 && ', '}
            <PartLink p={p}>{p.name}</PartLink>
          </React.Fragment>
        ))}
      </span>
    );
  }
  const miss = parts.filter((p) => missing.includes(p.name));
  return (
    <span className="badge danger" title={tr("Pulsa una pieza para ver en qué packs se consigue")}>
      <XCircle size={12} /> {tr("Te falta:")}{' '}
      {miss.map((p, i) => (
        <React.Fragment key={p.slot}>
          {i > 0 && ', '}
          <PartLink p={p}>{p.name}</PartLink>
        </React.Fragment>
      ))}
    </span>
  );
}

/** Botón "Montar": sólo si tienes todas las piezas. */
function MountButton({ combo, availability, onMount }: { combo: MountableCombo; availability: string; onMount: (c: MountableCombo) => void }) {
  if (availability === 'missing' || combo.parts.some((p) => !p.partId)) return null;
  return (
    <button
      className="btn sm primary"
      onClick={(e) => {
        e.stopPropagation();
        onMount(combo);
      }}
      title={tr("Montar esta combinación en uno de tus Beyblades (elige de dónde sale cada pieza)")}
    >
      <Wrench size={13} /> {tr("Montar")}
    </button>
  );
}

function PartChips({ parts }: { parts: ResolvedParts }) {
  return (
    <div className="config-row">
      {parts.map((p) => (
        <PartLink key={p.slot} p={p}>
          <span className={`chip chip-click ${p.owned ? '' : 'chip-missing'}`} title={tr("{0}{1} · {2} · pulsa para ver dónde conseguirla", tr(p.slotLabel), p.nameHasbro ? ' · Hasbro: ' + p.nameHasbro : '', p.owned ? tr('Tienes {0} ({1} libres)', p.owned, p.free) : tr('No la tienes'))}>
            <span className="chip-img">
              <VaultImg imageId={p.imageId} url={p.imageUrl} thumb icon={<span />} />
            </span>
            {p.name}
            {p.shortName && <span className="k">{p.shortName}</span>}
          </span>
        </PartLink>
      ))}
    </div>
  );
}

export function CompetitivePage() {
  const [tab, setTab] = useLocalState<'combos' | 'blades' | 'tournaments' | 'help'>('metaTab', 'combos');
  const [period, setPeriod] = useLocalState<Period>('metaPeriod', '90d');
  const [updating, setUpdating] = useState(false);
  const { data: status } = useData(() => call('meta.status'), []);
  const toast = useToast();
  const onError = useErrorHandler();
  const scope = status?.periods.find((p) => p.period === period)?.scope;

  const update = async () => {
    setUpdating(true);
    try {
      const r = await call('meta.update');
      toast('ok', tr("Datos competitivos actualizados: {0} combinaciones y {1} torneos recientes{2}", r.combos, r.tournaments, r.failures.length ? ` (${r.failures.length} consultas fallidas)` : ''));
    } catch (e) {
      onError(e);
    } finally {
      setUpdating(false);
    }
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>{tr("Competitivo")}</h1>
          <div className="subtitle">
            {tr("Lo que gana en los torneos y si tú puedes montarlo")}
            {status?.lastUpdate ? tr(" · datos de {0}", fmtRelative(status.lastUpdate)) : ''}
          </div>
        </div>
        <div className="actions">
          <div className="btn-group">
            {(Object.keys(PERIOD_LABEL) as Period[]).map((p) => (
              <button key={p} className={`btn ${period === p ? 'active' : ''}`} onClick={() => setPeriod(p)}>
                {tr(PERIOD_LABEL[p])}
              </button>
            ))}
          </div>
          <button className="btn primary" onClick={update} disabled={updating}>
            {updating ? <Spinner /> : <RefreshCw size={15} />} {updating ? tr("Actualizando…") : tr("Actualizar datos")}
          </button>
        </div>
      </div>

      <div className="meta-strip">
        <Trophy size={18} />
        <div>
          {scope ? (
            <>
              <b>{scope.tournaments?.toLocaleString(document.documentElement.lang)}</b> {tr("torneos ·")} <b>{scope.entries?.toLocaleString(document.documentElement.lang)}</b> {tr("mazos en el top 3 ·")} {PERIOD_LABEL[period].toLowerCase()}
              {scope.lastDate ? tr(" · último resultado {0}", fmtDate(scope.lastDate)) : ''}
            </>
          ) : (
            tr("Sin datos para este periodo todavía.")
          )}
          <div className="small muted">
            {tr("Torneos de la World Beyblade Organization (WBO) recopilados por")}{' '}
            <a href="https://beywatch.gg" onClick={(e) => (e.preventDefault(), call('shell.openExternal', 'https://beywatch.gg'))}>
              {tr("BEYWATCH.GG")}
            </a>
            {tr(". Es el circuito competitivo organizado por la comunidad; Takara Tomy y Hasbro no publican resultados de sus torneos en un formato consultable.")}
          </div>
        </div>
      </div>

      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          { key: 'combos', label: tr("Combinaciones") },
          { key: 'blades', label: tr("Blades (tier list)") },
          { key: 'tournaments', label: tr("Torneos recientes"), count: status?.tournaments },
          { key: 'help', label: tr("¿Qué significa cada dato?") },
        ]}
      />
      {tab === 'combos' && <CombosTab period={period} />}
      {tab === 'blades' && <BladesTab period={period} />}
      {tab === 'tournaments' && <TournamentsTab />}
      {tab === 'help' && <HelpTab />}
    </div>
  );
}

function CombosTab({ period }: { period: Period }) {
  const [q, setQ] = useState('');
  const dq = useDebounced(q, 150);
  const [tier, setTier] = useState('');
  const [type, setType] = useState('');
  const [avail, setAvail] = useState('');
  const [minCuts, setMinCuts] = useState(5);
  const [sort, setSort] = useState<'rank' | 'topCuts' | 'firstRate' | 'usage'>('rank');
  const navigate = useNavigate();
  const onError = useErrorHandler();
  const toast = useToast();
  const { data, loading } = useData(
    () => call('meta.combos', { period, search: dq || undefined, tier: tier || undefined, type: type || undefined, availability: (avail || undefined) as any, minTopCuts: minCuts || undefined, sort, limit: 300 }),
    [period, dq, tier, type, avail, minCuts, sort],
  );
  const [mount, setMount] = useState<MountableCombo | null>(null);
  const create = async (key: string) => {
    try {
      const id = await call('meta.createBuild', period, key);
      toast('ok', tr("Build teórica creada en el Build Lab"));
      navigate(`/builds/${id}`);
    } catch (e) {
      onError(e);
    }
  };
  return (
    <>
      <div className="toolbar">
        <div className="input-icon" style={{ flex: 1, maxWidth: 320 }}>
          <Search size={15} />
          <input className="input" placeholder={tr("Blade, ratchet, bit (Hexa, 1-60, LR…)")} value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select className="input" value={avail} onChange={(e) => setAvail(e.target.value)}>
          <option value="">{tr("Todas")}</option>
          <option value="ready">{tr("Puedo montarlas ya")}</option>
          <option value="buildable">{tr("Tengo las piezas")}</option>
          <option value="missing">{tr("Me falta alguna pieza")}</option>
        </select>
        <select className="input" value={tier} onChange={(e) => setTier(e.target.value)}>
          <option value="">{tr("Cualquier tier")}</option>
          {TIERS.map((t) => (
            <option key={t} value={t}>
              {tr("Tier")} {t}
            </option>
          ))}
        </select>
        <select className="input" value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">{tr("Cualquier tipo")}</option>
          {Object.entries(TYPE_LABEL).map(([k, v]) => (
            <option key={k} value={k}>
              {tr(v)}
            </option>
          ))}
        </select>
        <select className="input" value={minCuts} onChange={(e) => setMinCuts(Number(e.target.value))} title={tr("Muestra mínima")}>
          <option value={0}>{tr("Cualquier muestra")}</option>
          <option value={5}>{tr("≥ 5 top cuts")}</option>
          <option value={20}>{tr("≥ 20 top cuts")}</option>
          <option value={50}>{tr("≥ 50 top cuts")}</option>
        </select>
        <select className="input" value={sort} onChange={(e) => setSort(e.target.value as any)}>
          <option value="rank">{tr("Orden de la tier list")}</option>
          <option value="topCuts">{tr("Más top cuts")}</option>
          <option value="firstRate">{tr("Mayor % de 1.º puesto")}</option>
          <option value="usage">{tr("Más usadas")}</option>
        </select>
      </div>
      {loading && !data ? (
        <Loading />
      ) : !data?.length ? (
        <Empty icon={<Trophy size={24} />} title={tr("No hay combinaciones con estos filtros")}>
          {tr("Prueba otro periodo o quita filtros. Si no hay datos, pulsa “Actualizar datos”.")}
        </Empty>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>#</th>
                <th>{tr("Tier")}</th>
                <th>{tr("Combinación")}</th>
                <th>{tr("Tipo")}</th>
                <th title={tr("Veces que la combinación quedó entre los 3 primeros")}>{tr("Top cuts")}</th>
                <th title={tr("Veces que ganó el torneo")}>{tr("Victorias")}</th>
                <th title={tr("De sus top cuts, cuántos fueron 1.º puesto (referencia: 33%)")}>{tr("% de 1.º")}</th>
                <th title={tr("Porcentaje de mazos del top 3 que la usan")}>{tr("Uso")}</th>
                <th>{tr("¿La puedo montar?")}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {data.map((c) => (
                <tr key={c.key}>
                  <td className="muted">{c.rank}</td>
                  <td>
                    <TierBadge tier={c.tier} />
                  </td>
                  <td>
                    <div style={{ fontWeight: 800, fontStyle: 'italic', marginBottom: 6 }}>{c.displayName}</div>
                    <PartChips parts={c.parts} />
                  </td>
                  <td>{c.bladeType ? <span className={`type-pill type-${c.bladeType}`}>{TYPE_LABEL[c.bladeType] ?? c.bladeType}</span> : '—'}</td>
                  <td>
                    <b>{c.topCuts}</b>
                  </td>
                  <td>{c.wins}</td>
                  <td style={{ minWidth: 110 }}>
                    <div className="mini-bar">
                      <div style={{ width: `${Math.min(100, (c.firstRate ?? 0) * 100 * 1.6)}%` }} />
                    </div>
                    <span className="small">{pct(c.firstRate)}</span>
                  </td>
                  <td>{pct(c.usage)}</td>
                  <td>
                    <Availability a={c.availability} missing={c.missing} parts={c.parts} />
                  </td>
                  <td>
                    <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                      <MountButton combo={c} availability={c.availability} onMount={setMount} />
                      <button className="btn sm" onClick={() => create(c.key)} title={tr("Crear una build teórica con esta combinación")}>
                        <FlaskConical size={13} /> {tr("Build")}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {mount && <MountComboModal combo={mount} onClose={() => setMount(null)} />}
    </>
  );
}

function BladesTab({ period }: { period: Period }) {
  const { data, loading } = useData(() => call('meta.blades', period), [period]);
  const [onlyOwned, setOnlyOwned] = useState(false);
  const [showUntiered, setShowUntiered] = useState(false);
  const [mount, setMount] = useState<MountableCombo | null>(null);
  const navigate = useNavigate();
  if (loading && !data) return <Loading />;
  if (!data?.length) return <Empty title={tr("Sin datos de Blades para este periodo")} />;
  const list = data.filter((b) => b.topCuts > 0 && (!onlyOwned || b.owned > 0));
  // Blades que llegan al top 3 pero sin volumen suficiente para que BEYWATCH.GG les asigne tier.
  const untiered = list.filter((b) => !b.tier || !TIERS.includes(b.tier)).sort((a, b) => b.topCuts - a.topCuts || b.wins - a.wins);
  const minTiered = Math.min(...list.filter((b) => b.tier && TIERS.includes(b.tier)).map((b) => b.topCuts));
  const card = (b: (typeof list)[number]) => (
    <div key={b.key} className="tier-card" onClick={() => b.partId && navigate(`/catalogo/pieza/${b.partId}`)}>
      <div className="tier-card-img">
        <VaultImg imageId={b.imageId} url={b.imageUrl} thumb alt={b.name} />
      </div>
      <div className="tier-card-body">
        <div className="row" style={{ gap: 6 }}>
          <b className="ellipsis">{b.name}</b>
          {b.owned > 0 ? <span className="badge ok">×{b.owned}</span> : <span className="badge">{tr("No la tienes")}</span>}
        </div>
        {b.nameHasbro && <div className="small muted">{tr("Hasbro:")} {b.nameHasbro}</div>}
        <div className="small">
          {b.topCuts} {tr("top cuts ·")} {b.wins} {tr("victorias ·")} <b>{pct(b.firstRate)}</b> {tr("de 1.º · uso")} {pct(b.usage)}
        </div>
        {b.bestCombo && (
          <div className="small" style={{ marginTop: 4 }}>
            <span className="muted">{tr("Mejor combo:")}</span> <b>{b.bestCombo.displayName}</b>{' '}
            <Availability a={b.bestCombo.availability} missing={b.bestCombo.missing} parts={b.bestCombo.parts} />{' '}
            <MountButton combo={{ ...b.bestCombo, bladeType: b.type }} availability={b.bestCombo.availability} onMount={setMount} />
          </div>
        )}
      </div>
    </div>
  );
  return (
    <>
      <div className="toolbar">
        <label className="check">
          <input type="checkbox" checked={onlyOwned} onChange={(e) => setOnlyOwned(e.target.checked)} /> {tr("Sólo los Blades que tengo")}
        </label>
      </div>
      {TIERS.map((tier) => {
        const items = list.filter((b) => b.tier === tier);
        if (!items.length) return null;
        return (
          <div key={tier} className="tier-row">
            <div className={`tier-label tier-${tier.toLowerCase()}`}>{tier}</div>
            <div className="tier-items">
              {items.map(card)}
            </div>
          </div>
        );
      })}
      {untiered.length > 0 && (
        <div className="tier-untiered">
          <div className="row" style={{ gap: 12, alignItems: 'center', marginBottom: 10 }}>
            <span className="tier tier-none">?</span>
            <div style={{ flex: 1 }}>
              <b>{tr("Sin tier · pocos datos")}</b> <span className="muted small">({untiered.length})</span>
              <div className="small muted">
                {Number.isFinite(minTiered)
                  ? tr("Han llegado al top 3, pero con pocos resultados para valorarlos con fiabilidad (en este periodo, el Blade con tier que menos tiene suma {0} top cuts). No significa que sean malos: pueden ser nuevos o jugarse poco.", minTiered)
                  : tr("Han llegado al top 3, pero con pocos resultados para valorarlos con fiabilidad. No significa que sean malos: pueden ser nuevos o jugarse poco.")}
              </div>
            </div>
            <button className="btn sm" onClick={() => setShowUntiered(!showUntiered)}>
              {showUntiered ? tr("Ocultar") : tr("Mostrar")}
            </button>
          </div>
          {showUntiered && <div className="tier-items">{untiered.map(card)}</div>}
        </div>
      )}
      {mount && <MountComboModal combo={mount} onClose={() => setMount(null)} />}
    </>
  );
}

const REGION: Record<string, string> = { na: tr("Norteamérica"), eu: tr("Europa"), asia: tr("Asia"), oce: tr("Oceanía"), sa: tr("Sudamérica"), latam: tr("Latinoamérica"), mena: tr("Oriente Medio"), africa: tr("África") };

function TournamentsTab() {
  const [q, setQ] = useState('');
  const dq = useDebounced(q, 200);
  const { data, loading } = useData(() => call('meta.tournaments', { search: dq || undefined, limit: 300 }), [dq]);
  const [open, setOpen] = useState<string | null>(null);
  return (
    <>
      <div className="toolbar">
        <div className="input-icon" style={{ flex: 1, maxWidth: 380 }}>
          <Search size={15} />
          <input className="input" placeholder={tr("Torneo, país, ciudad o pieza ganadora…")} value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>
      {loading && !data ? (
        <Loading />
      ) : !data?.length ? (
        <Empty title={tr("Sin torneos guardados")} />
      ) : (
        <div className="stack" style={{ gap: 10 }}>
          {data.map((t) => (
            <div key={t.id} className="card tourney">
              <div className="tourney-head" onClick={() => setOpen(open === t.id ? null : t.id)}>
                {open === t.id ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                <div className="tourney-date">{fmtDate(t.date)}</div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="ellipsis" style={{ fontWeight: 800, fontStyle: 'italic' }}>
                    {t.name}
                  </div>
                  <div className="small muted row" style={{ gap: 10 }}>
                    <span>
                      <MapPin size={11} /> {[t.city, t.country].filter(Boolean).join(', ') || REGION[t.region ?? ''] || '—'}
                    </span>
                    {t.playerCount ? (
                      <span>
                        <Users size={11} /> {t.playerCount} {tr("jugadores")}
                      </span>
                    ) : null}
                    {t.format && <span>{t.format}</span>}
                  </div>
                </div>
                <div className="tourney-winner">
                  <Trophy size={14} color="var(--gold)" />
                  {t.winner.map((c) => c.displayName).join(' · ') || '—'}
                </div>
              </div>
              {open === t.id && <TournamentDetail id={t.id} />}
            </div>
          ))}
        </div>
      )}
    </>
  );
}

function TournamentDetail({ id }: { id: string }) {
  const { data, loading } = useData(() => call('meta.tournament', id), [id]);
  const [mount, setMount] = useState<MountableCombo | null>(null);
  if (loading && !data) return <div style={{ padding: 14 }}><Loading /></div>;
  if (!data) return null;
  const rows = data.top ?? [{ placement: 1, player: null, combos: data.winner }];
  const medal = ['', '🥇', '🥈', '🥉'];
  return (
    <div className="tourney-body">
      {data.detailError && <Alert kind="warn">{data.detailError}</Alert>}
      {rows.map((e) => (
        <div key={e.placement} className="placement">
          <div className="placement-pos">
            {medal[e.placement] ?? `${e.placement}.º`} <span className="small muted">{e.player ?? ''}</span>
          </div>
          <div className="stack" style={{ gap: 8 }}>
            {e.combos.map((c, i) => (
              <div key={i} className="row" style={{ gap: 10 }}>
                <b style={{ minWidth: 200, fontStyle: 'italic' }}>{c.displayName}</b>
                <PartChips parts={c.parts} />
                <Availability a={c.availability} missing={c.missing} parts={c.parts} />
                <MountButton combo={c} availability={c.availability} onMount={setMount} />
              </div>
            ))}
          </div>
        </div>
      ))}
      {data.sourceUrl && (
        <a href={data.sourceUrl} onClick={(ev) => (ev.preventDefault(), call('shell.openExternal', data.sourceUrl!))} className="small">
          <ExternalLink size={11} /> {tr("Ver el resultado original en la WBO")}
        </a>
      )}
      {mount && <MountComboModal combo={mount} onClose={() => setMount(null)} />}
    </div>
  );
}

function HelpTab() {
  const items: [string, string][] = [
    [tr("Top cuts"), tr("Número de veces que un mazo con esa combinación quedó entre los 3 primeros de un torneo. Es el tamaño de la muestra: con pocos top cuts, los porcentajes son poco fiables.")],
    [tr("Victorias"), tr("Número de torneos ganados (1.º puesto) por mazos que incluían la combinación.")],
    [tr("% de 1.º"), tr("De todas sus apariciones en el top 3, qué parte fueron primer puesto. Como 1 de cada 3 mazos del top 3 es el ganador, la referencia neutra es ~33%: por encima, convierte mejor que la media.")],
    [tr("Uso"), tr("Porcentaje de todos los mazos del top 3 que incluían la combinación o el Blade. Indica lo popular que es entre los que llegan arriba.")],
    [tr("Tier"), tr("Resumen que combina % de 1.º, uso y top cuts, dando más peso a los resultados recientes. X es lo más fuerte; después S, A, B, C y D.")],
    [tr("¿La puedo montar?"), tr("“Puedes montarlo ya” = tienes todas las piezas libres. “Tienes las piezas (en uso)” = las tienes, pero alguna está montada en otro Beyblade o reservada por una build. “Te falta” = no tienes esa pieza en el inventario.")],
    [tr("Limitaciones"), tr("Los torneos sólo publican el top 3, no el resto de participantes, así que estas cifras comparan piezas que han llegado arriba, no todas las que se juegan. Los formatos y reglas varían entre torneos.")],
  ];
  return (
    <div className="panel">
      <div className="stack">
        {items.map(([k, v]) => (
          <div key={k} className="row nowrap" style={{ alignItems: 'flex-start' }}>
            <Info size={16} color="var(--accent)" style={{ flex: 'none', marginTop: 2 }} />
            <div>
              <b>{k}.</b> {v}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
