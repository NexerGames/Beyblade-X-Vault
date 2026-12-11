import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Check, ChevronRight, Dice5, Library, PackagePlus, PenLine, Plus, Search, Trash2 } from 'lucide-react';
import { call } from '../lib/api';
import { useData, useDebounced } from '../lib/hooks';
import { parseMoney, productTypeLabel, todayIso } from '../lib/format';
import { Alert, BrandBadge, Empty, Field, Loading, VaultImg, VerificationBadge, useErrorHandler, useToast } from '../components/ui';
import { LayoutSelect, PartPicker, layoutSlots } from '../components/pickers';
import { KIND_LABEL, PACK_STATUS, PACK_STATUS_LABEL, PRODUCT_TYPES, PRODUCT_TYPE_LABEL, layoutForSlots, type Slot } from '../../shared/constants';
import { ImageUploadButton } from '../components/images';

import { t as tr } from '../i18n';

interface BeyDraft {
  key: number;
  include: boolean;
  name: string;
  catalogBeybladeId: number | null;
  layout: string;
  parts: Partial<Record<Slot, number | null>>;
  colors: Partial<Record<Slot, string>>;
  variant?: string | null;
  random?: boolean;
}
interface ExtraDraft {
  key: number;
  partId: number | null;
  kind: Slot;
  quantity: number;
  color: string;
}

let k = 1;
const newBey = (): BeyDraft => ({ key: k++, include: true, name: '', catalogBeybladeId: null, layout: 'basic', parts: {}, colors: {} });

export function AddPack() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const single = params.get('tipo') === 'single';
  const preselected = Number(params.get('producto')) || null;
  const [step, setStep] = useState<1 | 2>(preselected ? 2 : 1);
  const [mode, setMode] = useState<'catalog' | 'manual'>('catalog');
  const [productId, setProductId] = useState<number | null>(preselected);

  return (
    <div className="page" style={{ maxWidth: 1180 }}>
      <button className="back-link" onClick={() => (step === 2 ? setStep(1) : navigate(-1))}>
        <ArrowLeft size={14} /> {step === 2 ? tr("Elegir otro producto") : tr("Volver")}
      </button>
      <div className="page-head">
        <div>
          <h1>{single ? tr("Añadir un Beyblade") : tr("Añadir pack")}</h1>
          <div className="subtitle">{tr("Registra exactamente lo que trae tu producto. El montaje original quedará guardado de forma permanente.")}</div>
        </div>
      </div>
      <div className="steps">
        <div className={`step ${step === 1 ? 'active' : 'done'}`}>
          <span className="num">{step > 1 ? <Check size={13} /> : 1}</span> {tr("Producto")}
        </div>
        <div className="step-sep" />
        <div className={`step ${step === 2 ? 'active' : ''}`}>
          <span className="num">2</span> {tr("Contenido y compra")}
        </div>
      </div>
      {step === 1 ? (
        <ChooseProduct
          onCatalog={(id) => (setMode('catalog'), setProductId(id), setStep(2))}
          onManual={() => (setMode('manual'), setProductId(null), setStep(2))}
        />
      ) : (
        <PackForm mode={mode} productId={productId} single={single} />
      )}
    </div>
  );
}

