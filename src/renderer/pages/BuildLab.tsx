import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, Columns3, Copy, FlaskConical, Lock, Pencil, Plus, Search, Share2, Swords, Trash2, Trophy, Unlock, Wrench, Undo2 } from 'lucide-react';
import { ApiError, call } from '../lib/api';
import { useData, useDebounced } from '../lib/hooks';
import { fmtDate, todayIso } from '../lib/format';
import { Alert, Empty, FavButton, Field, Loading, Modal, TagInput, VaultImg, useConfirm, useErrorHandler, useToast } from '../components/ui';
import { ExplodedView } from '../components/Exploded';
import { ShareBuildModal } from '../components/ShareCard';
import { LayoutSelect, PartPicker, PiecePicker, layoutSlots } from '../components/pickers';
import { FINISH_LABEL, KIND_LABEL, STRATEGIES, STRATEGY_LABEL, layoutForSlots, type Slot } from '../../shared/constants';

import { t as tr } from '../i18n';
import { DisassembleModal } from '../components/DisassembleModal';

type Build = Awaited<ReturnType<typeof call<'builds.get'>>>;

const STAT_LABEL: Record<string, string> = { attack: tr("Ataque"), defense: tr("Defensa"), stamina: tr("Resistencia"), dash: tr("Dash"), burst: tr("Burst"), height: tr("Altura") };

