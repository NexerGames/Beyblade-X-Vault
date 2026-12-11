import React, { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Package, Pencil, Plus, Trash2 } from 'lucide-react';
import { call } from '../lib/api';
import { useData } from '../lib/hooks';
import { centsToInput, fmtDate, fmtMoney, kindLabel, parseMoney, productTypeLabel } from '../lib/format';
import { Alert, BrandBadge, FavButton, Field, Loading, Modal, StateBadge, TagInput, VaultImg, useConfirm, useErrorHandler, useToast } from '../components/ui';
import { HeroImage } from '../components/images';
import { ConfigChips, LayoutSelect, PartPicker, layoutSlots } from '../components/pickers';
import { KIND_LABEL, PACK_STATUS, PACK_STATUS_LABEL, PRODUCT_TYPES, PRODUCT_TYPE_LABEL, type Slot } from '../../shared/constants';

import { t as tr } from '../i18n';

type Pack = Awaited<ReturnType<typeof call<'collection.pack'>>>;

export function PackDetail() {
  const id = Number(useParams().id);
  const navigate = useNavigate();
  const { data, loading, error } = useData(() => call('collection.pack', id), [id]);
  const { data: tags } = useData(() => call('tags.list'), []);
  const [edit, setEdit] = useState(false);
  const [addBey, setAddBey] = useState(false);
  const onError = useErrorHandler();
  const toast = useToast();
  const confirm = useConfirm();
  if (error) return <div className="page"><Alert kind="danger">{error}</Alert></div>;
  if (loading && !data) return <div className="page"><Loading /></div>;
  if (!data) return null;
  const p = data.pack;

  const remove = async () => {
    let deletePieces = false;
    const ok = await confirm({
      title: tr("Eliminar pack"),
      danger: true,
      typeToConfirm: 'ELIMINAR',
      confirmText: tr("Eliminar pack"),
      message: (
        <div className="stack">
          <div>
            {tr("Se eliminarán el pack")} <b>{p.name}</b> {tr("y sus")} {data.beyblades.length} {tr("Beyblade(s) (con su montaje original). El historial se conserva.")}
          </div>
          <label className="check">
            <input type="checkbox" onChange={(e) => (deletePieces = e.target.checked)} /> {tr("Eliminar también sus")} {data.pieces.length} {tr("piezas físicas del inventario (las que estén montadas en otros Beyblades se conservan)")}
          </label>
          <Alert kind="warn">{tr("Si lo has vendido o perdido, es mejor cambiar el estado del pack en lugar de eliminarlo.")}</Alert>
        </div>
      ),
    });
    if (!ok) return;
    try {
      const r = await call('collection.deletePack', id, { deletePieces });
      toast('ok', tr("Pack eliminado{0}", r.kept.length ? `. Conservadas por estar en uso: ${r.kept.join(', ')}` : ''));
      navigate('/coleccion?tab=packs');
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
        <HeroImage owner="pack" ownerId={id} imageId={p.imageId} ownImage={p.ownImage} fallbackUrl={p.imageUrl} alt={p.name} />
        <div className="stack" style={{ gap: 14 }}>
          <div className="row">
            <h1 style={{ margin: 0, fontSize: 26 }}>{p.name}</h1>
            <FavButton value={p.favorite} onChange={(v) => call('collection.updatePack', id, { favorite: v }).catch(onError)} />
            <BrandBadge brandId={p.brandId} />
            <span className="badge">{tr(PACK_STATUS_LABEL[p.status as keyof typeof PACK_STATUS_LABEL])}</span>
          </div>
          <dl className="kv">
            <dt>{tr("Tipo")}</dt>
            <dd>{productTypeLabel(p.productType)}</dd>
            <dt>{tr("Código / referencia")}</dt>
            <dd>
              <span className="mono">{p.productCode ?? '—'}</span>
              {p.reference ? ` · ${p.reference}` : ''}
            </dd>
            <dt>{tr("Serie")}</dt>
            <dd>{p.series ?? '—'}</dd>
            <dt>{tr("Región")}</dt>
            <dd>{p.region ? tr(p.region) : '—'}</dd>
            <dt>{tr("Compra")}</dt>
            <dd>
              {fmtDate(p.purchaseDate)} · {fmtMoney(p.priceCents, p.currency)} {p.store ? `· ${p.store}` : ''}
            </dd>
            <dt>{tr("Valor estimado")}</dt>
            <dd>{fmtMoney(p.estimatedValueCents, p.currency)}</dd>
            <dt>{tr("Catálogo")}</dt>
            <dd>{p.catalogProductId ? <Link to={`/catalogo/producto/${p.catalogProductId}`}>{tr("Ver producto en el catálogo")}</Link> : <span className="muted">{tr("Registro manual")}</span>}</dd>
            <dt>{tr("Notas")}</dt>
            <dd style={{ whiteSpace: 'pre-wrap' }}>{p.notes || '—'}</dd>
          </dl>
          <div className="field" style={{ maxWidth: 520 }}>
            <label>{tr("Etiquetas")}</label>
            <TagInput value={p.tags.map((t: any) => t.name)} suggestions={(tags ?? []).map((t: any) => t.name)} onChange={(v) => call('tags.set', 'pack', id, v).catch(onError)} />
          </div>
          <div className="row">
            <button className="btn" onClick={() => setEdit(true)}>
              <Pencil size={15} /> {tr("Editar datos")}
            </button>
            <button className="btn" onClick={() => setAddBey(true)}>
              <Plus size={15} /> {tr("Añadir Beyblade al pack")}
            </button>
            <span className="spacer" />
            <button className="btn danger" onClick={remove}>
              <Trash2 size={15} /> {tr("Eliminar pack")}
            </button>
          </div>
        </div>
      </div>

      <div className="grid cols-2">
        <div className="panel">
          <div className="panel-head">
            <h3>{tr("Beyblades del pack")}</h3>
          </div>
          <div className="list">
            {data.beyblades.length === 0 && <div className="muted small">{tr("Sin Beyblades.")}</div>}
            {data.beyblades.map((b) => (
              <div key={b.id} className="list-item clickable" onClick={() => navigate(`/coleccion/beyblade/${b.id}`)}>
                <div className="thumb lg">
                  <VaultImg imageId={b.imageId} url={b.imageUrl} thumb />
                </div>
                <div style={{ flex: 1 }}>
                  <b>{b.name}</b>
                  <div style={{ marginTop: 4 }}>
                    <ConfigChips parts={b.current} changed={b.changedSlots} />
                  </div>
                </div>
                {b.isOriginal ? <span className="badge ok">{tr("Original")}</span> : <span className="badge warn">{tr("Modificado")}</span>}
              </div>
            ))}
          </div>
        </div>
        <div className="panel">
          <div className="panel-head">
            <h3>{tr("Piezas físicas procedentes de este pack")}</h3>
            <span className="muted small">{data.pieces.length}</span>
          </div>
          <div className="table-wrap" style={{ border: 'none' }}>
            <table className="table">
              <tbody>
                {data.pieces.map((pc) => (
                  <tr key={pc.id} className="clickable" onClick={() => navigate(`/inventario/pieza/${pc.id}`)}>
                    <td className="mono">{pc.code}</td>
                    <td>
                      <b>{pc.partName}</b> <span className="muted small">{kindLabel(pc.kind)}</span>
                    </td>
                    <td>
                      <StateBadge state={pc.state} />
                    </td>
                    <td className="small muted">{pc.mountedBeybladeName ?? (pc.originBeybladeId ? '' : tr("pieza suelta"))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
      {edit && <EditPackModal pack={data} onClose={() => setEdit(false)} />}
      {addBey && <AddBeyToPackModal packId={id} onClose={() => setAddBey(false)} />}
    </div>
  );
}

function EditPackModal({ pack, onClose }: { pack: Pack; onClose: () => void }) {
  const p = pack.pack;
  const [f, setF] = useState({
    name: p.name,
    brandId: p.brandId,
    productCode: p.productCode ?? '',
    reference: p.reference ?? '',
    series: p.series ?? '',
    productType: p.productType,
    purchaseDate: p.purchaseDate ?? '',
    price: centsToInput(p.priceCents),
    currency: p.currency,
    store: p.store ?? '',
    region: p.region ?? '',
    status: p.status,
    estimated: centsToInput(p.estimatedValueCents),
    notes: p.notes ?? '',
  });
  const [markPieces, setMarkPieces] = useState(false);
  const onError = useErrorHandler();
  const toast = useToast();
  const set = (k: string, v: any) => setF({ ...f, [k]: v });
  const goneStatus = f.status === 'sold' || f.status === 'lost' || f.status === 'gifted' || f.status === 'traded';
  const save = async () => {
    try {
      await call('collection.updatePack', p.id, {
        name: f.name,
        brandId: f.brandId,
        productCode: f.productCode,
        reference: f.reference,
        series: f.series,
        productType: f.productType,
        purchaseDate: f.purchaseDate,
        priceCents: parseMoney(f.price),
        currency: f.currency,
        store: f.store,
        region: f.region,
        status: f.status,
        estimatedValueCents: parseMoney(f.estimated),
        notes: f.notes,
      });
      if (markPieces && goneStatus) {
        const st = f.status === 'lost' ? 'lost' : 'sold';
        for (const pc of pack.pieces) if (pc.status === 'owned' || pc.status === 'damaged') await call('inventory.setStatus', pc.id, st, `Pack marcado como ${tr(PACK_STATUS_LABEL[f.status as keyof typeof PACK_STATUS_LABEL])}`);
      }
      toast('ok', tr("Pack actualizado"));
      onClose();
    } catch (e) {
      onError(e);
    }
  };
  return (
    <Modal
      title={tr("Editar pack")}
      size="lg"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            {tr("Cancelar")}
          </button>
          <button className="btn primary" onClick={save}>
            {tr("Guardar")}
          </button>
        </>
      }
    >
      <div className="form-grid cols-3">
        <Field label={tr("Nombre")} className="span-2">
          <input className="input" value={f.name} onChange={(e) => set('name', e.target.value)} />
        </Field>
        <Field label={tr("Marca")}>
          <select className="input" value={f.brandId} onChange={(e) => set('brandId', Number(e.target.value))}>
            <option value={1}>{tr("Takara Tomy")}</option>
            <option value={2}>{tr("Hasbro")}</option>
            <option value={3}>{tr("Otra")}</option>
          </select>
        </Field>
        <Field label={tr("Tipo")}>
          <select className="input" value={f.productType} onChange={(e) => set('productType', e.target.value)}>
            {PRODUCT_TYPES.map((t) => (
              <option key={t} value={t}>
                {tr(PRODUCT_TYPE_LABEL[t])}
              </option>
            ))}
          </select>
        </Field>
        <Field label={tr("Código")}>
          <input className="input" value={f.productCode} onChange={(e) => set('productCode', e.target.value)} />
        </Field>
        <Field label={tr("Referencia")}>
          <input className="input" value={f.reference} onChange={(e) => set('reference', e.target.value)} />
        </Field>
        <Field label={tr("Serie")}>
          <input className="input" value={f.series} onChange={(e) => set('series', e.target.value)} />
        </Field>
        <Field label={tr("Región")}>
          <input className="input" value={f.region} onChange={(e) => set('region', e.target.value)} />
        </Field>
        <Field label={tr("Fecha de compra")}>
          <input type="date" className="input" value={f.purchaseDate} onChange={(e) => set('purchaseDate', e.target.value)} />
        </Field>
        <Field label={tr("Precio")}>
          <input className="input" value={f.price} onChange={(e) => set('price', e.target.value)} />
        </Field>
        <Field label={tr("Moneda")}>
          <select className="input" value={f.currency} onChange={(e) => set('currency', e.target.value)}>
            {['EUR', 'USD', 'JPY', 'GBP', 'CAD', 'AUD', 'MXN'].map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </Field>
        <Field label={tr("Tienda")}>
          <input className="input" value={f.store} onChange={(e) => set('store', e.target.value)} />
        </Field>
        <Field label={tr("Estado")}>
          <select className="input" value={f.status} onChange={(e) => set('status', e.target.value)}>
            {PACK_STATUS.map((s) => (
              <option key={s} value={s}>
                {tr(PACK_STATUS_LABEL[s])}
              </option>
            ))}
          </select>
        </Field>
        <Field label={tr("Valor estimado (manual)")}>
          <input className="input" value={f.estimated} onChange={(e) => set('estimated', e.target.value)} />
        </Field>
        <Field label={tr("Notas")} className="span-all">
          <textarea className="input" value={f.notes} onChange={(e) => set('notes', e.target.value)} />
        </Field>
        {goneStatus && (
          <div className="span-all">
            <label className="check">
              <input type="checkbox" checked={markPieces} onChange={(e) => setMarkPieces(e.target.checked)} /> {tr("Marcar también sus piezas como")} {f.status === 'lost' ? 'perdidas' : 'vendidas'} {tr("(se desmontarán)")}
            </label>
          </div>
        )}
      </div>
    </Modal>
  );
}

function AddBeyToPackModal({ packId, onClose }: { packId: number; onClose: () => void }) {
  const [name, setName] = useState('');
  const [layout, setLayout] = useState('basic');
  const [parts, setParts] = useState<Partial<Record<Slot, number | null>>>({});
  const onError = useErrorHandler();
  const navigate = useNavigate();
  return (
    <Modal
      title={tr("Añadir Beyblade al pack")}
      icon={<Package size={18} />}
      size="lg"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            {tr("Cancelar")}
          </button>
          <button
            className="btn primary"
            onClick={async () => {
              try {
                const id = await call('collection.addBeybladeToPack', packId, { name, parts: Object.fromEntries(layoutSlots(layout).filter((s) => parts[s]).map((s) => [s, parts[s]!])) });
                onClose();
                navigate(`/coleccion/beyblade/${id}`);
              } catch (e) {
                onError(e);
              }
            }}
          >
            {tr("Añadir")}
          </button>
        </>
      }
    >
      <div className="stack">
        <div className="form-grid">
          <Field label={tr("Nombre")}>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label={tr("Estructura")}>
            <LayoutSelect value={layout} onChange={setLayout} />
          </Field>
        </div>
        <div className="slots">
          {layoutSlots(layout).map((s) => (
            <div key={s} className="slot" style={{ gridTemplateColumns: '150px 1fr' }}>
              <span className="slot-kind">{tr(KIND_LABEL[s])}</span>
              <PartPicker kind={s} value={parts[s] ?? null} onChange={(id) => setParts({ ...parts, [s]: id })} />
            </div>
          ))}
        </div>
      </div>
    </Modal>
  );
}