function ChooseProduct({ onCatalog, onManual }: { onCatalog: (id: number) => void; onManual: () => void }) {
  const [q, setQ] = useState('');
  const dq = useDebounced(q, 150);
  const [brand, setBrand] = useState<number | ''>('');
  const { data, loading } = useData(() => call('catalog.products', { search: dq || undefined, brandId: brand || undefined, limit: 120 }), [dq, brand]);
  return (
    <div className="stack">
      <div className="toolbar" style={{ marginBottom: 0 }}>
        <div className="input-icon" style={{ flex: 1 }}>
          <Search size={15} />
          <input className="input" autoFocus placeholder={tr("Busca el pack: nombre, código (BX-01, UX-12, F9580…) o Beyblade que contiene")} value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select className="input" value={brand} onChange={(e) => setBrand(e.target.value ? Number(e.target.value) : '')}>
          <option value="">{tr("Ambas marcas")}</option>
          <option value="1">{tr("Takara Tomy")}</option>
          <option value="2">{tr("Hasbro")}</option>
        </select>
        <button className="btn" onClick={onManual}>
          <PenLine size={15} /> {tr("Añadir pack manualmente")}
        </button>
      </div>
      {loading && !data ? (
        <Loading />
      ) : !data?.length ? (
        <Empty icon={<Library size={24} />} title={tr("No está en el catálogo")} action={<button className="btn primary" onClick={onManual}><PenLine size={15} /> {tr("Añadir pack manualmente")}</button>}>
          {tr("Puedes registrarlo a mano o actualizar el catálogo desde “Actualizar catálogo”.")}
        </Empty>
      ) : (
        <div className="card">
          <div className="list" style={{ padding: 6 }}>
            {data.map((p) => (
              <div key={p.id} className="list-item clickable" onClick={() => onCatalog(p.id)}>
                <div className="thumb lg">
                  <VaultImg imageId={p.imageId} url={p.imageUrl} thumb />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="row" style={{ gap: 8 }}>
                    <b>{p.name}</b>
                    {p.productCode && <span className="mono muted">{p.productCode}</span>}
                    {p.ownedCount > 0 && <span className="badge accent">{tr("Ya tienes")} {p.ownedCount}</span>}
                  </div>
                  <div className="small muted">
                    {productTypeLabel(p.productType)} · {p.componentCount} {tr("componente(s)")}{p.releaseDate ? ` · ${p.releaseDate}` : ''}
                    {p.jpName && p.jpName !== p.name ? ` · ${p.jpName}` : ''}
                  </div>
                </div>
                {p.verification !== 'complete' && <VerificationBadge v={p.verification} />}
                <BrandBadge brandId={p.brandId} />
                <ChevronRight size={16} color="var(--muted)" />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function PackForm({ mode, productId, single }: { mode: 'catalog' | 'manual'; productId: number | null; single: boolean }) {
  const navigate = useNavigate();
  const onError = useErrorHandler();
  const toast = useToast();
  const { data: prod } = useData(() => (productId ? call('catalog.product', productId) : Promise.resolve(null)), [productId]);
  const [header, setHeader] = useState({ name: '', brandId: 1, productCode: '', reference: '', series: 'Beyblade X', productType: single ? 'single' : 'starter', region: '' });
  const [purchase, setPurchase] = useState({ purchaseDate: todayIso(), price: '', currency: localStorage.getItem('bxv:currency') || 'EUR', store: '', status: 'in_collection', notes: '', estimated: '' });
  const [beys, setBeys] = useState<BeyDraft[]>(mode === 'manual' ? [newBey()] : []);
  const [extras, setExtras] = useState<ExtraDraft[]>([]);
  const [saveToCatalog, setSaveToCatalog] = useState(false);
  const [imageId, setImageId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const isRandom = prod?.product.productType === 'random_booster' || prod?.contents.some((c) => c.isRandom);

  useEffect(() => {
    if (!prod) return;
    const p = prod.product;
    setHeader({ name: p.name, brandId: p.brandId, productCode: p.productCode ?? '', reference: '', series: p.series ?? tr("Beyblade X"), productType: p.productType, region: p.region ?? '' });
    const drafts: BeyDraft[] = [];
    const random = p.productType === 'random_booster' || prod.contents.some((c) => c.isRandom);
    prod.contents.forEach((c, i) => {
      if (!c.beyblade) return;
      const parts: Partial<Record<Slot, number>> = {};
      for (const bp of c.beyblade.parts) parts[bp.slot] = bp.partId;
      const qty = random ? 1 : c.quantity;
      for (let n = 0; n < qty; n++)
        drafts.push({
          key: k++,
          include: !random || i === 0,
          name: p.brandId === 2 && c.beyblade.westernName ? c.beyblade.westernName : c.beyblade.name,
          catalogBeybladeId: c.beyblade.id,
          layout: layoutForSlots(c.beyblade.parts.map((x) => x.slot)),
          parts,
          colors: {},
          variant: c.variantCode,
          random,
        });
    });
    setBeys(drafts);
    setExtras(prod.contents.filter((c) => c.part).map((c) => ({ key: k++, partId: c.part!.id, kind: c.part!.kind as Slot, quantity: c.quantity, color: '' })));
  }, [prod]);

  const included = beys.filter((b) => b.include);
  const problems = useMemo(() => {
    const out: string[] = [];
    if (!header.name.trim()) out.push('Falta el nombre del pack');
    if (!included.length && !extras.some((e) => e.partId)) out.push('El pack debe incluir al menos un Beyblade o una pieza');
    for (const b of included) {
      if (!b.name.trim()) out.push('Hay un Beyblade sin nombre');
      if (!Object.values(b.parts).some(Boolean)) out.push(`${b.name || 'Un Beyblade'} no tiene piezas`);
    }
    if (purchase.price && parseMoney(purchase.price) === null) out.push('Precio no válido');
    return out;
  }, [header, included, extras, purchase]);

  const save = async () => {
    setBusy(true);
    try {
      const r = await call('collection.registerPack', {
        catalogProductId: productId,
        name: header.name,
        brandId: header.brandId,
        productCode: header.productCode || null,
        reference: header.reference || null,
        series: header.series || null,
        productType: header.productType,
        region: header.region || null,
        purchaseDate: purchase.purchaseDate || null,
        priceCents: parseMoney(purchase.price),
        currency: purchase.currency,
        store: purchase.store || null,
        status: purchase.status,
        estimatedValueCents: parseMoney(purchase.estimated),
        notes: purchase.notes || null,
        imageId,
        saveToCatalog: mode === 'manual' && saveToCatalog,
        beyblades: included.map((b) => ({
          name: b.name,
          catalogBeybladeId: b.catalogBeybladeId,
          parts: Object.fromEntries(layoutSlots(b.layout).filter((s) => b.parts[s]).map((s) => [s, b.parts[s]!])),
          colors: b.colors,
        })),
        extraParts: extras.filter((e) => e.partId).map((e) => ({ partId: e.partId!, quantity: e.quantity, color: e.color || null })),
      });
      toast('ok', tr("Pack añadido: {0} piezas físicas registradas ({1}{2})", r.pieceCodes.length, r.pieceCodes.slice(0, 4).join(', '), r.pieceCodes.length > 4 ? '…' : ''));
      navigate(r.beybladeIds.length === 1 ? `/coleccion/beyblade/${r.beybladeIds[0]}` : `/coleccion/pack/${r.packId}`);
    } catch (e) {
      onError(e);
    } finally {
      setBusy(false);
    }
  };

  if (mode === 'catalog' && !prod) return <Loading />;
  const updateBey = (key: number, patch: Partial<BeyDraft>) => setBeys((bs) => bs.map((b) => (b.key === key ? { ...b, ...patch } : b)));

  return (
    <div className="grid" style={{ gridTemplateColumns: '1.6fr 1fr', alignItems: 'start' }}>
      <div className="stack">
        <div className="panel">
          <div className="panel-head">
            <h2>{mode === 'catalog' ? tr("Producto del catálogo") : tr("Datos del pack")}</h2>
            {prod && <VerificationBadge v={prod.product.verification} />}
          </div>
          {prod && prod.product.verification === 'pending' && (
            <div style={{ marginBottom: 12 }}>
              <Alert kind="warn">{tr("Este producto está pendiente de verificar en el catálogo. Revisa que las piezas coinciden con las de tu caja.")}</Alert>
            </div>
          )}
          <div className="form-grid">
            <Field label={tr("Nombre del pack")} className="span-2">
              <input className="input" value={header.name} onChange={(e) => setHeader({ ...header, name: e.target.value })} placeholder={tr("Ej.: Starter WizardRod 5-70DB")} />
            </Field>
            <Field label={tr("Marca")}>
              <select className="input" value={header.brandId} onChange={(e) => setHeader({ ...header, brandId: Number(e.target.value) })}>
                <option value={1}>{tr("Takara Tomy")}</option>
                <option value={2}>{tr("Hasbro")}</option>
                <option value={3}>{tr("Otra / Desconocida")}</option>
              </select>
            </Field>
            <Field label={tr("Tipo de producto")}>
              <select className="input" value={header.productType} onChange={(e) => setHeader({ ...header, productType: e.target.value })}>
                {PRODUCT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {tr(PRODUCT_TYPE_LABEL[t])}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={tr("Código del pack")}>
              <input className="input" value={header.productCode} onChange={(e) => setHeader({ ...header, productCode: e.target.value })} placeholder={tr("BX-01, F9580…")} />
            </Field>
            <Field label={tr("Referencia del producto")} hint={tr("EAN, referencia de la caja…")}>
              <input className="input" value={header.reference} onChange={(e) => setHeader({ ...header, reference: e.target.value })} />
            </Field>
            <Field label={tr("Línea / serie")}>
              <input className="input" value={header.series} onChange={(e) => setHeader({ ...header, series: e.target.value })} />
            </Field>
            <Field label={tr("País o región de la versión")}>
              <input className="input" value={header.region} onChange={(e) => setHeader({ ...header, region: e.target.value })} placeholder={tr("Japón, España, EE. UU.…")} />
            </Field>
          </div>
        </div>

        <div className="panel">
          <div className="panel-head">
            <h2>{tr("Beyblades incluidos y montaje original")}</h2>
            <div className="actions">
              <button className="btn sm" onClick={() => setBeys([...beys, newBey()])}>
                <Plus size={14} /> {tr("Añadir Beyblade")}
              </button>
            </div>
          </div>
          {isRandom && (
            <div style={{ marginBottom: 12 }}>
              <Alert>
                <Dice5 size={14} style={{ verticalAlign: -2 }} /> {tr("Es un producto aleatorio: marca el Beyblade que te ha tocado.")}
              </Alert>
            </div>
          )}
          <div className="stack">
            {beys.length === 0 && <div className="muted small">{tr("Este producto no incluye Beyblades montados. Puedes añadir uno o registrar sólo piezas sueltas.")}</div>}
            {beys.map((b) => (
              <div key={b.key} className={`select-card ${b.include ? 'selected' : ''}`} style={{ flexDirection: 'column', alignItems: 'stretch', cursor: 'default' }}>
                <div className="row nowrap">
                  <label className="check">
                    <input type={b.random ? 'radio' : 'checkbox'} name="random-pick" checked={b.include} onChange={(e) => (b.random ? setBeys((bs) => bs.map((x) => ({ ...x, include: x.key === b.key }))) : updateBey(b.key, { include: e.target.checked }))} />
                  </label>
                  {b.variant && <span className="badge accent">{b.variant}</span>}
                  <input className="input" style={{ fontWeight: 600 }} value={b.name} placeholder={tr("Nombre del Beyblade")} onChange={(e) => updateBey(b.key, { name: e.target.value })} />
                  <div style={{ width: 300 }}>
                    <LayoutSelect value={b.layout} onChange={(l) => updateBey(b.key, { layout: l })} />
                  </div>
                  {!b.catalogBeybladeId && (
                    <button className="btn sm icon ghost" title={tr("Quitar")} onClick={() => setBeys(beys.filter((x) => x.key !== b.key))}>
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
                {b.include && (
                  <div className="slots" style={{ marginTop: 10 }}>
                    {layoutSlots(b.layout).map((s) => (
                      <div key={s} className="slot" style={{ gridTemplateColumns: '150px 1fr 140px', background: 'var(--surface)' }}>
                        <span className="slot-kind">{tr(KIND_LABEL[s])}</span>
                        <PartPicker kind={s} value={b.parts[s] ?? null} onChange={(id) => updateBey(b.key, { parts: { ...b.parts, [s]: id } })} />
                        <input className="input sm" placeholder={tr("Color (opcional)")} value={b.colors[s] ?? ''} onChange={(e) => updateBey(b.key, { colors: { ...b.colors, [s]: e.target.value } })} />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="panel">
          <div className="panel-head">
            <h2>{tr("Piezas adicionales sueltas")}</h2>
            <div className="actions">
              <button className="btn sm" onClick={() => setExtras([...extras, { key: k++, partId: null, kind: 'bit', quantity: 1, color: '' }])}>
                <Plus size={14} /> {tr("Añadir pieza")}
              </button>
            </div>
          </div>
          {extras.length === 0 ? (
            <div className="muted small">{tr("Ninguna. Usa “Añadir pieza” si el pack trae piezas que no van montadas.")}</div>
          ) : (
            <div className="slots">
              {extras.map((e) => (
                <div key={e.key} className="slot" style={{ gridTemplateColumns: '170px 1fr 80px 120px auto' }}>
                  <select className="input sm" value={e.kind} onChange={(ev) => setExtras(extras.map((x) => (x.key === e.key ? { ...x, kind: ev.target.value as Slot, partId: null } : x)))}>
                    {Object.entries(KIND_LABEL)
                      .filter(([key]) => key !== 'other')
                      .map(([key, l]) => (
                        <option key={key} value={key}>
                          {tr(l)}
                        </option>
                      ))}
                  </select>
                  <PartPicker kind={e.kind} value={e.partId} onChange={(id) => setExtras(extras.map((x) => (x.key === e.key ? { ...x, partId: id } : x)))} />
                  <input className="input sm" type="number" min={1} max={50} value={e.quantity} onChange={(ev) => setExtras(extras.map((x) => (x.key === e.key ? { ...x, quantity: Math.max(1, Number(ev.target.value) || 1) } : x)))} title={tr("Cantidad")} />
                  <input className="input sm" placeholder={tr("Color")} value={e.color} onChange={(ev) => setExtras(extras.map((x) => (x.key === e.key ? { ...x, color: ev.target.value } : x)))} />
                  <button className="btn sm icon ghost" onClick={() => setExtras(extras.filter((x) => x.key !== e.key))}>
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="stack" style={{ position: 'sticky', top: 0 }}>
        <div className="panel">
          <div className="panel-head">
            <h2>{tr("Compra (opcional)")}</h2>
          </div>
          <div className="form-grid">
            <Field label={tr("Fecha de compra")}>
              <input type="date" className="input" value={purchase.purchaseDate} onChange={(e) => setPurchase({ ...purchase, purchaseDate: e.target.value })} />
            </Field>
            <Field label={tr("Precio")}>
              <div className="row nowrap">
                <input className="input" value={purchase.price} placeholder="19,99" onChange={(e) => setPurchase({ ...purchase, price: e.target.value })} />
                <select className="input" style={{ width: 86 }} value={purchase.currency} onChange={(e) => setPurchase({ ...purchase, currency: e.target.value })}>
                  {['EUR', 'USD', 'JPY', 'GBP', 'CAD', 'AUD', 'MXN'].map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </div>
            </Field>
            <Field label={tr("Tienda")} className="span-2">
              <input className="input" value={purchase.store} onChange={(e) => setPurchase({ ...purchase, store: e.target.value })} />
            </Field>
            <Field label={tr("Estado")}>
              <select className="input" value={purchase.status} onChange={(e) => setPurchase({ ...purchase, status: e.target.value })}>
                {PACK_STATUS.map((s) => (
                  <option key={s} value={s}>
                    {tr(PACK_STATUS_LABEL[s])}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={tr("Valor estimado")} hint={tr("Opcional y manual")}>
              <input className="input" value={purchase.estimated} onChange={(e) => setPurchase({ ...purchase, estimated: e.target.value })} />
            </Field>
            <Field label={tr("Notas personales")} className="span-2">
              <textarea className="input" style={{ minHeight: 60 }} value={purchase.notes} onChange={(e) => setPurchase({ ...purchase, notes: e.target.value })} />
            </Field>
          </div>
          <div className="row" style={{ marginTop: 12 }}>
            <ImageUploadButton label={imageId ? tr("Foto añadida ✓") : tr("Foto del pack")} onSaved={setImageId} />
          </div>
          {mode === 'manual' && (
            <label className="check" style={{ marginTop: 12 }}>
              <input type="checkbox" checked={saveToCatalog} onChange={(e) => setSaveToCatalog(e.target.checked)} /> {tr("Guardar también este producto en el catálogo")}
            </label>
          )}
        </div>
        <div className="panel">
          <div className="small muted" style={{ marginBottom: 10 }}>
            {tr("Se crearán")} {included.reduce((n, b) => n + layoutSlots(b.layout).filter((s) => b.parts[s]).length, 0) + extras.filter((e) => e.partId).reduce((n, e) => n + e.quantity, 0)} {tr("unidades físicas con identificador propio y se guardará el montaje original de")}{' '}
            {included.length} {tr("Beyblade(s).")}
          </div>
          {problems.length > 0 && (
            <div className="stack" style={{ marginBottom: 10 }}>
              {problems.map((p) => (
                <div key={p} className="error-text">
                  • {p}
                </div>
              ))}
            </div>
          )}
          <button className="btn primary" style={{ width: '100%', height: 40 }} disabled={busy || problems.length > 0} onClick={save}>
            <PackagePlus size={16} /> {tr("Añadir a mi colección")}
          </button>
        </div>
      </div>
    </div>
  );
}
