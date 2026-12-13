import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowLeftRight, CheckCircle2, Lock, PackageOpen, Pencil, Plus, RotateCcw, Trash2, Wrench } from 'lucide-react';
import { ApiError, call } from '../lib/api';
import { useData } from '../lib/hooks';
import { fmtDate, fmtDateTime, kindLabel } from '../lib/format';
import { Alert, BrandBadge, Empty, FavButton, Field, Loading, Modal, StateBadge, TagInput, VaultImg, useConfirm, useErrorHandler, useToast } from '../components/ui';
import { HeroImage } from '../components/images';
import { PartPicker } from '../components/pickers';
import { HistoryTimeline } from '../components/HistoryTimeline';
import { KIND_LABEL, SLOTS, type Slot } from '../../shared/constants';

import { t as tr } from '../i18n';

type Bey = Awaited<ReturnType<typeof call<'collection.beyblade'>>>;

export function BeybladeDetail() {
  const id = Number(useParams().id);
  const navigate = useNavigate();
  const { data: bey, loading, error } = useData(() => call('collection.beyblade', id), [id]);
  const { data: hist } = useData(() => call('history.list', { beybladeId: id, limit: 100 }), [id]);
  const { data: tags } = useData(() => call('tags.list'), []);
  const [changeSlot, setChangeSlot] = useState<Slot | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [correcting, setCorrecting] = useState(false);
  const [swapping, setSwapping] = useState(false);
  const [editing, setEditing] = useState(false);
  const onError = useErrorHandler();
  const toast = useToast();
  const confirm = useConfirm();
  // Atajos de la ficha: D = desmontar, R = restaurar montaje original.
  const hotkeys = useRef<{ d?: () => void; r?: () => void }>({});
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.repeat) return;
      const target = e.target as HTMLElement;
      if (/INPUT|TEXTAREA|SELECT/.test(target?.tagName) || target?.isContentEditable) return;
      if (document.querySelector('.overlay, .lightbox')) return;
      const k = e.key.toLowerCase();
      const run = k === 'd' ? hotkeys.current.d : k === 'r' ? hotkeys.current.r : undefined;
      if (!run) return;
      e.preventDefault();
      run();
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  if (error) return <div className="page"><Alert kind="danger">{error}</Alert></div>;
  if (loading && !bey) return <div className="page"><Loading /></div>;
  if (!bey) return null;

  const cmp = bey.comparison;
  const slotsShown = cmp.slots.map((s) => s.slot);

  const disassemble = async () => {
    if (!(await confirm({ title: tr("Desmontar Beyblade"), message: tr("Todas las piezas de {0} quedarán libres en el inventario. El montaje original no se modifica.", bey.name), confirmText: tr("Desmontar") }))) return;
    try {
      await call('assembly.disassemble', id);
      toast('ok', tr("Beyblade desmontado"));
    } catch (e) {
      onError(e);
    }
  };

  const canRestore = bey.hasOriginal && !bey.isOriginal;
  hotkeys.current = {
    d: bey.current.length ? disassemble : undefined,
    r: canRestore ? () => setRestoring(true) : undefined,
  };

  const remove = async () => {
    const ok = await confirm({
      title: tr("Eliminar Beyblade"),
      danger: true,
      confirmText: tr("Eliminar"),
      typeToConfirm: 'ELIMINAR',
      message: (
        <div className="stack">
          <div>
            {tr("Se eliminará")} <b>{bey.name}</b> {tr("de tu colección, junto con su registro de montaje original. El historial se conserva.")}
          </div>
          <Alert kind="warn">{tr("Sus piezas quedarán como piezas libres en el inventario. Si lo que ha ocurrido es que lo has vendido o perdido, marca mejor sus piezas como vendidas/perdidas en el inventario.")}</Alert>
        </div>
      ),
    });
    if (!ok) return;
    try {
      await call('collection.deleteBeyblade', id, { deletePieces: false });
      toast('ok', tr("Beyblade eliminado"));
      navigate('/coleccion');
    } catch (e) {
      onError(e);
    }
  };

  return (
    <div className="page">
      <button className="back-link" onClick={() => navigate(-1)}>
        <ArrowLeft size={14} /> {tr("Volver")}
      </button>
      <div className="detail-hero">
        <HeroImage owner="beyblade" ownerId={id} imageId={bey.imageId} ownImage={bey.ownImage} fallbackUrl={bey.imageUrl} alt={bey.name} />
        <div className="stack" style={{ gap: 14 }}>
          <div className="row">
            <h1 style={{ margin: 0, fontSize: 26 }}>{bey.name}</h1>
            <FavButton value={bey.favorite} onChange={(v) => call('collection.updateBeyblade', id, { favorite: v }).catch(onError)} />
            <BrandBadge brandId={bey.brandId} />
            {bey.isOriginal ? (
              <span className="badge ok">
                <CheckCircle2 size={12} /> {tr("Montaje de fábrica")}
              </span>
            ) : bey.hasOriginal ? (
              <span className="badge warn">{tr("Modificado")}</span>
            ) : null}
            {bey.status === 'archived' && <span className="badge">{tr("Archivado")}</span>}
          </div>
          <dl className="kv">
            <dt>{tr("Pack de origen")}</dt>
            <dd>{bey.packId ? <Link to={`/coleccion/pack/${bey.packId}`}>{bey.packName}</Link> : '—'}</dd>
            <dt>{tr("Código")}</dt>
            <dd className="mono">{bey.productCode ?? '—'}</dd>
            <dt>{tr("Fecha de compra")}</dt>
            <dd>{fmtDate(bey.purchaseDate)}</dd>
            <dt>{tr("Catálogo")}</dt>
            <dd>{bey.catalogBeybladeId ? <Link to={`/catalogo/beyblade/${bey.catalogBeybladeId}`}>{tr("Ver ficha del catálogo")}</Link> : <span className="muted">{tr("Registro manual")}</span>}</dd>
            <dt>{tr("Registrado")}</dt>
            <dd>{fmtDateTime(bey.createdAt)}</dd>
            <dt>{tr("Notas")}</dt>
            <dd style={{ whiteSpace: 'pre-wrap' }}>{bey.notes || <span className="muted">—</span>}</dd>
          </dl>
          <div className="field" style={{ maxWidth: 520 }}>
            <label>{tr("Etiquetas")}</label>
            <TagInput value={bey.tags.map((t: any) => t.name)} suggestions={(tags ?? []).map((t: any) => t.name)} onChange={(v) => call('tags.set', 'beyblade', id, v).catch(onError)} />
          </div>
          <div className="row">
            <button className="btn primary" disabled={!canRestore} onClick={() => setRestoring(true)} title={bey.isOriginal ? tr("Ya está como venía de fábrica") : tr("Atajo: tecla R")}>
              <RotateCcw size={15} /> {tr("Restaurar montaje original")} <kbd className="btn-kbd">R</kbd>
            </button>
            <button className="btn" onClick={() => setSwapping(true)}>
              <ArrowLeftRight size={15} /> {tr("Intercambiar con otro")}
            </button>
            <button className="btn" onClick={disassemble} disabled={!bey.current.length} title={tr("Atajo: tecla D")}>
              <PackageOpen size={15} /> {tr("Desmontar")} <kbd className="btn-kbd">D</kbd>
            </button>
            <button className="btn" onClick={() => setEditing(true)}>
              <Pencil size={15} /> {tr("Editar datos")}
            </button>
            <span className="spacer" />
            <button className="btn danger" onClick={remove}>
              <Trash2 size={15} /> {tr("Eliminar")}
            </button>
          </div>
        </div>
      </div>

      <div className="panel" style={{ marginBottom: 16 }}>
        <div className="compare">
          <div>
            <div className="compare-head">
              <Lock size={15} className="lock" /> {tr("Montaje original de fábrica")}
              {bey.original && bey.original.version > 1 && <span className="badge accent">{tr("versión")} {bey.original.version}</span>}
              <span className="spacer" />
              <button className="btn sm ghost" onClick={() => setCorrecting(true)} title={tr("Crea una nueva versión sin borrar la anterior")}>
                {tr("Corregir registro")}
              </button>
            </div>
            <div className="slots">
              {!bey.original && <Alert kind="warn">{tr("Este Beyblade no tiene montaje original registrado.")}</Alert>}
              {cmp.slots.map((s) => (
                <div key={s.slot} className={`slot ${!s.original ? 'missing' : ''}`}>
                  <span className="slot-kind">{tr(KIND_LABEL[s.slot])}</span>
                  {s.original ? (
                    <div className="slot-part">
                      <div className="thumb" style={{ width: 34, height: 34 }}>
                        <VaultImg imageId={s.original.imageId} url={s.original.imageUrl} thumb icon={<span />} />
                      </div>
                      <div>
                        <div className="name">{s.original.partName}</div>
                        <div className="small muted mono">{s.original.code ?? tr("sin unidad física")}</div>
                      </div>
                    </div>
                  ) : (
                    <span className="muted small">{tr("No incluido de fábrica")}</span>
                  )}
                  {s.original?.state && s.original.state !== 'owned' && <StateBadge state={s.original.state} />}
                </div>
              ))}
            </div>
          </div>
          <div>
            <div className="compare-head">
              <Wrench size={15} /> {tr("Montaje actual")}
              <span className="spacer" />
              <AddSlotButton shown={slotsShown} onPick={(s) => setChangeSlot(s)} />
            </div>
            <div className="slots">
              {cmp.slots.map((s) => {
                const changed = s.status !== 'same';
                return (
                  <div key={s.slot} className={`slot ${changed ? 'changed' : ''} ${!s.current ? 'missing' : ''}`}>
                    <span className="slot-kind">{tr(KIND_LABEL[s.slot])}</span>
                    {s.current ? (
                      <div className="slot-part">
                        <div className="thumb" style={{ width: 34, height: 34 }}>
                          <VaultImg imageId={s.current.imageId} url={s.current.imageUrl} thumb icon={<span />} />
                        </div>
                        <div>
                          <div className="name">{s.current.partName}</div>
                          <div className="small muted mono">
                            {s.current.code}
                            {s.status === 'same_part' && <span className="badge accent" style={{ marginLeft: 6 }}>{tr("otra unidad")}</span>}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <span className="muted small">{tr("Vacío")}</span>
                    )}
                    <button className="btn sm" onClick={() => setChangeSlot(s.slot)}>
                      {tr("Cambiar")}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
        {!bey.isOriginal && bey.hasOriginal && (
          <div style={{ marginTop: 14 }}>
            <Alert kind="warn">{tr("Las ranuras resaltadas son distintas del montaje de fábrica. El registro original nunca se modifica al cambiar piezas.")}</Alert>
          </div>
        )}
      </div>

      <div className="grid cols-2">
        <div className="panel">
          <div className="panel-head">
            <h3>{tr("Unidades físicas relacionadas")}</h3>
          </div>
          {bey.pieces.length === 0 ? (
            <div className="muted small">{tr("Sin piezas.")}</div>
          ) : (
            <div className="list">
              {bey.pieces.map((p) => (
                <div key={p.id} className="list-item clickable" onClick={() => navigate(`/inventario/pieza/${p.id}`)}>
                  <span className="mono" style={{ width: 96 }}>
                    {p.code}
                  </span>
                  <div style={{ flex: 1 }}>
                    <b>{p.partName}</b> <span className="muted small">{kindLabel(p.kind)}</span>
                  </div>
                  <StateBadge state={p.state} />
                  <span className="small muted">{p.mountedBeybladeId && p.mountedBeybladeId !== id ? `en ${p.mountedBeybladeName}` : p.originBeybladeId === id ? tr("de fábrica") : ''}</span>
                </div>
              ))}
            </div>
          )}
          {bey.originalVersions.length > 1 && (
            <>
              <div className="divider" />
              <div className="small muted">{tr("Versiones del montaje original:")} {bey.originalVersions.map((v: any) => `v${v.version} (${fmtDate(v.created_at)}${v.note ? ': ' + v.note : ''})`).join(' · ')}</div>
            </>
          )}
        </div>
        <div className="panel">
          <div className="panel-head">
            <h3>{tr("Historial de este Beyblade")}</h3>
          </div>
          <HistoryTimeline items={hist?.items ?? []} showBeyblade={false} />
        </div>
      </div>

      {changeSlot && <ChangePieceModal bey={bey} slot={changeSlot} onClose={() => setChangeSlot(null)} />}
      {restoring && <RestoreModal beyId={id} name={bey.name} onClose={() => setRestoring(false)} />}
      {correcting && <CorrectOriginalModal bey={bey} onClose={() => setCorrecting(false)} />}
      {swapping && <SwapModal bey={bey} onClose={() => setSwapping(false)} />}
      {editing && <EditBeyModal bey={bey} onClose={() => setEditing(false)} />}
    </div>
  );
}

function AddSlotButton({ shown, onPick }: { shown: Slot[]; onPick: (s: Slot) => void }) {
  const [open, setOpen] = useState(false);
  const remaining = SLOTS.filter((s) => !shown.includes(s));
  if (!remaining.length) return null;
  return open ? (
    <select className="input sm" style={{ width: 200 }} autoFocus onBlur={() => setOpen(false)} onChange={(e) => e.target.value && onPick(e.target.value as Slot)} defaultValue="">
      <option value="">{tr("Elegir ranura…")}</option>
      {remaining.map((s) => (
        <option key={s} value={s}>
          {tr(KIND_LABEL[s])}
        </option>
      ))}
    </select>
  ) : (
    <button className="btn sm ghost" onClick={() => setOpen(true)}>
      <Plus size={14} /> {tr("Ranura")}
    </button>
  );
}

/** Cambiar la pieza de una ranura, con avisos si la pieza está montada o reservada. */
function ChangePieceModal({ bey, slot, onClose }: { bey: Bey; slot: Slot; onClose: () => void }) {
  const { data: pieces } = useData(() => call('inventory.pieces', { kind: slot }), [slot]);
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState('');
  const onError = useErrorHandler();
  const toast = useToast();
  const confirm = useConfirm();
  const current = bey.current.find((c) => c.slot === slot);

  const apply = async (pieceId: number | null) => {
    setBusy(true);
    try {
      try {
        await call('assembly.apply', bey.id, { [slot]: pieceId });
      } catch (e) {
        if (e instanceof ApiError && e.code === 'conflict') {
          const conflicts = e.details?.conflicts ?? [];
          const ok = await confirm({
            title: tr("La pieza está en uso"),
            confirmText: tr("Sí, moverla"),
            message: (
              <div className="stack">
                {conflicts.map((c: any, i: number) => (
                  <Alert key={i} kind="warn">
                    {c.type === 'mounted_elsewhere' ? (
                      <>
                        <b>{c.code}</b> ({c.partName}{tr(") está montada en")} <b>{c.beybladeName}</b>{tr(". Si continúas, se desmontará de allí y esa ranura quedará vacía.")}
                      </>
                    ) : (
                      <>
                        <b>{c.code}</b> ({c.partName}{tr(") está reservada por la build")} <b>"{c.buildName}"</b>{tr(". La reserva se mantiene.")}
                      </>
                    )}
                  </Alert>
                ))}
                <div>{tr("¿Quieres continuar?")}</div>
              </div>
            ),
          });
          if (!ok) return;
          await call('assembly.apply', bey.id, { [slot]: pieceId }, { allowTakeFromOther: true, allowReserved: true });
        } else throw e;
      }
      toast('ok', pieceId ? tr("Pieza montada") : tr("Ranura vaciada"));
      onClose();
    } catch (e) {
      onError(e);
    } finally {
      setBusy(false);
    }
  };

  const list = (pieces ?? []).filter((p) => !filter || (p.partName + p.code + (p.color ?? '')).toLowerCase().includes(filter.toLowerCase()));
  const groups = [
    { title: tr("Libres"), items: list.filter((p) => p.state === 'free' || p.state === 'damaged') },
    { title: tr("Reservadas por builds"), items: list.filter((p) => p.state === 'reserved') },
    { title: tr("Montadas en otros Beyblades"), items: list.filter((p) => p.state === 'mounted' && p.mountedBeybladeId !== bey.id) },
  ];
  return (
    <Modal title={tr("Cambiar {0} de {1}", KIND_LABEL[slot], bey.name)} onClose={onClose} size="lg" footer={<button className="btn" onClick={onClose}>{tr("Cerrar")}</button>}>
      <div className="stack">
        <div className="row">
          <span className="muted">{tr("Actual:")}</span>
          {current ? (
            <b>
              {current.partName} <span className="mono muted">[{current.code}]</span>
            </b>
          ) : (
            <span className="muted">{tr("vacío")}</span>
          )}
          <span className="spacer" />
          {current && (
            <button className="btn sm" disabled={busy} onClick={() => apply(null)}>
              {tr("Vaciar ranura (la pieza queda libre)")}
            </button>
          )}
        </div>
        <input className="input" placeholder={tr("Filtrar por nombre, código o color…")} value={filter} onChange={(e) => setFilter(e.target.value)} autoFocus />
        {!pieces ? (
          <Loading />
        ) : list.length === 0 ? (
          <Empty title={tr("No tienes otras unidades de tipo {0}", KIND_LABEL[slot])}>{tr("Puedes añadir piezas sueltas desde el Inventario de piezas.")}</Empty>
        ) : (
          groups.map(
            (g) =>
              g.items.length > 0 && (
                <div key={g.title}>
                  <div className="label" style={{ margin: '6px 0' }}>
                    {g.title}
                  </div>
                  <div className="list">
                    {g.items.map((p) => (
                      <div key={p.id} className="list-item clickable" onClick={() => !busy && apply(p.id)}>
                        <div className="thumb" style={{ width: 34, height: 34 }}>
                          <VaultImg imageId={p.imageId ?? p.partImageId} url={p.partImageUrl} thumb icon={<span />} />
                        </div>
                        <div style={{ flex: 1 }}>
                          <b>{p.partName}</b>
                          {p.abbreviation && <span className="abbr" style={{ marginLeft: 6 }}>{p.abbreviation}</span>}
                          <div className="small muted">
                            <span className="mono">{p.code}</span>
                            {p.color ? ` · ${p.color}` : ''}
                            {p.originPackName ? tr(" · de {0}", p.originPackName) : ''}
                          </div>
                        </div>
                        <StateBadge state={p.state} />
                        {p.mountedBeybladeName && <span className="small muted">{tr("en")} {p.mountedBeybladeName}</span>}
                        {p.reservedBuildName && <span className="small muted">“{p.reservedBuildName}”</span>}
                      </div>
                    ))}
                  </div>
                </div>
              ),
          )
        )}
      </div>
    </Modal>
  );
}

const STATUS_TEXT: Record<string, [string, string]> = {
  in_place: ['ok', tr("Ya está montada")],
  free: ['ok', tr("Disponible (libre)")],
  damaged: ['warn', tr("Disponible (dañada)")],
  mounted_elsewhere: ['warn', tr("Montada en otro Beyblade")],
  reserved: ['warn', tr("Reservada por una build")],
  unavailable: ['danger', tr("No disponible (vendida o perdida)")],
  no_piece: ['danger', tr("Sin unidad física registrada")],
};

function RestoreModal({ beyId, name, onClose }: { beyId: number; name: string; onClose: () => void }) {
  const { data: pv, error } = useData(() => call('assembly.previewRestore', beyId), [beyId]);
  const [opts, setOpts] = useState({ takeFromOthers: false, allowReserved: false, useSubstitutes: true, allowPartial: false });
  const [busy, setBusy] = useState(false);
  const onError = useErrorHandler();
  const toast = useToast();
  useEffect(() => {
    if (pv) setOpts((o) => ({ ...o, takeFromOthers: false, allowReserved: false }));
  }, [pv]);
  const blocked = pv ? pv.blockedSlots.length > 0 && !opts.allowPartial : true;
  const needsConfirm = pv ? (pv.needsTakeFromOthers && !opts.takeFromOthers) || (pv.needsReserved && !opts.allowReserved) : true;
  const go = async () => {
    setBusy(true);
    try {
      const r = await call('assembly.restore', beyId, opts);
      toast('ok', r.alreadyOriginal ? tr("Ya estaba como de fábrica") : tr("{0} restaurado al montaje original", name) + (r.refilled?.length ? ' · ' + r.refilled.map((x) => tr("{0} recuperó su {1}", x.beybladeName, x.partName)).join(' · ') : ''));
      onClose();
    } catch (e) {
      onError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      title={tr("Restaurar montaje original de fábrica")}
      icon={<RotateCcw size={18} color="var(--accent)" />}
      size="lg"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            {tr("Cancelar")}
          </button>
          <button className="btn primary" disabled={busy || !pv || blocked || needsConfirm || pv.alreadyOriginal} onClick={go}>
            <RotateCcw size={15} /> {tr("Restaurar")}
          </button>
        </>
      }
    >
      {error && <Alert kind="danger">{error}</Alert>}
      {!pv ? (
        <Loading />
      ) : (
        <div className="stack">
          <div>
            {tr("Se comprobará cada pieza original de")} <b>{name}</b>{tr(". Ninguna pieza se duplicará ni desaparecerá del inventario: las piezas que se retiren quedarán libres.")}
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>{tr("Ranura")}</th>
                  <th>{tr("Pieza original")}</th>
                  <th>{tr("Unidad")}</th>
                  <th>{tr("Disponibilidad")}</th>
                </tr>
              </thead>
              <tbody>
                {pv.slots.map((s) => {
                  const [cls, txt] = STATUS_TEXT[s.status];
                  return (
                    <tr key={s.slot}>
                      <td>{tr(KIND_LABEL[s.slot])}</td>
                      <td>
                        <b>{s.partName}</b>
                      </td>
                      <td className="mono">{s.originalCode ?? '—'}</td>
                      <td>
                        <span className={`badge ${cls}`}>{txt}</span>
                        {s.beybladeName && <span className="small muted"> {tr("en")} {s.beybladeName}</span>}
                        {s.buildName && <span className="small muted"> {tr("· build “")}{s.buildName}”</span>}
                        {s.status === 'mounted_elsewhere' &&
                          (s.refill ? (
                            <div className="small" style={{ color: 'var(--ok)' }}>
                              {tr("{0} recuperará su {1} de fábrica", s.refill.beybladeName, s.refill.partName)} <span className="mono">[{s.refill.code}]</span>
                            </div>
                          ) : (
                            <div className="small muted">{tr("Esa ranura de {0} quedará vacía (su pieza de fábrica no está libre)", s.beybladeName ?? '')}</div>
                          ))}
                        {s.substitute && <div className="small">{tr("Sustituto disponible:")} <span className="mono">{s.substitute.code}</span> {tr("(misma pieza)")}</div>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {pv.toUnmount.length > 0 && <div className="small muted">{tr("Se retirarán y quedarán libres:")} {pv.toUnmount.map((c) => `${c.partName} [${c.code}]`).join(', ')}</div>}
          {pv.needsTakeFromOthers && (
            <Alert kind="warn">
              <label className="check">
                <input type="checkbox" checked={opts.takeFromOthers} onChange={(e) => setOpts({ ...opts, takeFromOthers: e.target.checked })} />
                {tr("Tomar las piezas montadas en otros Beyblades (recuperan su pieza de fábrica si está libre)")}
              </label>
            </Alert>
          )}
          {pv.needsReserved && (
            <Alert kind="warn">
              <label className="check">
                <input type="checkbox" checked={opts.allowReserved} onChange={(e) => setOpts({ ...opts, allowReserved: e.target.checked })} />
                {tr("Usar también las piezas reservadas por builds")}
              </label>
            </Alert>
          )}
          {pv.needsSubstitutes && (
            <label className="check">
              <input type="checkbox" checked={opts.useSubstitutes} onChange={(e) => setOpts({ ...opts, useSubstitutes: e.target.checked })} />
              {tr("Si la unidad original no está, usar otra unidad libre de la misma pieza")}
            </label>
          )}
          {pv.blockedSlots.length > 0 && (
            <Alert kind="danger">
              {tr("No hay ninguna unidad disponible para:")} {pv.blockedSlots.map((s) => tr(KIND_LABEL[s])).join(', ')}.
              <label className="check" style={{ marginTop: 8 }}>
                <input type="checkbox" checked={opts.allowPartial} onChange={(e) => setOpts({ ...opts, allowPartial: e.target.checked })} />
                {tr("Restaurar el resto y dejar esas ranuras vacías")}
              </label>
            </Alert>
          )}
        </div>
      )}
    </Modal>
  );
}

function CorrectOriginalModal({ bey, onClose }: { bey: Bey; onClose: () => void }) {
  const orig = bey.original;
  const init: Record<string, { partId: number; pieceId: number | null }> = {};
  for (const c of orig?.components ?? []) init[c.slot] = { partId: c.partId, pieceId: c.pieceId };
  const [parts, setParts] = useState(init);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const onError = useErrorHandler();
  const toast = useToast();
  const slots = SLOTS.filter((s) => parts[s] || (orig?.components ?? []).some((c) => c.slot === s) || bey.current.some((c) => c.slot === s));
  const save = async () => {
    setBusy(true);
    try {
      const r = await call('collection.correctOriginal', bey.id, parts as any, note);
      toast('ok', tr("Montaje original corregido (versión {0}). La versión anterior se conserva.", r.version));
      onClose();
    } catch (e) {
      onError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      title={tr("Corregir el registro del montaje original")}
      icon={<Lock size={18} color="var(--ok)" />}
      size="lg"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            {tr("Cancelar")}
          </button>
          <button className="btn primary" disabled={busy || !note.trim()} onClick={save}>
            {tr("Guardar como nueva versión")}
          </button>
        </>
      }
    >
      <div className="stack">
        <Alert>{tr("Úsalo sólo si registraste mal lo que venía de fábrica. No se sobrescribe nada: se crea la versión")} {(orig?.version ?? 0) + 1} {tr("y las anteriores quedan guardadas en el historial.")}</Alert>
        {slots.map((s) => (
          <div key={s} className="slot" style={{ gridTemplateColumns: '120px 1fr 220px' }}>
            <span className="slot-kind">{tr(KIND_LABEL[s])}</span>
            <PartPicker kind={s} value={parts[s]?.partId} onChange={(pid) => setParts((p) => (pid ? { ...p, [s]: { partId: pid, pieceId: p[s]?.partId === pid ? p[s].pieceId : null } } : Object.fromEntries(Object.entries(p).filter(([k]) => k !== s))))} />
            <span className="small muted">{parts[s]?.pieceId ? tr("Mantiene la unidad física registrada") : parts[s] ? tr("Sin unidad física asociada") : ''}</span>
          </div>
        ))}
        <Field label={tr("Motivo de la corrección (obligatorio)")}>
          <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder={tr("Ej.: el pack traía el Ratchet 9-60, no 5-70")} />
        </Field>
      </div>
    </Modal>
  );
}

function SwapModal({ bey, onClose }: { bey: Bey; onClose: () => void }) {
  const { data: beys } = useData(() => call('collection.beyblades', {}), []);
  const [other, setOther] = useState<number | null>(null);
  const [slot, setSlot] = useState<Slot>('bit');
  const onError = useErrorHandler();
  const toast = useToast();
  const o = beys?.find((b) => b.id === other);
  const mine = bey.current.find((c) => c.slot === slot);
  const theirs = o?.current.find((c) => c.slot === slot);
  return (
    <Modal
      title={tr("Intercambiar piezas con otro Beyblade")}
      icon={<ArrowLeftRight size={18} />}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            {tr("Cancelar")}
          </button>
          <button
            className="btn primary"
            disabled={!other || (!mine && !theirs)}
            onClick={async () => {
              try {
                await call('assembly.swap', bey.id, other!, slot);
                toast('ok', tr("Piezas intercambiadas"));
                onClose();
              } catch (e) {
                onError(e);
              }
            }}
          >
            {tr("Intercambiar")}
          </button>
        </>
      }
    >
      <div className="stack">
        <Field label={tr("Ranura")}>
          <select className="input" value={slot} onChange={(e) => setSlot(e.target.value as Slot)}>
            {SLOTS.map((s) => (
              <option key={s} value={s}>
                {tr(KIND_LABEL[s])}
              </option>
            ))}
          </select>
        </Field>
        <Field label={tr("Con el Beyblade")}>
          <select className="input" value={other ?? ''} onChange={(e) => setOther(Number(e.target.value) || null)}>
            <option value="">{tr("Elegir…")}</option>
            {(beys ?? [])
              .filter((b) => b.id !== bey.id)
              .map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} — {b.currentText}
                </option>
              ))}
          </select>
        </Field>
        {other && (
          <div className="diff">
            <div>
              <div className="dl">{bey.name} {tr("recibirá")}</div>
              {theirs ? `${theirs.partName} [${theirs.code}]` : tr("ranura vacía")}
            </div>
            <div>
              <div className="dl">{o?.name} {tr("recibirá")}</div>
              {mine ? `${mine.partName} [${mine.code}]` : tr("ranura vacía")}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

function EditBeyModal({ bey, onClose }: { bey: Bey; onClose: () => void }) {
  const [name, setName] = useState(bey.name);
  const [notes, setNotes] = useState(bey.notes ?? '');
  const [archived, setArchived] = useState(bey.status === 'archived');
  const onError = useErrorHandler();
  return (
    <Modal
      title={tr("Editar datos del Beyblade")}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            {tr("Cancelar")}
          </button>
          <button
            className="btn primary"
            onClick={() =>
              call('collection.updateBeyblade', bey.id, { name, notes, status: archived ? 'archived' : 'active' })
                .then(onClose)
                .catch(onError)
            }
          >
            {tr("Guardar")}
          </button>
        </>
      }
    >
      <div className="stack">
        <Field label={tr("Nombre")}>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label={tr("Notas personales")}>
          <textarea className="input" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        <label className="check">
          <input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} /> {tr("Archivado (se oculta de la colección pero conserva todo)")}
        </label>
      </div>
    </Modal>
  );
}
