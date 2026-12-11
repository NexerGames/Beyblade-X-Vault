import React, { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Boxes, Download, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { call } from '../lib/api';
import { useData, useDebounced, useLocalState } from '../lib/hooks';
import { fmtDate, fmtDateTime, kindLabel, todayIso } from '../lib/format';
import { Alert, BrandBadge, Empty, Field, Loading, Modal, StateBadge, TagInput, Tabs, VaultImg, useConfirm, useErrorHandler, useToast } from '../components/ui';
import { HeroImage } from '../components/images';
import { PartPicker } from '../components/pickers';
import { HistoryTimeline } from '../components/HistoryTimeline';
import { FAMILY_KINDS, FAMILY_LABEL, KIND_LABEL, PIECE_STATE_LABEL, type Family, type Slot } from '../../shared/constants';

import { t as tr } from '../i18n';

type FamilyTab = Family | 'all';

export function InventoryPage() {
  const [params, setParams] = useSearchParams();
  const fam = (params.get('f') as FamilyTab) ?? 'all';
  const navigate = useNavigate();
  const [mode, setMode] = useLocalState<'units' | 'availability'>('invMode', 'units');
  const [q, setQ] = useState('');
  const dq = useDebounced(q, 150);
  const [state, setState] = useState<string>(params.get('state') ?? '');
  const [brand, setBrand] = useState<number | ''>('');
  const [sort, setSort] = useState<'name' | 'code' | 'date' | 'state'>('name');
  const [adding, setAdding] = useState(false);
  const toast = useToast();
  const onError = useErrorHandler();
  const family = fam === 'all' ? undefined : fam;
  const { data: pieces, loading } = useData(
    () => call('inventory.pieces', { family, search: dq || undefined, state: (state || undefined) as any, brandId: brand || undefined, sort, includeGone: state === 'sold' || state === 'lost' }),
    [fam, dq, state, brand, sort],
  );
  const { data: avail } = useData(() => (mode === 'availability' ? call('inventory.availability', family) : Promise.resolve(null)), [mode, fam]);
  const { data: all } = useData(() => call('inventory.pieces', {}), []);
  const count = (f: Family) => (all ?? []).filter((p) => FAMILY_KINDS[f].includes(p.kind)).length;

  const exportCsv = async () => {
    const file = await call('dialog.save', { defaultPath: 'beyblade-x-inventario.csv', filters: [{ name: 'CSV', extensions: ['csv'] }] });
    if (!file) return;
    try {
      await call('data.exportCsv', 'pieces', file);
      toast('ok', tr("Inventario exportado"));
    } catch (e) {
      onError(e);
    }
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>{tr("Inventario de piezas")}</h1>
          <div className="subtitle">{tr("Cada unidad física tiene su identificador, su pack de origen y su estado.")}</div>
        </div>
        <div className="actions">
          <button className="btn" onClick={exportCsv}>
            <Download size={15} /> {tr("Exportar CSV")}
          </button>
          <button className="btn primary" onClick={() => setAdding(true)}>
            <Plus size={16} /> {tr("Añadir piezas sueltas")}
          </button>
        </div>
      </div>
      <Tabs
        value={fam}
        onChange={(v) => setParams(v === 'all' ? {} : { f: v })}
        items={[
          { key: 'all' as FamilyTab, label: tr("Todas"), count: all?.length },
          ...(['blade', 'ratchet', 'bit', 'other'] as Family[]).map((f) => ({ key: f as FamilyTab, label: tr(FAMILY_LABEL[f]), count: count(f) })),
        ]}
      />
      <div className="toolbar">
        <div className="input-icon" style={{ flex: 1, maxWidth: 380 }}>
          <Search size={15} />
          <input className="input" placeholder={tr("Nombre, abreviatura, código (BIT-B-001), color…")} value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select className="input" value={state} onChange={(e) => setState(e.target.value)}>
          <option value="">{tr("Estados activos")}</option>
          <option value="available">{tr("Disponibles (libres o dañadas)")}</option>
          {Object.entries(PIECE_STATE_LABEL).map(([k, v]) => (
            <option key={k} value={k}>
              {tr(v)}
            </option>
          ))}
        </select>
        <select className="input" value={brand} onChange={(e) => setBrand(e.target.value ? Number(e.target.value) : '')}>
          <option value="">{tr("Todas las marcas")}</option>
          <option value="1">{tr("Takara Tomy")}</option>
          <option value="2">{tr("Hasbro")}</option>
        </select>
        {mode === 'units' && (
          <select className="input" value={sort} onChange={(e) => setSort(e.target.value as any)}>
            <option value="name">{tr("Ordenar por nombre")}</option>
            <option value="code">{tr("Por identificador")}</option>
            <option value="state">{tr("Por estado")}</option>
            <option value="date">{tr("Más recientes")}</option>
          </select>
        )}
        <span className="spacer" />
        <div className="btn-group">
          <button className={`btn ${mode === 'units' ? 'active' : ''}`} onClick={() => setMode('units')}>
            {tr("Unidades")}
          </button>
          <button className={`btn ${mode === 'availability' ? 'active' : ''}`} onClick={() => setMode('availability')}>
            {tr("Disponibilidad")}
          </button>
        </div>
      </div>

      {mode === 'availability' ? (
        !avail ? (
          <Loading />
        ) : avail.length === 0 ? (
          <Empty icon={<Boxes size={24} />} title={tr("Sin piezas")} />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th></th>
                  <th>{tr("Pieza")}</th>
                  <th>{tr("Tipo")}</th>
                  <th>{tr("Total")}</th>
                  <th>{tr("Libres")}</th>
                  <th>{tr("Montadas")}</th>
                  <th>{tr("Reservadas")}</th>
                  <th>{tr("Dañadas")}</th>
                  <th>{tr("Unidades")}</th>
                </tr>
              </thead>
              <tbody>
                {avail.map((a: any) => (
                  <tr key={a.partId} className="clickable" onClick={() => navigate(`/catalogo/pieza/${a.partId}`)}>
                    <td style={{ width: 52 }}>
                      <div className="thumb" style={{ width: 36, height: 36 }}>
                        <VaultImg imageId={a.imageId} url={a.imageUrl} thumb icon={<span />} />
                      </div>
                    </td>
                    <td>
                      <b>{a.name}</b> {a.abbreviation && <span className="abbr">{a.abbreviation}</span>}
                    </td>
                    <td>{kindLabel(a.kind)}</td>
                    <td>
                      <b>{a.total}</b>
                    </td>
                    <td>{a.free ? <span className="badge free">{a.free}</span> : <span className="muted">0</span>}</td>
                    <td>{a.mounted || <span className="muted">0</span>}</td>
                    <td>{a.reserved || <span className="muted">0</span>}</td>
                    <td>{a.damaged || <span className="muted">0</span>}</td>
                    <td className="small muted">{a.pieces.slice(0, 6).map((p: any) => p.code).join(', ')}{a.pieces.length > 6 ? '…' : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : loading && !pieces ? (
        <Loading />
      ) : !pieces?.length ? (
        <Empty icon={<Boxes size={24} />} title={tr("No hay piezas con estos criterios")} action={<button className="btn" onClick={() => setAdding(true)}>{tr("Añadir piezas sueltas")}</button>} />
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th></th>
                <th>{tr("Identificador")}</th>
                <th>{tr("Pieza")}</th>
                <th>{tr("Tipo")}</th>
                <th>{tr("Marca")}</th>
                <th>{tr("Color")}</th>
                <th>{tr("Estado")}</th>
                <th>{tr("Montada en / reservada")}</th>
                <th>{tr("Pack de origen")}</th>
                <th>{tr("Ubicación")}</th>
              </tr>
            </thead>
            <tbody>
              {pieces.map((p) => (
                <tr key={p.id} className="clickable" onClick={() => navigate(`/inventario/pieza/${p.id}`)}>
                  <td style={{ width: 52 }}>
                    <div className="thumb" style={{ width: 36, height: 36 }}>
                      <VaultImg imageId={p.imageId ?? p.partImageId} url={p.partImageUrl} thumb icon={<span />} />
                    </div>
                  </td>
                  <td className="mono">{p.code}</td>
                  <td>
                    <b>{p.partName}</b> {p.abbreviation && <span className="abbr">{p.abbreviation}</span>}
                  </td>
                  <td>{kindLabel(p.kind)}</td>
                  <td>
                    <BrandBadge brandId={p.brandId} />
                  </td>
                  <td>{p.color ?? <span className="muted">—</span>}</td>
                  <td>
                    <StateBadge state={p.state} />
                  </td>
                  <td>{p.mountedBeybladeName ?? (p.reservedBuildName ? tr("Build “{0}”", p.reservedBuildName) : <span className="muted">—</span>)}</td>
                  <td className="muted">{p.originPackName ?? '—'}</td>
                  <td className="muted">{p.location ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {adding && <AddPiecesModal defaultKind={fam === 'ratchet' ? 'ratchet' : fam === 'bit' ? 'bit' : 'blade'} onClose={() => setAdding(false)} />}
    </div>
  );
}

function AddPiecesModal({ defaultKind, onClose }: { defaultKind: Slot; onClose: () => void }) {
  const [kind, setKind] = useState<Slot>(defaultKind);
  const [partId, setPartId] = useState<number | null>(null);
  const [f, setF] = useState({ brandId: 1, quantity: 1, color: '', acquiredDate: todayIso(), location: '', notes: '', originPackId: '' as number | '' });
  const { data: packs } = useData(() => call('collection.packs', {}), []);
  const onError = useErrorHandler();
  const toast = useToast();
  const save = async () => {
    try {
      const r = await call('inventory.addPieces', { partId: partId!, brandId: f.brandId, quantity: f.quantity, color: f.color, acquiredDate: f.acquiredDate, location: f.location, notes: f.notes, originPackId: f.originPackId || null });
      toast('ok', tr("Añadidas: {0}", r.map((x) => x.code).join(', ')));
      onClose();
    } catch (e) {
      onError(e);
    }
  };
  return (
    <Modal
      title={tr("Añadir piezas sueltas")}
      onClose={onClose}
      size="lg"
      footer={
        <>
          <button className="btn" onClick={onClose}>
            {tr("Cancelar")}
          </button>
          <button className="btn primary" disabled={!partId} onClick={save}>
            {tr("Añadir")} {f.quantity > 1 ? `${f.quantity} unidades` : 'unidad'}
          </button>
        </>
      }
    >
      <div className="form-grid">
        <Field label={tr("Tipo de pieza")}>
          <select className="input" value={kind} onChange={(e) => (setKind(e.target.value as Slot), setPartId(null))}>
            {Object.entries(KIND_LABEL)
              .filter(([k]) => k !== 'other')
              .map(([k, l]) => (
                <option key={k} value={k}>
                  {tr(l)}
                </option>
              ))}
          </select>
        </Field>
        <Field label={tr("Pieza")}>
          <PartPicker kind={kind} value={partId} onChange={(id) => setPartId(id)} />
        </Field>
        <Field label={tr("Marca")}>
          <select className="input" value={f.brandId} onChange={(e) => setF({ ...f, brandId: Number(e.target.value) })}>
            <option value={1}>{tr("Takara Tomy")}</option>
            <option value={2}>{tr("Hasbro")}</option>
            <option value={3}>{tr("Otra")}</option>
          </select>
        </Field>
        <Field label={tr("Cantidad")} hint={tr("Cada unidad recibe su propio identificador")}>
          <input type="number" min={1} max={50} className="input" value={f.quantity} onChange={(e) => setF({ ...f, quantity: Math.max(1, Math.min(50, Number(e.target.value) || 1)) })} />
        </Field>
        <Field label={tr("Color")}>
          <input className="input" value={f.color} onChange={(e) => setF({ ...f, color: e.target.value })} />
        </Field>
        <Field label={tr("Fecha de adquisición")}>
          <input type="date" className="input" value={f.acquiredDate} onChange={(e) => setF({ ...f, acquiredDate: e.target.value })} />
        </Field>
        <Field label={tr("Pack de origen (opcional)")}>
          <select className="input" value={f.originPackId} onChange={(e) => setF({ ...f, originPackId: e.target.value ? Number(e.target.value) : '' })}>
            <option value="">{tr("— Ninguno —")}</option>
            {(packs ?? []).map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label={tr("Ubicación física")}>
          <input className="input" value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} placeholder={tr("Caja azul, estuche…")} />
        </Field>
        <Field label={tr("Notas")} className="span-all">
          <textarea className="input" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} />
        </Field>
      </div>
    </Modal>
  );
}

export function PieceDetailPage() {
  const id = Number(useParams().id);
  const navigate = useNavigate();
  const { data, loading, error } = useData(() => call('inventory.piece', id), [id]);
  const { data: tags } = useData(() => call('tags.list'), []);
  const { data: pieceTags } = useData(() => call('tags.get', 'piece', id), [id]);
  const [editing, setEditing] = useState(false);
  const onError = useErrorHandler();
  const toast = useToast();
  const confirm = useConfirm();
  if (error) return <div className="page"><Alert kind="danger">{error}</Alert></div>;
  if (loading && !data) return <div className="page"><Loading /></div>;
  if (!data) return null;
  const p = data.piece;

  const setStatus = async (status: 'owned' | 'damaged' | 'sold' | 'lost') => {
    if (status === 'sold' || status === 'lost') {
      const ok = await confirm({
        title: status === 'sold' ? tr("Marcar como vendida") : tr("Marcar como perdida"),
        message: (
          <div className="stack">
            <div>
              <b>{p.code}</b> ({p.partName}{tr(") dejará de estar disponible. Seguirá registrada con todo su historial.")}
            </div>
            {p.mountedBeybladeName && <Alert kind="warn">{tr("Ahora está montada en")} {p.mountedBeybladeName}{tr(": se desmontará y esa ranura quedará vacía.")}</Alert>}
            {p.reservedBuildName && <Alert kind="warn">{tr("Se liberará la reserva de la build “")}{p.reservedBuildName}”.</Alert>}
          </div>
        ),
        confirmText: tr("Confirmar"),
        danger: true,
      });
      if (!ok) return;
    }
    try {
      await call('inventory.setStatus', id, status);
      toast('ok', tr("Estado actualizado"));
    } catch (e) {
      onError(e);
    }
  };

  const remove = async () => {
    if (!(await confirm({ title: tr("Eliminar pieza"), danger: true, confirmText: tr("Eliminar"), message: tr("¿Eliminar {0} del inventario? Úsalo sólo si la registraste por error. Si la has vendido o perdido, márcala así para conservar su historial.", p.code) }))) return;
    try {
      await call('inventory.deletePiece', id);
      toast('ok', tr("Pieza eliminada"));
      navigate('/inventario');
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
        <HeroImage owner="piece" ownerId={id} imageId={p.imageId ?? p.partImageId} ownImage={!!p.imageId} fallbackUrl={p.partImageUrl} alt={p.partName} />
        <div className="stack" style={{ gap: 14 }}>
          <div className="row">
            <span className="mono" style={{ fontSize: 15, padding: '3px 10px', borderRadius: 8, background: 'var(--surface-2)', border: '1px solid var(--border)' }}>
              {p.code}
            </span>
            <h1 style={{ margin: 0, fontSize: 26 }}>{p.partName}</h1>
            {p.abbreviation && <span className="abbr">{p.abbreviation}</span>}
            <StateBadge state={p.state} />
            <BrandBadge brandId={p.brandId} />
          </div>
          <dl className="kv">
            <dt>{tr("Tipo")}</dt>
            <dd>{kindLabel(p.kind)}</dd>
            <dt>{tr("Pieza del catálogo")}</dt>
            <dd>
              <Link to={`/catalogo/pieza/${p.partId}`}>{p.partName}</Link>
            </dd>
            <dt>{tr("Montada en")}</dt>
            <dd>{p.mountedBeybladeId ? <Link to={`/coleccion/beyblade/${p.mountedBeybladeId}`}>{p.mountedBeybladeName}</Link> : '—'}</dd>
            <dt>{tr("Reservada por")}</dt>
            <dd>{p.reservedBuildId ? <Link to={`/builds/${p.reservedBuildId}`}>{p.reservedBuildName}</Link> : '—'}</dd>
            <dt>{tr("Pack de origen")}</dt>
            <dd>{p.originPackId ? <Link to={`/coleccion/pack/${p.originPackId}`}>{p.originPackName}</Link> : '—'}</dd>
            <dt>{tr("Beyblade de origen")}</dt>
            <dd>{p.originBeybladeId ? <Link to={`/coleccion/beyblade/${p.originBeybladeId}`}>{p.originBeybladeName}</Link> : tr("Pieza suelta")}</dd>
            <dt>{tr("Color")}</dt>
            <dd>{p.color ?? '—'}</dd>
            <dt>{tr("Adquirida")}</dt>
            <dd>{fmtDate(p.acquiredDate)}</dd>
            <dt>{tr("Ubicación física")}</dt>
            <dd>{p.location ?? '—'}</dd>
            <dt>{tr("Registrada")}</dt>
            <dd>{fmtDateTime(p.createdAt)}</dd>
            <dt>{tr("Notas")}</dt>
            <dd style={{ whiteSpace: 'pre-wrap' }}>{p.notes ?? '—'}</dd>
          </dl>
          <div className="field" style={{ maxWidth: 520 }}>
            <label>{tr("Etiquetas")}</label>
            <TagInput value={pieceTags ?? []} suggestions={(tags ?? []).map((t: any) => t.name)} onChange={(v) => call('tags.set', 'piece', id, v).catch(onError)} />
          </div>
          <div className="row">
            <button className="btn" onClick={() => setEditing(true)}>
              <Pencil size={15} /> {tr("Editar")}
            </button>
            {p.status !== 'owned' && (
              <button className="btn" onClick={() => setStatus('owned')}>
                {tr("Marcar en buen estado")}
              </button>
            )}
            {p.status !== 'damaged' && p.status !== 'sold' && p.status !== 'lost' && (
              <button className="btn" onClick={() => setStatus('damaged')}>
                {tr("Marcar dañada")}
              </button>
            )}
            {p.status !== 'sold' && (
              <button className="btn" onClick={() => setStatus('sold')}>
                {tr("Marcar vendida")}
              </button>
            )}
            {p.status !== 'lost' && (
              <button className="btn" onClick={() => setStatus('lost')}>
                {tr("Marcar perdida")}
              </button>
            )}
            <span className="spacer" />
            <button className="btn danger" onClick={remove}>
              <Trash2 size={15} /> {tr("Eliminar")}
            </button>
          </div>
        </div>
      </div>
      <div className="panel">
        <div className="panel-head">
          <h3>{tr("Historial de esta unidad")}</h3>
        </div>
        <HistoryTimeline items={data.history} />
      </div>
      {editing && <EditPieceModal piece={p} onClose={() => setEditing(false)} />}
    </div>
  );
}

function EditPieceModal({ piece, onClose }: { piece: any; onClose: () => void }) {
  const [f, setF] = useState({ color: piece.color ?? '', location: piece.location ?? '', notes: piece.notes ?? '', acquiredDate: piece.acquiredDate ?? '', brandId: piece.brandId, partId: piece.partId as number | null });
  const onError = useErrorHandler();
  return (
    <Modal
      title={tr("Editar {0}", piece.code)}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            {tr("Cancelar")}
          </button>
          <button
            className="btn primary"
            onClick={() =>
              call('inventory.updatePiece', piece.id, { ...f, partId: f.partId ?? undefined })
                .then(onClose)
                .catch(onError)
            }
          >
            {tr("Guardar")}
          </button>
        </>
      }
    >
      <div className="form-grid">
        <Field label={tr("Identificación (pieza del catálogo)")} className="span-all" hint={tr("Sólo si la identificaste mal. Debe estar desmontada.")}>
          <PartPicker kind={piece.kind} value={f.partId} onChange={(id) => setF({ ...f, partId: id })} />
        </Field>
        <Field label={tr("Marca")}>
          <select className="input" value={f.brandId} onChange={(e) => setF({ ...f, brandId: Number(e.target.value) })}>
            <option value={1}>{tr("Takara Tomy")}</option>
            <option value={2}>{tr("Hasbro")}</option>
            <option value={3}>{tr("Otra")}</option>
          </select>
        </Field>
        <Field label={tr("Color")}>
          <input className="input" value={f.color} onChange={(e) => setF({ ...f, color: e.target.value })} />
        </Field>
        <Field label={tr("Fecha de adquisición")}>
          <input type="date" className="input" value={f.acquiredDate} onChange={(e) => setF({ ...f, acquiredDate: e.target.value })} />
        </Field>
        <Field label={tr("Ubicación física")}>
          <input className="input" value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} />
        </Field>
        <Field label={tr("Notas")} className="span-all">
          <textarea className="input" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} />
        </Field>
      </div>
    </Modal>
  );
}