export function BuildLab() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const dq = useDebounced(q, 150);
  const [f, setF] = useState<{ strategy?: string; mode?: string; favorite?: boolean; sort?: 'name' | 'date' | 'winrate' }>({});
  const { data: builds, loading } = useData(() => call('builds.list', { ...f, search: dq || undefined }), [JSON.stringify(f), dq]);
  const { data: shared } = useData(() => call('builds.shared'), []);
  const [editor, setEditor] = useState<number | 'new' | null>(params.get('nueva') ? 'new' : null);
  const [compare, setCompare] = useState<number[]>([]);
  const [showCompare, setShowCompare] = useState(false);
  const onError = useErrorHandler();
  useEffect(() => {
    if (params.get('nueva')) setEditor('new');
  }, [params]);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>{tr("Build Lab")}</h1>
          <div className="subtitle">{tr("Configuraciones competitivas. Las teóricas no bloquean piezas; las activas reservan unidades concretas.")}</div>
        </div>
        <div className="actions">
          <button className="btn" disabled={compare.length < 2} onClick={() => setShowCompare(true)}>
            <Columns3 size={15} /> {tr("Comparar (")}{compare.length})
          </button>
          <button className="btn primary" onClick={() => setEditor('new')} title={tr("Ctrl+B")}>
            <Plus size={16} /> {tr("Nueva build")}
          </button>
        </div>
      </div>
      <div className="toolbar">
        <div className="input-icon" style={{ flex: 1, maxWidth: 380 }}>
          <Search size={15} />
          <input className="input" placeholder={tr("Buscar por nombre o pieza…")} value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select className="input" value={f.strategy ?? ''} onChange={(e) => setF({ ...f, strategy: e.target.value || undefined })}>
          <option value="">{tr("Todas las estrategias")}</option>
          {STRATEGIES.map((s) => (
            <option key={s} value={s}>
              {tr(STRATEGY_LABEL[s])}
            </option>
          ))}
        </select>
        <select className="input" value={f.mode ?? ''} onChange={(e) => setF({ ...f, mode: e.target.value || undefined })}>
          <option value="">{tr("Teóricas y activas")}</option>
          <option value="theoretical">{tr("Teóricas")}</option>
          <option value="active">{tr("Activas")}</option>
        </select>
        <select className="input" value={f.sort ?? 'date'} onChange={(e) => setF({ ...f, sort: e.target.value as any })}>
          <option value="date">{tr("Recientes")}</option>
          <option value="name">{tr("Nombre")}</option>
          <option value="winrate">{tr("% de victorias")}</option>
        </select>
        <label className="check">
          <input type="checkbox" checked={!!f.favorite} onChange={(e) => setF({ ...f, favorite: e.target.checked || undefined })} /> {tr("Favoritas")}
        </label>
      </div>
      {shared && shared.some((s) => s.shortage) && (
        <div style={{ marginBottom: 14 }}>
          <Alert kind="warn">
            <b>{tr("Piezas compartidas entre builds:")}</b>{' '}
            {shared
              .filter((s) => s.shortage)
              .map((s) => tr("{0} (en {1} builds, tienes {2})", s.name, s.builds, s.owned))
              .join(' · ')}
            {tr(". No podrás montarlas todas a la vez.")}
          </Alert>
        </div>
      )}
      {loading && !builds ? (
        <Loading />
      ) : !builds?.length ? (
        <Empty icon={<FlaskConical size={24} />} title={tr("Todavía no hay builds")} action={<button className="btn primary" onClick={() => setEditor('new')}>{tr("Crear build")}</button>}>
          {tr("Combina Blade + Ratchet + Bit para guardar tus configuraciones competitivas.")}
        </Empty>
      ) : (
        <div className="bey-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))' }}>
          {builds.map((b) => (
            <div key={b.id} className="card" style={{ padding: 14, cursor: 'pointer' }} onClick={() => navigate(`/builds/${b.id}`)}>
              <div className="row nowrap">
                <input type="checkbox" title={tr("Seleccionar para comparar")} checked={compare.includes(b.id)} onClick={(e) => e.stopPropagation()} onChange={(e) => setCompare(e.target.checked ? [...compare, b.id].slice(-3) : compare.filter((x) => x !== b.id))} />
                <b className="ellipsis" style={{ flex: 1 }}>
                  {b.name}
                </b>
                <FavButton value={b.favorite} onChange={(v) => call('builds.setFavorite', b.id, v).catch(onError)} />
              </div>
              <div className="row" style={{ gap: 6, margin: '8px 0' }}>
                <span className={`badge ${b.mode === 'active' ? 'reserved' : 'accent'}`}>{b.mode === 'active' ? <><Lock size={11} /> {tr("Activa")}</> : tr("Teórica")}</span>
                <span className="badge">{tr(STRATEGY_LABEL[b.strategy as keyof typeof STRATEGY_LABEL])}</span>
                {!b.buildable && <span className="badge danger">{tr("Te faltan piezas")}</span>}
                {b.record.total > 0 && (
                  <span className="badge ok">
                    <Trophy size={11} /> {Math.round((b.record.winRate ?? 0) * 100)}% ({b.record.wins}-{b.record.losses}
                    {b.record.draws ? `-${b.record.draws}` : ''})
                  </span>
                )}
              </div>
              <div className="row nowrap" style={{ gap: 8 }}>
                {b.components.map((c) => (
                  <div key={c.slot} style={{ flex: 1, minWidth: 0, textAlign: 'center' }}>
                    <div className="thumb" style={{ width: '100%', height: 64 }}>
                      <VaultImg imageId={c.imageId} url={c.imageUrl} thumb icon={<span />} />
                    </div>
                    <div className="small ellipsis" style={{ marginTop: 4, fontWeight: 600 }}>
                      {c.partName}
                    </div>
                    <div className="small muted">{c.ownedCount ? tr("{0}/{1} libres", c.freeCount, c.ownedCount) : tr("no la tienes")}</div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
      {editor && (
        <BuildEditor
          id={editor === 'new' ? null : editor}
          onClose={(newId) => {
            setEditor(null);
            if (params.get('nueva')) setParams({});
            if (newId) navigate(`/builds/${newId}`);
          }}
        />
      )}
      {showCompare && <CompareModal ids={compare} onClose={() => setShowCompare(false)} />}
    </div>
  );
}

export function BuildEditor({ id, onClose }: { id: number | null; onClose: (newId?: number) => void }) {
  const { data: existing } = useData(() => (id ? call('builds.get', id) : Promise.resolve(null)), [id]);
  const [f, setF] = useState({ name: '', description: '', notes: '', strategy: 'balance', mode: 'theoretical' as 'theoretical' | 'active', favorite: false, layout: 'basic' });
  const [parts, setParts] = useState<Partial<Record<Slot, number | null>>>({});
  const [pieces, setPieces] = useState<Partial<Record<Slot, number | null>>>({});
  const [busy, setBusy] = useState(false);
  const onError = useErrorHandler();
  const toast = useToast();
  useEffect(() => {
    if (!existing) return;
    setF({ name: existing.name, description: existing.description ?? '', notes: existing.notes ?? '', strategy: existing.strategy, mode: existing.mode, favorite: existing.favorite, layout: layoutForSlots(existing.components.map((c) => c.slot)) });
    setParts(Object.fromEntries(existing.components.map((c) => [c.slot, c.partId])));
    setPieces(Object.fromEntries(existing.components.map((c) => [c.slot, c.pieceId])));
  }, [existing]);
  const slots = layoutSlots(f.layout);
  const save = async () => {
    setBusy(true);
    try {
      const input = {
        ...f,
        components: Object.fromEntries(slots.filter((s) => parts[s]).map((s) => [s, { partId: parts[s]!, pieceId: f.mode === 'active' ? pieces[s] ?? null : null }])),
      };
      if (id) {
        await call('builds.update', id, input);
        toast('ok', tr("Build guardada"));
        onClose();
      } else {
        const nid = await call('builds.create', input);
        toast('ok', f.mode === 'active' ? tr("Build activa creada: piezas reservadas") : tr("Build teórica creada"));
        onClose(nid);
      }
    } catch (e) {
      onError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      title={id ? tr("Editar build") : tr("Nueva build")}
      icon={<FlaskConical size={18} color="var(--accent)" />}
      size="lg"
      onClose={() => onClose()}
      footer={
        <>
          <button className="btn" onClick={() => onClose()}>
            {tr("Cancelar")}
          </button>
          <button className="btn primary" disabled={busy || !f.name.trim() || !slots.some((s) => parts[s])} onClick={save}>
            {tr("Guardar build")}
          </button>
        </>
      }
    >
      <div className="stack">
        <div className="form-grid">
          <Field label={tr("Nombre personalizado")}>
            <input className="input" autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder={tr("Wizard Rod Balance")} />
          </Field>
          <Field label={tr("Estrategia")}>
            <select className="input" value={f.strategy} onChange={(e) => setF({ ...f, strategy: e.target.value })}>
              {STRATEGIES.map((s) => (
                <option key={s} value={s}>
                  {tr(STRATEGY_LABEL[s])}
                </option>
              ))}
            </select>
          </Field>
          <Field label={tr("Modo")}>
            <div className="btn-group">
              <button className={`btn ${f.mode === 'theoretical' ? 'active' : ''}`} onClick={() => setF({ ...f, mode: 'theoretical' })}>
                <Unlock size={14} /> {tr("Teórica (planificación)")}
              </button>
              <button className={`btn ${f.mode === 'active' ? 'active' : ''}`} onClick={() => setF({ ...f, mode: 'active' })}>
                <Lock size={14} /> {tr("Activa (reserva piezas)")}
              </button>
            </div>
          </Field>
          <Field label={tr("Estructura")}>
            <LayoutSelect value={f.layout} onChange={(l) => setF({ ...f, layout: l })} />
          </Field>
        </div>
        <div className="slots">
          {slots.map((s) => (
            <div key={s} className="slot" style={{ gridTemplateColumns: f.mode === 'active' ? '140px 1fr 1fr' : '140px 1fr' }}>
              <span className="slot-kind">{tr(KIND_LABEL[s])}</span>
              <PartPicker kind={s} value={parts[s] ?? null} onChange={(pid) => (setParts({ ...parts, [s]: pid }), setPieces({ ...pieces, [s]: null }))} />
              {f.mode === 'active' &&
                (parts[s] ? (
                  <PiecePicker kind={s} partId={parts[s]} value={pieces[s]} onChange={(pid) => setPieces({ ...pieces, [s]: pid })} includeStates={['free', 'damaged', 'mounted', ...(id ? ['reserved'] : [])]} />
                ) : (
                  <span className="muted small">{tr("Elige primero la pieza")}</span>
                ))}
            </div>
          ))}
        </div>
        {f.mode === 'active' && <Alert>{tr("Si no eliges unidad, se reservará automáticamente una libre. Dos builds activas nunca pueden reservar la misma unidad.")}</Alert>}
        <Field label={tr("Descripción")}>
          <input className="input" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
        </Field>
        <Field label={tr("Notas")}>
          <textarea className="input" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} />
        </Field>
        <label className="check">
          <input type="checkbox" checked={f.favorite} onChange={(e) => setF({ ...f, favorite: e.target.checked })} /> {tr("Marcar como favorita")}
        </label>
      </div>
    </Modal>
  );
}

function StatBars({ stats }: { stats: Record<string, number> | null }) {
  if (!stats) return <span className="muted small">{tr("Sin estadísticas oficiales")}</span>;
  return (
    <div className="stack" style={{ gap: 4 }}>
      {Object.entries(stats)
        .filter(([k]) => STAT_LABEL[k] && k !== 'height')
        .map(([k, v]) => (
          <div className="statbar" key={k}>
            <span className="muted">{tr(STAT_LABEL[k])}</span>
            <div className="bar-track">
              <div className="bar-fill" style={{ width: `${Math.min(100, v)}%` }} />
            </div>
            <span>{v}</span>
          </div>
        ))}
    </div>
  );
}

function CompareModal({ ids, onClose }: { ids: number[]; onClose: () => void }) {
  const { data } = useData(() => call('builds.compare', ids), [ids.join(',')]);
  const allSlots = Array.from(new Set((data ?? []).flatMap((b) => b.components.map((c) => c.slot))));
  return (
    <Modal title={tr("Comparador de builds")} icon={<Columns3 size={18} />} size="xl" onClose={onClose}>
      {!data ? (
        <Loading />
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th></th>
                {data.map((b) => (
                  <th key={b.id}>
                    {b.name}
                    <div className="small muted">
                      {tr(STRATEGY_LABEL[b.strategy as keyof typeof STRATEGY_LABEL])} · {b.mode === 'active' ? tr("Activa") : tr("Teórica")}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {allSlots.map((s) => {
                const names = data.map((b) => b.components.find((c) => c.slot === s)?.partName ?? '—');
                const diff = new Set(names).size > 1;
                return (
                  <tr key={s}>
                    <td className="muted">{tr(KIND_LABEL[s])}</td>
                    {data.map((b) => {
                      const c = b.components.find((x) => x.slot === s);
                      return (
                        <td key={b.id} style={diff ? { background: 'var(--warn-soft)' } : undefined}>
                          {c ? (
                            <div className="stack" style={{ gap: 6 }}>
                              <b>{c.partName}</b>
                              {c.partType && <span className="small muted">{c.partType}</span>}
                              <StatBars stats={c.stats} />
                              <span className="small muted">{c.ownedCount ? tr("Tienes {0} ({1} libres)", c.ownedCount, c.freeCount) : tr("No la tienes")}</span>
                            </div>
                          ) : (
                            '—'
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
              <tr>
                <td className="muted">{tr("Resultados")}</td>
                {data.map((b) => (
                  <td key={b.id}>{b.record.total ? `${b.record.wins}V / ${b.record.losses}D / ${b.record.draws}E (${Math.round((b.record.winRate ?? 0) * 100)}%)` : '—'}</td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </Modal>
  );
}

export function BuildDetail() {
  const id = Number(useParams().id);
  const navigate = useNavigate();
  const { data: b, loading, error } = useData(() => call('builds.get', id), [id]);
  const { data: tags } = useData(() => call('tags.list'), []);
  const [edit, setEdit] = useState(false);
  const [share, setShare] = useState(false);
  const [assemble, setAssemble] = useState(false);
  const { data: mountedOn } = useData(() => call('builds.mountedOn', id), [id]);
  const [unmount, setUnmount] = useState<{ id: number; name: string } | null>(null);
  const [battle, setBattle] = useState({ battleDate: todayIso(), result: 'win' as 'win' | 'loss' | 'draw', finishType: '', opponent: '', notes: '' });
  const onError = useErrorHandler();
  const toast = useToast();
  const confirm = useConfirm();
  if (error) return <div className="page"><Alert kind="danger">{error}</Alert></div>;
  if (loading && !b) return <div className="page"><Loading /></div>;
  if (!b) return null;

  const toggleMode = async () => {
    try {
      await call('builds.setMode', id, b.mode === 'active' ? 'theoretical' : 'active');
      toast('ok', b.mode === 'active' ? tr("Build teórica: reservas liberadas") : tr("Build activa: piezas reservadas"));
    } catch (e) {
      onError(e);
    }
  };
  const duplicate = async () => {
    try {
      const nid = await call('builds.duplicate', id);
      navigate(`/builds/${nid}`);
    } catch (e) {
      onError(e);
    }
  };
  const remove = async () => {
    if (!(await confirm({ title: tr("Eliminar build"), danger: true, confirmText: tr("Eliminar"), message: tr("¿Eliminar \"{0}\"? {1} Ninguna pieza se ve afectada.", b.name, b.mode === 'active' ? 'Sus reservas se liberarán.' : '') }))) return;
    try {
      await call('builds.delete', id);
      navigate('/builds');
    } catch (e) {
      onError(e);
    }
  };
  const addBattle = async () => {
    try {
      await call('builds.addBattle', id, { ...battle, finishType: battle.finishType || null });
      setBattle({ ...battle, opponent: '', notes: '' });
    } catch (e) {
      onError(e);
    }
  };

  const shareModal = share && (
    <ShareBuildModal
      name={b.name}
      config={b.configText}
      subtitle={tr(STRATEGY_LABEL[b.strategy as keyof typeof STRATEGY_LABEL])}
      parts={b.components.map((c) => ({ slot: c.slot, name: c.partName, abbreviation: c.abbreviation, imageId: c.imageId, imageUrl: c.imageUrl }))}
      onClose={() => setShare(false)}
    />
  );

  return (
    <div className="page">
      {shareModal}
      <button className="back-link" onClick={() => navigate('/builds')}>
        <ArrowLeft size={14} /> {tr("Build Lab")}
      </button>
      <div className="detail-hero" style={{ gridTemplateColumns: '440px 1fr' }}>
        <ExplodedView
          parts={b.components.map((c) => ({
            slot: c.slot,
            name: c.partName,
            abbreviation: c.abbreviation,
            imageId: c.imageId,
            imageUrl: c.imageUrl,
            extra: <span className="small muted">{c.pieceCode ? c.pieceCode : c.ownedCount ? tr("Tienes {0}", c.ownedCount) : tr("No la tienes")}</span>,
          }))}
        />
        <div className="stack" style={{ gap: 14 }}>
          <div className="row">
            <h1 style={{ margin: 0, fontSize: 26 }}>{b.name}</h1>
            <FavButton value={b.favorite} onChange={(v) => call('builds.setFavorite', id, v).catch(onError)} />
            <span className={`badge ${b.mode === 'active' ? 'reserved' : 'accent'}`}>{b.mode === 'active' ? tr("Activa — reserva piezas") : tr("Teórica — no bloquea piezas")}</span>
            <span className="badge">{tr(STRATEGY_LABEL[b.strategy as keyof typeof STRATEGY_LABEL])}</span>
          </div>
          <div style={{ fontSize: 16, fontWeight: 600 }}>{b.configText}</div>
          {b.description && <div>{b.description}</div>}
          {!b.buildable && <Alert kind="warn">{tr("Te faltan piezas para montarla:")} {b.missingParts.join(', ')}.</Alert>}
          <div className="field" style={{ maxWidth: 520 }}>
            <label>{tr("Etiquetas")}</label>
            <TagInput value={b.tags.map((t: any) => t.name)} suggestions={(tags ?? []).map((t: any) => t.name)} onChange={(v) => call('tags.set', 'build', id, v).catch(onError)} />
          </div>
          <div className="row">
            <button className="btn" onClick={() => setEdit(true)}>
              <Pencil size={15} /> {tr("Editar")}
            </button>
            <button className="btn" onClick={toggleMode} disabled={b.mode === 'theoretical' && !b.buildable}>
              {b.mode === 'active' ? <Unlock size={15} /> : <Lock size={15} />} {b.mode === 'active' ? tr("Pasar a teórica") : tr("Activar (reservar piezas)")}
            </button>
            <button className="btn" onClick={() => setAssemble(true)} disabled={b.mode !== 'active'} title={b.mode !== 'active' ? tr("Activa la build primero") : ''}>
              <Wrench size={15} /> {tr("Montar en un Beyblade")}
            </button>
            {(mountedOn ?? []).map((m) => (
              <button key={m.id} className="btn" onClick={() => setUnmount(m)} title={tr("Desmontar y ver a dónde vuelve cada pieza")}>
                <Undo2 size={15} /> {tr("Desmontar de {0}", m.name)}
              </button>
            ))}
            <button className="btn" onClick={duplicate}>
              <Copy size={15} /> {tr("Duplicar")}
            </button>
            <button className="btn" onClick={() => setShare(true)}>
              <Share2 size={15} /> {tr("Compartir como imagen")}
            </button>
            <span className="spacer" />
            <button className="btn danger" onClick={remove}>
              <Trash2 size={15} /> {tr("Eliminar")}
            </button>
          </div>
        </div>
      </div>

      <div className="grid cols-2">
        <div className="panel">
          <div className="panel-head">
            <h3>{tr("Componentes")}</h3>
          </div>
          <div className="slots">
            {b.components.map((c) => (
              <div key={c.slot} className="slot" style={{ gridTemplateColumns: '120px 1fr 200px', alignItems: 'start' }}>
                <span className="slot-kind">{tr(KIND_LABEL[c.slot])}</span>
                <div className="slot-part">
                  <div className="thumb">
                    <VaultImg imageId={c.imageId} url={c.imageUrl} thumb icon={<span />} />
                  </div>
                  <div>
                    <Link to={`/catalogo/pieza/${c.partId}`} className="name">
                      {c.partName}
                    </Link>
                    <div className="small muted">
                      {c.pieceCode ? (
                        <>
                          {tr("Reservada:")} <span className="mono">{c.pieceCode}</span>
                          {c.mountedIn ? tr(" (montada en {0})", c.mountedIn) : ''}
                        </>
                      ) : c.ownedCount ? (
                        tr("Tienes {0}, {1} libres", c.ownedCount, c.freeCount)
                      ) : (
                        tr("No la tienes")
                      )}
                    </div>
                  </div>
                </div>
                <StatBars stats={c.stats} />
              </div>
            ))}
          </div>
          {b.notes && (
            <>
              <div className="divider" />
              <div style={{ whiteSpace: 'pre-wrap' }}>{b.notes}</div>
            </>
          )}
        </div>
        <div className="panel">
          <div className="panel-head">
            <h3>
              <Swords size={15} style={{ verticalAlign: -2 }} /> {tr("Resultados de batalla")}
            </h3>
            {b.record.total > 0 && (
              <span className="badge ok">
                {b.record.wins}{tr("V ·")} {b.record.losses}{tr("D ·")} {b.record.draws}{tr("E —")} {Math.round((b.record.winRate ?? 0) * 100)}%
              </span>
            )}
          </div>
          <div className="form-grid cols-3" style={{ marginBottom: 12 }}>
            <input type="date" className="input" value={battle.battleDate} onChange={(e) => setBattle({ ...battle, battleDate: e.target.value })} />
            <select className="input" value={battle.result} onChange={(e) => setBattle({ ...battle, result: e.target.value as any })}>
              <option value="win">{tr("Victoria")}</option>
              <option value="loss">{tr("Derrota")}</option>
              <option value="draw">{tr("Empate")}</option>
            </select>
            <select className="input" value={battle.finishType} onChange={(e) => setBattle({ ...battle, finishType: e.target.value })}>
              <option value="">{tr("Tipo de finish…")}</option>
              {Object.entries(FINISH_LABEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {tr(v)}
                </option>
              ))}
            </select>
            <input className="input span-2" placeholder={tr("Rival (opcional)")} value={battle.opponent} onChange={(e) => setBattle({ ...battle, opponent: e.target.value })} />
            <button className="btn primary" onClick={addBattle}>
              <Plus size={14} /> {tr("Registrar")}
            </button>
          </div>
          {b.battles.length === 0 ? (
            <div className="muted small">{tr("Registro opcional de combates para seguir el rendimiento.")}</div>
          ) : (
            <div className="list">
              {b.battles.map((r) => (
                <div key={r.id} className="list-item">
                  <span className={r.result} style={{ fontWeight: 700, width: 70 }}>
                    {r.result === 'win' ? tr("Victoria") : r.result === 'loss' ? tr("Derrota") : tr("Empate")}
                  </span>
                  <span className="small">{fmtDate(r.battleDate)}</span>
                  <span className="small muted">{r.finishType ? tr(FINISH_LABEL[r.finishType]) : ''}</span>
                  <span className="small" style={{ flex: 1 }}>
                    {r.opponent ? `vs ${r.opponent}` : ''}
                  </span>
                  <button className="btn sm icon ghost" onClick={() => call('builds.deleteBattle', r.id).catch(onError)}>
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      {edit && <BuildEditor id={id} onClose={() => setEdit(false)} />}
      {assemble && <AssembleModal build={b} onClose={() => setAssemble(false)} />}
      {unmount && <DisassembleModal beybladeId={unmount.id} beybladeName={unmount.name} onClose={() => setUnmount(null)} />}
    </div>
  );
}

function AssembleModal({ build, onClose }: { build: Build; onClose: () => void }) {
  const { data: beys } = useData(() => call('collection.beyblades', {}), []);
  const [bey, setBey] = useState<number | null>(null);
  const onError = useErrorHandler();
  const toast = useToast();
  const confirm = useConfirm();
  const go = async () => {
    try {
      try {
        await call('builds.assemble', build.id, bey!);
      } catch (e) {
        if (e instanceof ApiError && e.code === 'conflict') {
          const ok = await confirm({ title: tr("Piezas en uso"), message: <Alert kind="warn">{e.message} {tr("Si continúas, se moverán al Beyblade elegido.")}</Alert>, confirmText: tr("Mover y montar") });
          if (!ok) return;
          await call('builds.assemble', build.id, bey!, { allowTakeFromOther: true, allowReserved: true });
        } else throw e;
      }
      toast('ok', tr("Build montada"));
      onClose();
    } catch (e) {
      onError(e);
    }
  };
  return (
    <Modal
      title={tr("Montar \"{0}\"", build.name)}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            {tr("Cancelar")}
          </button>
          <button className="btn primary" disabled={!bey} onClick={go}>
            {tr("Montar")}
          </button>
        </>
      }
    >
      <div className="stack">
        <div>{tr("Las piezas reservadas por esta build se montarán en el Beyblade elegido. Las piezas que tenía ese Beyblade en esas ranuras quedarán libres.")}</div>
        <select className="input" value={bey ?? ''} onChange={(e) => setBey(Number(e.target.value) || null)}>
          <option value="">{tr("Elegir Beyblade…")}</option>
          {(beys ?? []).map((x) => (
            <option key={x.id} value={x.id}>
              {x.name} — {x.currentText}
            </option>
          ))}
        </select>
        <div className="small muted">
          <AlertTriangle size={12} /> {tr("El montaje original de fábrica de ese Beyblade no cambia: podrás restaurarlo cuando quieras.")}
        </div>
      </div>
    </Modal>
  );
}
