import React, { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Disc3, Download, ExternalLink, FileUp, Library, PackagePlus, Pencil, Plus, Puzzle, Search, ShieldCheck, Trash2 } from 'lucide-react';
import { call } from '../lib/api';
import { useData, useDebounced } from '../lib/hooks';
import { fmtDate, kindLabel, productTypeLabel } from '../lib/format';
import { Alert, BrandBadge, Empty, Field, Loading, Modal, StateBadge, Tabs, VaultImg, VerificationBadge, useConfirm, useErrorHandler, useToast } from '../components/ui';
import { HeroImage } from '../components/images';
import { LayoutSelect, PartPicker, layoutSlots } from '../components/pickers';
import { FAMILY_LABEL, KIND_LABEL, PART_KINDS, PRODUCT_TYPES, PRODUCT_TYPE_LABEL, STRATEGY_LABEL, layoutForSlots, type Family, type PartKind, type Slot } from '../../shared/constants';

import { WishButton } from '../components/WishButton';
import { t as tr } from '../i18n';

type TabKey = 'products' | 'beyblades' | 'parts';

export function CatalogPage() {
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') as TabKey) ?? 'products';
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const dq = useDebounced(q, 150);
  const [brand, setBrand] = useState<number | ''>('');
  const [ptype, setPtype] = useState('');
  const [system, setSystem] = useState('');
  const [verification, setVerification] = useState(params.get('verification') ?? '');
  const [family, setFamily] = useState<Family | ''>('');
  const [editProduct, setEditProduct] = useState(false);
  const [editPart, setEditPart] = useState(false);
  const [editBey, setEditBey] = useState(false);
  const [importing, setImporting] = useState(false);
  const { data: counts } = useData(() => call('catalog.counts'), []);
  const { data: products, loading: lp } = useData(
    () => (tab === 'products' ? call('catalog.products', { search: dq || undefined, brandId: brand || undefined, productType: ptype || undefined, verification: verification || undefined, system: system || undefined, limit: 1000 }) : Promise.resolve(null)),
    [tab, dq, brand, ptype, verification, system],
  );
  const { data: beys } = useData(() => (tab === 'beyblades' ? call('catalog.beyblades', { search: dq || undefined, system: system || undefined, limit: 1000 }) : Promise.resolve(null)), [tab, dq, system]);
  const { data: parts } = useData(() => (tab === 'parts' ? call('catalog.parts', { search: dq || undefined, family: family || undefined, system: system || undefined, verification: verification || undefined, limit: 2000 }) : Promise.resolve(null)), [tab, dq, family, system, verification]);
  const toast = useToast();
  const onError = useErrorHandler();

  const exportCatalog = async () => {
    const file = await call('dialog.save', { defaultPath: 'catalogo-beyblade-x.json', filters: [{ name: 'JSON', extensions: ['json'] }] });
    if (!file) return;
    try {
      await call('catalog.export', file);
      toast('ok', tr("Catálogo exportado en el formato documentado"));
    } catch (e) {
      onError(e);
    }
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>{tr("Catálogo global")}</h1>
          <div className="subtitle">
            {tr("Independiente de tu colección ·")} {counts?.products ?? 0} {tr("productos ·")} {counts?.beyblades ?? 0} {tr("Beyblades ·")} {counts?.parts ?? 0} {tr("piezas")}
            {counts?.pendingProducts ? tr(" · {0} productos pendientes de verificar", counts.pendingProducts) : ''}
          </div>
        </div>
        <div className="actions">
          <button className="btn" onClick={() => setImporting(true)}>
            <FileUp size={15} /> {tr("Importar JSON / CSV")}
          </button>
          <button className="btn" onClick={exportCatalog}>
            <Download size={15} /> {tr("Exportar")}
          </button>
          <button className="btn primary" onClick={() => (tab === 'parts' ? setEditPart(true) : tab === 'beyblades' ? setEditBey(true) : setEditProduct(true))}>
            <Plus size={16} /> {tab === 'parts' ? tr("Añadir pieza") : tab === 'beyblades' ? tr("Añadir Beyblade") : tr("Añadir producto")}
          </button>
        </div>
      </div>
      <Tabs
        value={tab}
        onChange={(t) => setParams({ tab: t })}
        items={[
          { key: 'products', label: tr("Productos / packs"), count: counts?.products, icon: <Library size={15} /> },
          { key: 'beyblades', label: tr("Beyblades"), count: counts?.beyblades, icon: <Disc3 size={15} /> },
          { key: 'parts', label: tr("Piezas"), count: counts?.parts, icon: <Puzzle size={15} /> },
        ]}
      />
      <div className="toolbar">
        <div className="input-icon" style={{ flex: 1, maxWidth: 400 }}>
          <Search size={15} />
          <input className="input" placeholder={tr("Buscar en el catálogo…")} value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        {tab === 'products' && (
          <>
            <select className="input" value={brand} onChange={(e) => setBrand(e.target.value ? Number(e.target.value) : '')}>
              <option value="">{tr("Ambas marcas")}</option>
              <option value="1">{tr("Takara Tomy (Japón)")}</option>
              <option value="2">{tr("Hasbro (occidente)")}</option>
            </select>
            <select className="input" value={ptype} onChange={(e) => setPtype(e.target.value)}>
              <option value="">{tr("Todos los tipos")}</option>
              {PRODUCT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {tr(PRODUCT_TYPE_LABEL[t])}
                </option>
              ))}
            </select>
          </>
        )}
        {tab === 'parts' && (
          <select className="input" value={family} onChange={(e) => setFamily(e.target.value as Family)}>
            <option value="">{tr("Todas las piezas")}</option>
            {(['blade', 'ratchet', 'bit'] as Family[]).map((f) => (
              <option key={f} value={f}>
                {tr(FAMILY_LABEL[f])}
              </option>
            ))}
          </select>
        )}
        <select className="input" value={system} onChange={(e) => setSystem(e.target.value)}>
          <option value="">{tr("Todos los sistemas")}</option>
          <option value="BX">{tr("BX · Basic Line")}</option>
          <option value="UX">{tr("UX · Unique Line")}</option>
          <option value="CX">{tr("CX · Custom Line")}</option>
        </select>
        {tab !== 'beyblades' && (
          <select className="input" value={verification} onChange={(e) => setVerification(e.target.value)}>
            <option value="">{tr("Cualquier verificación")}</option>
            <option value="complete">{tr("Verificados")}</option>
            <option value="pending">{tr("Pendientes de verificar")}</option>
            <option value="user">{tr("Añadidos por mí")}</option>
          </select>
        )}
      </div>

      {tab === 'products' &&
        (lp && !products ? (
          <Loading />
        ) : !products?.length ? (
          <Empty icon={<Library size={24} />} title={tr("Sin productos")} action={<button className="btn" onClick={() => navigate('/actualizaciones')}>{tr("Actualizar catálogo")}</button>} />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th></th>
                  <th>{tr("Producto")}</th>
                  <th>{tr("Código")}</th>
                  <th>{tr("Marca")}</th>
                  <th>{tr("Tipo")}</th>
                  <th>{tr("Lanzamiento")}</th>
                  <th>{tr("Precio oficial")}</th>
                  <th>{tr("Contenido")}</th>
                  <th>{tr("Datos")}</th>
                </tr>
              </thead>
              <tbody>
                {products.map((p) => (
                  <tr key={p.id} className="clickable" onClick={() => navigate(`/catalogo/producto/${p.id}`)}>
                    <td style={{ width: 52 }}>
                      <div className="thumb" style={{ width: 38, height: 38 }}>
                        <VaultImg imageId={p.imageId} url={p.imageUrl} thumb />
                      </div>
                    </td>
                    <td>
                      <b>{p.name}</b>
                      {p.jpName && p.jpName !== p.name && <div className="small muted">{p.jpName}</div>}
                    </td>
                    <td className="mono">{p.productCode ?? '—'}</td>
                    <td>
                      <BrandBadge brandId={p.brandId} />
                    </td>
                    <td>{productTypeLabel(p.productType)}</td>
                    <td>{fmtDate(p.releaseDate)}</td>
                    <td>{p.priceText ?? '—'}</td>
                    <td className="muted">{p.componentCount}</td>
                    <td>
                      <VerificationBadge v={p.verification} />
                      {p.ownedCount > 0 && <span className="badge accent" style={{ marginLeft: 4 }}>{tr("Lo tienes")}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}

      {tab === 'beyblades' &&
        (!beys ? (
          <Loading />
        ) : (
          <div className="bey-grid">
            {beys.map((b) => (
              <div key={b.id} className="bey-card" onClick={() => navigate(`/catalogo/beyblade/${b.id}`)}>
                <div className="media">
                  <VaultImg imageId={b.imageId} url={b.imageUrl} thumb alt={b.name} />
                  <div className="corner">
                    {b.system && <span className="badge">{b.system}</span>}
                    {b.verification === 'pending' && <span className="badge pending">{tr("Pendiente")}</span>}
                  </div>
                </div>
                <div className="body">
                  <div className="title ellipsis">{b.name}</div>
                  {b.westernName && <div className="small muted ellipsis">{tr("Hasbro:")} {b.westernName}</div>}
                  <div className="small">{b.parts.map((p) => p.name).join(' / ') || '—'}</div>
                </div>
              </div>
            ))}
          </div>
        ))}

      {tab === 'parts' &&
        (!parts ? (
          <Loading />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th></th>
                  <th>{tr("Pieza")}</th>
                  <th>{tr("Abrev.")}</th>
                  <th>{tr("Tipo")}</th>
                  <th>{tr("Sistema")}</th>
                  <th>{tr("Nombre Hasbro")}</th>
                  <th>{tr("Peso")}</th>
                  <th>{tr("Tengo")}</th>
                  <th>{tr("Datos")}</th>
                </tr>
              </thead>
              <tbody>
                {parts.map((p) => (
                  <tr key={p.id} className="clickable" onClick={() => navigate(`/catalogo/pieza/${p.id}`)}>
                    <td style={{ width: 52 }}>
                      <div className="thumb" style={{ width: 36, height: 36 }}>
                        <VaultImg imageId={p.imageId} url={p.imageUrl} thumb icon={<span />} />
                      </div>
                    </td>
                    <td>
                      <b>{p.name}</b>
                    </td>
                    <td>{p.abbreviation ? <span className="abbr">{p.abbreviation}</span> : '—'}</td>
                    <td>{kindLabel(p.kind)}</td>
                    <td>{p.system ?? '—'}</td>
                    <td className="muted">{p.westernName ?? '—'}</td>
                    <td>{p.weightG ? `${p.weightG} g` : '—'}</td>
                    <td>{p.ownedCount ? <span className="badge accent">{p.ownedCount}</span> : <span className="muted">0</span>}</td>
                    <td>
                      <VerificationBadge v={p.verification} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      {editProduct && <ProductEditor onClose={(id) => (setEditProduct(false), id && navigate(`/catalogo/producto/${id}`))} />}
      {editPart && <PartEditor onClose={(id) => (setEditPart(false), id && navigate(`/catalogo/pieza/${id}`))} />}
      {editBey && <CatalogBeyEditor onClose={(id) => (setEditBey(false), id && navigate(`/catalogo/beyblade/${id}`))} />}
      {importing && <ImportCatalogModal onClose={() => setImporting(false)} />}
    </div>
  );
}

function SourceLine({ name, url, ref: refText }: { name: string | null; url: string | null; ref?: string | null }) {
  return (
    <span className="small muted">
      {tr("Fuente:")} {name ? tr(name) : tr("desconocida")}
      {refText ? ` · ${refText}` : ''}
      {url && (
        <>
          {' · '}
          <a href={url} onClick={(e) => (e.preventDefault(), call('shell.openExternal', url))}>
            {tr("abrir")} <ExternalLink size={11} />
          </a>
        </>
      )}
    </span>
  );
}

export function CatalogProductPage() {
  const id = Number(useParams().id);
  const navigate = useNavigate();
  const { data, loading, error } = useData(() => call('catalog.product', id), [id]);
  const [edit, setEdit] = useState(false);
  const onError = useErrorHandler();
  const toast = useToast();
  const confirm = useConfirm();
  if (error) return <div className="page"><Alert kind="danger">{error}</Alert></div>;
  if (loading && !data) return <div className="page"><Loading /></div>;
  if (!data) return null;
  const p = data.product;
  return (
    <div className="page">
      <button className="back-link" onClick={() => navigate(-1)}>
        <ArrowLeft size={14} /> {tr("Volver")}
      </button>
      <div className="detail-hero">
        <HeroImage owner="product" ownerId={id} imageId={p.imageId} ownImage={false} fallbackUrl={p.imageUrl} alt={p.name} />
        <div className="stack" style={{ gap: 12 }}>
          <div className="row">
            <h1 style={{ margin: 0, fontSize: 26 }}>{p.name}</h1>
            <BrandBadge brandId={p.brandId} />
            <VerificationBadge v={p.verification} />
          </div>
          <div>
            <WishButton productId={id} wished={data.wished} label />
          </div>
          {p.jpName && p.jpName !== p.name && <div className="muted">{p.jpName}</div>}
          <dl className="kv">
            <dt>{tr("Código")}</dt>
            <dd className="mono">{p.productCode ?? '—'}</dd>
            <dt>{tr("Tipo")}</dt>
            <dd>{productTypeLabel(p.productType)}</dd>
            <dt>{tr("Versión")}</dt>
            <dd>{p.region ? tr(p.region) : (p.brandId === 1 ? tr("Japón (Takara Tomy)") : p.brandId === 2 ? tr("Occidente (Hasbro)") : '—')}</dd>
            <dt>{tr("Sistema / serie")}</dt>
            <dd>
              {p.system ?? '—'} · {p.series ?? '—'}
            </dd>
            <dt>{tr("Lanzamiento")}</dt>
            <dd>{fmtDate(p.releaseDate)}</dd>
            <dt>{tr("Precio oficial")}</dt>
            <dd>{p.priceText ?? '—'}</dd>
            {p.officialUrl && (
              <>
                <dt>{tr("Página oficial")}</dt>
                <dd>
                  <a href={p.officialUrl} onClick={(e) => (e.preventDefault(), call('shell.openExternal', p.officialUrl!))}>
                    {p.officialUrl}
                  </a>
                </dd>
              </>
            )}
            <dt>{tr("Procedencia")}</dt>
            <dd>
              <SourceLine name={p.sourceName} url={p.sourceUrl} ref={p.sourceRef} />
            </dd>
            {p.notes && (
              <>
                <dt>{tr("Notas")}</dt>
                <dd>{p.notes}</dd>
              </>
            )}
          </dl>
          {p.verification === 'pending' && <Alert kind="warn">{tr("Información incompleta según las fuentes: revisa el contenido antes de usarlo como referencia.")}</Alert>}
          <div className="row">
            <button className="btn primary" onClick={() => navigate(`/anadir?producto=${id}`)}>
              <PackagePlus size={15} /> {tr("Añadir a mi colección")}
            </button>
            <button className="btn" onClick={() => setEdit(true)}>
              <Pencil size={15} /> {tr("Editar")}
            </button>
            {p.verification !== 'complete' && (
              <button className="btn" onClick={() => call('catalog.setVerification', 'product', id, 'complete').then(() => toast('ok', tr("Marcado como verificado"))).catch(onError)}>
                <ShieldCheck size={15} /> {tr("Marcar como verificado")}
              </button>
            )}
            <span className="spacer" />
            <button
              className="btn danger"
              onClick={async () => {
                if (!(await confirm({ title: tr("Eliminar producto del catálogo"), danger: true, message: tr("Sólo se pueden eliminar productos añadidos manualmente o importados de archivo. Tus packs no se borran."), confirmText: tr("Eliminar") }))) return;
                try {
                  await call('catalog.deleteProduct', id);
                  navigate('/catalogo');
                } catch (e) {
                  onError(e);
                }
              }}
            >
              <Trash2 size={15} />
            </button>
          </div>
        </div>
      </div>
      <div className="panel">
        <div className="panel-head">
          <h3>{tr("Contenido y montajes oficiales de fábrica")}</h3>
        </div>
        {data.contents.length === 0 ? (
          <div className="muted">{tr("Sin contenido registrado.")} {p.verification === 'pending' ? tr("Pendiente de verificar.") : ''}</div>
        ) : (
          <div className="list">
            {data.contents.map((c) => (
              <div key={c.id} className="list-item">
                {c.variantCode && <span className="badge accent">{c.variantCode}</span>}
                {c.beyblade ? (
                  <>
                    <div className="thumb lg">
                      <VaultImg imageId={c.beyblade.imageId} url={c.beyblade.imageUrl} thumb />
                    </div>
                    <div style={{ flex: 1 }}>
                      <Link to={`/catalogo/beyblade/${c.beyblade.id}`}>
                        <b>{c.beyblade.name}</b>
                      </Link>
                      {c.beyblade.westernName && <span className="muted small"> {tr("· Hasbro:")} {c.beyblade.westernName}</span>}
                      <div className="config-row" style={{ marginTop: 4 }}>
                        {c.beyblade.parts.map((bp) => (
                          <Link key={bp.slot} to={`/catalogo/pieza/${bp.partId}`} className="chip">
                            <span className="k">{tr(KIND_LABEL[bp.slot])}</span> {bp.name}
                          </Link>
                        ))}
                      </div>
                    </div>
                  </>
                ) : c.part ? (
                  <div style={{ flex: 1 }}>
                    <Link to={`/catalogo/pieza/${c.part.id}`}>
                      <b>{c.part.name}</b>
                    </Link>{' '}
                    <span className="muted small">{kindLabel(c.part.kind)} {tr("(pieza suelta)")}</span>
                  </div>
                ) : null}
                {c.quantity > 1 && <span className="badge">×{c.quantity}</span>}
                {c.isRandom && <span className="badge">{tr("Aleatorio")}</span>}
              </div>
            ))}
          </div>
        )}
      </div>
      {edit && <ProductEditor id={id} onClose={() => setEdit(false)} />}
    </div>
  );
}

export function CatalogPartPage() {
  const id = Number(useParams().id);
  const navigate = useNavigate();
  const { data, loading, error } = useData(() => call('catalog.part', id), [id]);
  const { data: pieces } = useData(() => call('inventory.pieces', { partId: id, includeGone: true }), [id]);
  const { data: builds } = useData(() => call('builds.list', { partId: id }), [id]);
  const [edit, setEdit] = useState(false);
  const toast = useToast();
  const onError = useErrorHandler();
  if (error) return <div className="page"><Alert kind="danger">{error}</Alert></div>;
  if (loading && !data) return <div className="page"><Loading /></div>;
  if (!data) return null;
  const p = data.part;
  const STAT: Record<string, string> = { attack: tr("Ataque"), defense: tr("Defensa"), stamina: tr("Resistencia"), dash: tr("Dash"), burst: tr("Resistencia a Burst"), height: tr("Altura (mm×10)") };
  return (
    <div className="page">
      <button className="back-link" onClick={() => navigate(-1)}>
        <ArrowLeft size={14} /> {tr("Volver")}
      </button>
      <div className="detail-hero">
        <HeroImage owner="part" ownerId={id} imageId={p.imageId} ownImage={false} fallbackUrl={p.imageUrl} alt={p.name} />
        <div className="stack" style={{ gap: 12 }}>
          <div className="row">
            <h1 style={{ margin: 0, fontSize: 28 }}>{p.name}</h1>
            {p.abbreviation && <span className="abbr" style={{ fontSize: 16 }}>{p.abbreviation}</span>}
            <span className="badge">{kindLabel(p.kind)}</span>
            {p.system && <span className="badge">{p.system}</span>}
            <VerificationBadge v={p.verification} />
          </div>
          {p.description && <div style={{ maxWidth: 760, whiteSpace: "pre-line" }}>{p.description}</div>}
          <dl className="kv">
            <dt>{tr("Nombre Hasbro")}</dt>
            <dd>{p.westernName ?? '—'}</dd>
            <dt>{tr("Nombre japonés")}</dt>
            <dd>{p.jpName ?? '—'}</dd>
            <dt>{tr("Otros nombres")}</dt>
            <dd>{p.aliases.length ? p.aliases.join(', ') : '—'}</dd>
            <dt>{tr("Tipo / giro")}</dt>
            <dd>
              {p.partType ?? '—'}
              {p.spin ? ` · ${p.spin}` : ''}
            </dd>
            <dt>{tr("Peso")}</dt>
            <dd>{p.weightG ? `${p.weightG} g` : '—'}</dd>
            <dt>{tr("Primer producto")}</dt>
            <dd className="mono">{p.firstProductCode ?? '—'}</dd>
            <dt>{tr("Lanzamiento")}</dt>
            <dd>
              {tr("JP")} {fmtDate(p.releaseJp)} {tr("· Occidente")} {fmtDate(p.releaseWest)}
            </dd>
            <dt>{tr("Procedencia")}</dt>
            <dd>
              <SourceLine name={p.sourceName} url={p.sourceUrl} ref={p.sourceRef} />
            </dd>
            <dt>{tr("Unidades que tengo")}</dt>
            <dd>
              <b>{p.ownedCount}</b> ({p.freeCount} {tr("libres)")}
            </dd>
          </dl>
          {p.stats && (
            <div style={{ maxWidth: 420 }} className="stack">
              {Object.entries(p.stats).map(([k, v]) => (
                <div className="statbar" key={k} style={{ gridTemplateColumns: '150px 1fr 30px' }}>
                  <span className="muted">{STAT[k] ?? k}</span>
                  <div className="bar-track">
                    <div className="bar-fill" style={{ width: `${Math.min(100, Number(v))}%` }} />
                  </div>
                  <span>{v}</span>
                </div>
              ))}
            </div>
          )}
          <div className="row">
            <button className="btn" onClick={() => setEdit(true)}>
              <Pencil size={15} /> {tr("Editar")}
            </button>
            {p.verification === 'pending' && (
              <button className="btn" onClick={() => call('catalog.setVerification', 'part', id, 'complete').then(() => toast('ok', tr("Marcada como verificada"))).catch(onError)}>
                <ShieldCheck size={15} /> {tr("Marcar como verificada")}
              </button>
            )}
          </div>
        </div>
      </div>
      <div className="grid cols-3">
        <div className="panel">
          <div className="panel-head">
            <h3>{tr("Mis unidades físicas")}</h3>
          </div>
          {!pieces?.length ? (
            <div className="muted small">{tr("No tienes ninguna.")}</div>
          ) : (
            <div className="list">
              {pieces.map((pc) => (
                <div key={pc.id} className="list-item clickable" onClick={() => navigate(`/inventario/pieza/${pc.id}`)}>
                  <span className="mono">{pc.code}</span>
                  <span className="small muted" style={{ flex: 1 }}>
                    {pc.mountedBeybladeName ?? pc.originPackName ?? ''}
                  </span>
                  <StateBadge state={pc.state} />
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="panel">
          <div className="panel-head">
            <h3>{tr("Packs que la incluyen")}</h3>
          </div>
          {!data.products.length ? (
            <div className="muted small">{tr("Ninguno registrado.")}</div>
          ) : (
            <div className="list">
              {data.products.map((pr: any, i: number) => (
                <div key={i} className="list-item clickable" onClick={() => navigate(`/catalogo/producto/${pr.id}`)}>
                  <WishButton productId={pr.id} wished={!!pr.wished} />
                  <BrandBadge brandId={pr.brand_id} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="ellipsis">
                      <b>{pr.name}</b>
                    </div>
                    <div className="small muted">
                      <span className="mono">{pr.product_code}</span>
                      {pr.variant_code ? ` · ${pr.variant_code}` : ''}
                      {pr.beyblade_name ? ` · ${pr.beyblade_name}` : ''}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="panel">
          <div className="panel-head">
            <h3>{tr("Builds que la usan")}</h3>
          </div>
          {!builds?.length ? (
            <div className="muted small">{tr("Ninguna.")}</div>
          ) : (
            <div className="list">
              {builds.map((b) => (
                <div key={b.id} className="list-item clickable" onClick={() => navigate(`/builds/${b.id}`)}>
                  <b style={{ flex: 1 }}>{b.name}</b>
                  <span className="small muted">{tr(STRATEGY_LABEL[b.strategy as keyof typeof STRATEGY_LABEL])}</span>
                </div>
              ))}
            </div>
          )}
          <div className="divider" />
          <div className="small muted">{tr("Beyblades oficiales con esta pieza:")} {data.beyblades.map((b: any) => b.name).join(', ') || '—'}</div>
        </div>
      </div>
      {edit && <PartEditor id={id} onClose={() => setEdit(false)} />}
    </div>
  );
}

export function CatalogBeybladePage() {
  const id = Number(useParams().id);
  const navigate = useNavigate();
  const { data, loading, error } = useData(() => call('catalog.beyblade', id), [id]);
  const [edit, setEdit] = useState(false);
  if (error) return <div className="page"><Alert kind="danger">{error}</Alert></div>;
  if (loading && !data) return <div className="page"><Loading /></div>;
  if (!data) return null;
  const b = data.beyblade;
  return (
    <div className="page">
      <button className="back-link" onClick={() => navigate(-1)}>
        <ArrowLeft size={14} /> {tr("Volver")}
      </button>
      <div className="detail-hero">
        <HeroImage owner="catalog_beyblade" ownerId={id} imageId={b.imageId} ownImage={false} fallbackUrl={b.imageUrl} alt={b.name} />
        <div className="stack" style={{ gap: 12 }}>
          <div className="row">
            <h1 style={{ margin: 0, fontSize: 26 }}>{b.name}</h1>
            {b.system && <span className="badge">{b.system}</span>}
            <VerificationBadge v={b.verification} />
          </div>
          <dl className="kv">
            <dt>{tr("Nombre Hasbro")}</dt>
            <dd>{b.westernName ?? '—'}</dd>
            <dt>{tr("Nombre japonés")}</dt>
            <dd>{b.jpName ?? '—'}</dd>
            <dt>{tr("Tipo / giro")}</dt>
            <dd>
              {b.beyType ?? '—'}
              {b.spin ? ` · ${b.spin}` : ''}
            </dd>
            <dt>{tr("Procedencia")}</dt>
            <dd>
              <SourceLine name={b.sourceName} url={b.sourceUrl} ref={b.sourceRef} />
            </dd>
          </dl>
          <div>
            <div className="label" style={{ marginBottom: 6 }}>
              {tr("Montaje oficial de fábrica")}
            </div>
            <div className="slots" style={{ maxWidth: 620 }}>
              {b.parts.map((p) => (
                <Link key={p.slot} to={`/catalogo/pieza/${p.partId}`} className="slot" style={{ gridTemplateColumns: '150px 1fr auto', textDecoration: 'none', color: 'inherit' }}>
                  <span className="slot-kind">{tr(KIND_LABEL[p.slot])}</span>
                  <div className="slot-part">
                    <div className="thumb" style={{ width: 34, height: 34 }}>
                      <VaultImg imageId={p.imageId} url={p.imageUrl} thumb icon={<span />} />
                    </div>
                    <span className="name">{p.name}</span>
                  </div>
                  {p.abbreviation && <span className="abbr">{p.abbreviation}</span>}
                </Link>
              ))}
            </div>
          </div>
          <div className="row">
            <button className="btn" onClick={() => setEdit(true)}>
              <Pencil size={15} /> {tr("Editar")}
            </button>
          </div>
        </div>
      </div>
      <div className="panel">
        <div className="panel-head">
          <h3>{tr("Productos en los que aparece")}</h3>
        </div>
        <div className="list">
          {data.products.map((p: any) => (
            <div key={p.id + (p.variant_code ?? '')} className="list-item clickable" onClick={() => navigate(`/catalogo/producto/${p.id}`)}>
              <BrandBadge brandId={p.brand_id} />
              <b style={{ flex: 1 }}>{p.name}</b>
              <span className="mono muted">
                {p.product_code}
                {p.variant_code ? ` ${p.variant_code}` : ''}
              </span>
              <span className="small muted">{productTypeLabel(p.product_type)}</span>
            </div>
          ))}
          {!data.products.length && <div className="muted small">{tr("No vinculado a ningún producto.")}</div>}
        </div>
      </div>
      {edit && <CatalogBeyEditor id={id} onClose={() => setEdit(false)} />}
    </div>
  );
}

// ------------------------------------------------------------------ Editores

function PartEditor({ id, onClose }: { id?: number; onClose: (id?: number) => void }) {
  const { data } = useData(() => (id ? call('catalog.part', id) : Promise.resolve(null)), [id]);
  const p = data?.part;
  const [f, setF] = useState<any>(null);
  const v = f ?? (p ? { kind: p.kind, name: p.name, abbreviation: p.abbreviation ?? '', westernName: p.westernName ?? '', jpName: p.jpName ?? '', aliases: p.aliases.join(', '), system: p.system ?? '', partType: p.partType ?? '', weightG: p.weightG ?? '', description: p.description ?? '', imageUrl: p.imageUrl ?? '', notes: p.notes ?? '' } : { kind: 'bit', name: '', abbreviation: '', westernName: '', jpName: '', aliases: '', system: '', partType: '', weightG: '', description: '', imageUrl: '', notes: '' });
  const set = (k: string, val: any) => setF({ ...v, [k]: val });
  const onError = useErrorHandler();
  const save = async () => {
    const input = { ...v, aliases: String(v.aliases).split(',').map((s: string) => s.trim()).filter(Boolean), weightG: v.weightG === '' ? null : Number(String(v.weightG).replace(',', '.')) };
    try {
      if (id) {
        await call('catalog.updatePart', id, input);
        onClose();
      } else onClose(await call('catalog.createPart', input));
    } catch (e) {
      onError(e);
    }
  };
  if (id && !p) return null;
  return (
    <Modal title={id ? tr("Editar {0}", p!.name) : tr("Añadir pieza al catálogo")} size="lg" onClose={() => onClose()} footer={<><button className="btn" onClick={() => onClose()}>{tr("Cancelar")}</button><button className="btn primary" onClick={save} disabled={!v.name.trim()}>{tr("Guardar")}</button></>}>
      <div className="stack">
        {id && p?.sourceName && <Alert>{tr("Al editar, este elemento queda marcado como modificado por ti: futuras actualizaciones automáticas no lo cambiarán sin preguntarte.")}</Alert>}
        <div className="form-grid cols-3">
          <Field label={tr("Tipo")}>
            <select className="input" value={v.kind} onChange={(e) => set('kind', e.target.value)}>
              {PART_KINDS.map((k) => (
                <option key={k} value={k}>
                  {tr(KIND_LABEL[k])}
                </option>
              ))}
            </select>
          </Field>
          <Field label={tr("Nombre oficial")}>
            <input className="input" value={v.name} onChange={(e) => set('name', e.target.value)} />
          </Field>
          <Field label={tr("Abreviatura")}>
            <input className="input" value={v.abbreviation} onChange={(e) => set('abbreviation', e.target.value)} />
          </Field>
          <Field label={tr("Nombre Hasbro")}>
            <input className="input" value={v.westernName} onChange={(e) => set('westernName', e.target.value)} />
          </Field>
          <Field label={tr("Nombre japonés")}>
            <input className="input" value={v.jpName} onChange={(e) => set('jpName', e.target.value)} />
          </Field>
          <Field label={tr("Sistema")}>
            <select className="input" value={v.system} onChange={(e) => set('system', e.target.value)}>
              <option value="">—</option>
              <option>{tr("BX")}</option>
              <option>{tr("UX")}</option>
              <option>{tr("CX")}</option>
            </select>
          </Field>
          <Field label={tr("Tipo (Attack, Defense…)")}>
            <input className="input" value={v.partType} onChange={(e) => set('partType', e.target.value)} />
          </Field>
          <Field label={tr("Peso (g)")}>
            <input className="input" value={v.weightG} onChange={(e) => set('weightG', e.target.value)} />
          </Field>
          <Field label={tr("Alias (separados por coma)")}>
            <input className="input" value={v.aliases} onChange={(e) => set('aliases', e.target.value)} />
          </Field>
          <Field label={tr("URL de imagen (opcional)")} className="span-all">
            <input className="input" value={v.imageUrl} onChange={(e) => set('imageUrl', e.target.value)} placeholder="https://…" />
          </Field>
          <Field label={tr("Descripción")} className="span-all">
            <textarea className="input" value={v.description} onChange={(e) => set('description', e.target.value)} />
          </Field>
        </div>
      </div>
    </Modal>
  );
}

function CatalogBeyEditor({ id, onClose }: { id?: number; onClose: (id?: number) => void }) {
  const { data } = useData(() => (id ? call('catalog.beyblade', id) : Promise.resolve(null)), [id]);
  const b = data?.beyblade;
  const [f, setF] = useState<any>(null);
  const v = f ?? (b ? { name: b.name, westernName: b.westernName ?? '', system: b.system ?? '', beyType: b.beyType ?? '', imageUrl: b.imageUrl ?? '', layout: layoutForSlots(b.parts.map((p) => p.slot)), parts: Object.fromEntries(b.parts.map((p) => [p.slot, p.partId])) } : { name: '', westernName: '', system: '', beyType: '', imageUrl: '', layout: 'basic', parts: {} });
  const set = (k: string, val: any) => setF({ ...v, [k]: val });
  const onError = useErrorHandler();
  if (id && !b) return null;
  const save = async () => {
    try {
      const parts = Object.fromEntries(layoutSlots(v.layout).filter((s) => v.parts[s]).map((s) => [s, v.parts[s]]));
      const r = await call('catalog.saveBeyblade', { ...v, parts }, id);
      onClose(id ? undefined : r);
    } catch (e) {
      onError(e);
    }
  };
  return (
    <Modal title={id ? tr("Editar {0}", b!.name) : tr("Añadir Beyblade al catálogo")} size="lg" onClose={() => onClose()} footer={<><button className="btn" onClick={() => onClose()}>{tr("Cancelar")}</button><button className="btn primary" onClick={save} disabled={!v.name.trim()}>{tr("Guardar")}</button></>}>
      <div className="stack">
        <div className="form-grid">
          <Field label={tr("Nombre")}>
            <input className="input" value={v.name} onChange={(e) => set('name', e.target.value)} />
          </Field>
          <Field label={tr("Nombre Hasbro")}>
            <input className="input" value={v.westernName} onChange={(e) => set('westernName', e.target.value)} />
          </Field>
          <Field label={tr("Sistema")}>
            <select className="input" value={v.system} onChange={(e) => set('system', e.target.value)}>
              <option value="">—</option>
              <option>{tr("BX")}</option>
              <option>{tr("UX")}</option>
              <option>{tr("CX")}</option>
            </select>
          </Field>
          <Field label={tr("Estructura")}>
            <LayoutSelect value={v.layout} onChange={(l) => set('layout', l)} />
          </Field>
        </div>
        <div className="label">{tr("Montaje oficial de fábrica")}</div>
        <div className="slots">
          {layoutSlots(v.layout).map((s) => (
            <div key={s} className="slot" style={{ gridTemplateColumns: '150px 1fr' }}>
              <span className="slot-kind">{tr(KIND_LABEL[s])}</span>
              <PartPicker kind={s} value={v.parts[s] ?? null} onChange={(pid) => set('parts', { ...v.parts, [s]: pid })} />
            </div>
          ))}
        </div>
      </div>
    </Modal>
  );
}

function ProductEditor({ id, onClose }: { id?: number; onClose: (id?: number) => void }) {
  const { data } = useData(() => (id ? call('catalog.product', id) : Promise.resolve(null)), [id]);
  const { data: allBeys } = useData(() => call('catalog.beyblades', { limit: 3000 }), []);
  const [f, setF] = useState<any>(null);
  const p = data?.product;
  const v =
    f ??
    (p
      ? {
          brandId: p.brandId,
          productCode: p.productCode ?? '',
          name: p.name,
          jpName: p.jpName ?? '',
          productType: p.productType,
          series: p.series ?? tr("Beyblade X"),
          system: p.system ?? '',
          region: p.region ?? '',
          releaseDate: p.releaseDate ?? '',
          priceText: p.priceText ?? '',
          imageUrl: p.imageUrl ?? '',
          notes: p.notes ?? '',
          contents: data!.contents.map((c) => ({ beybladeId: c.beyblade?.id, partId: c.part?.id, partKind: c.part?.kind ?? 'bit', quantity: c.quantity, variantCode: c.variantCode ?? '', isRandom: c.isRandom })),
        }
      : { brandId: 1, productCode: '', name: '', jpName: '', productType: 'starter', series: tr("Beyblade X"), system: '', region: '', releaseDate: '', priceText: '', imageUrl: '', notes: '', contents: [] });
  const set = (k: string, val: any) => setF({ ...v, [k]: val });
  const onError = useErrorHandler();
  if (id && !p) return null;
  const save = async () => {
    try {
      const r = await call('catalog.saveProduct', { ...v, contents: v.contents.map((c: any) => ({ ...c, beybladeId: c.beybladeId || undefined, partId: c.beybladeId ? undefined : c.partId || undefined })) }, id);
      onClose(id ? undefined : r);
    } catch (e) {
      onError(e);
    }
  };
  const setC = (i: number, patch: any) => set('contents', v.contents.map((c: any, j: number) => (j === i ? { ...c, ...patch } : c)));
  return (
    <Modal title={id ? tr("Editar {0}", p!.name) : tr("Añadir producto al catálogo")} size="xl" onClose={() => onClose()} footer={<><button className="btn" onClick={() => onClose()}>{tr("Cancelar")}</button><button className="btn primary" onClick={save} disabled={!v.name.trim()}>{tr("Guardar")}</button></>}>
      <div className="stack">
        <div className="form-grid cols-3">
          <Field label={tr("Nombre")}>
            <input className="input" value={v.name} onChange={(e) => set('name', e.target.value)} />
          </Field>
          <Field label={tr("Marca")}>
            <select className="input" value={v.brandId} onChange={(e) => set('brandId', Number(e.target.value))}>
              <option value={1}>{tr("Takara Tomy")}</option>
              <option value={2}>{tr("Hasbro")}</option>
              <option value={3}>{tr("Otra")}</option>
            </select>
          </Field>
          <Field label={tr("Código")}>
            <input className="input" value={v.productCode} onChange={(e) => set('productCode', e.target.value)} />
          </Field>
          <Field label={tr("Tipo")}>
            <select className="input" value={v.productType} onChange={(e) => set('productType', e.target.value)}>
              {PRODUCT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {tr(PRODUCT_TYPE_LABEL[t])}
                </option>
              ))}
            </select>
          </Field>
          <Field label={tr("Fecha de lanzamiento")}>
            <input className="input" value={v.releaseDate} onChange={(e) => set('releaseDate', e.target.value)} placeholder={tr("AAAA-MM-DD")} />
          </Field>
          <Field label={tr("Región / versión")}>
            <input className="input" value={v.region} onChange={(e) => set('region', e.target.value)} />
          </Field>
          <Field label={tr("Precio oficial")}>
            <input className="input" value={v.priceText} onChange={(e) => set('priceText', e.target.value)} />
          </Field>
          <Field label={tr("Sistema")}>
            <select className="input" value={v.system} onChange={(e) => set('system', e.target.value)}>
              <option value="">—</option>
              <option>{tr("BX")}</option>
              <option>{tr("UX")}</option>
              <option>{tr("CX")}</option>
            </select>
          </Field>
          <Field label={tr("URL de imagen")}>
            <input className="input" value={v.imageUrl} onChange={(e) => set('imageUrl', e.target.value)} />
          </Field>
        </div>
        <div className="row">
          <div className="label">{tr("Contenido")}</div>
          <span className="spacer" />
          <button className="btn sm" onClick={() => set('contents', [...v.contents, { beybladeId: null, quantity: 1, variantCode: '', isRandom: false }])}>
            <Plus size={13} /> {tr("Beyblade")}
          </button>
          <button className="btn sm" onClick={() => set('contents', [...v.contents, { partId: null, partKind: 'bit', quantity: 1 }])}>
            <Plus size={13} /> {tr("Pieza suelta")}
          </button>
        </div>
        <div className="slots">
          {v.contents.map((c: any, i: number) => (
            <div key={i} className="slot" style={{ gridTemplateColumns: '1fr 90px 90px auto' }}>
              {'partId' in c && !('beybladeId' in c && c.beybladeId) && c.partKind ? (
                <div className="row nowrap">
                  <select className="input sm" style={{ width: 150 }} value={c.partKind} onChange={(e) => setC(i, { partKind: e.target.value, partId: null })}>
                    {PART_KINDS.filter((k) => k !== 'other').map((k) => (
                      <option key={k} value={k}>
                        {tr(KIND_LABEL[k])}
                      </option>
                    ))}
                  </select>
                  <div style={{ flex: 1 }}>
                    <PartPicker kind={c.partKind as PartKind} value={c.partId} onChange={(pid) => setC(i, { partId: pid })} />
                  </div>
                </div>
              ) : (
                <select className="input" value={c.beybladeId ?? ''} onChange={(e) => setC(i, { beybladeId: Number(e.target.value) || null })}>
                  <option value="">{tr("Elegir Beyblade del catálogo…")}</option>
                  {(allBeys ?? []).map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                      {b.westernName ? ` (${b.westernName})` : ''}
                    </option>
                  ))}
                </select>
              )}
              <input className="input sm" placeholder={tr("Variante")} value={c.variantCode ?? ''} onChange={(e) => setC(i, { variantCode: e.target.value })} />
              <input className="input sm" type="number" min={1} value={c.quantity} onChange={(e) => setC(i, { quantity: Math.max(1, Number(e.target.value) || 1) })} />
              <button className="btn sm icon ghost" onClick={() => set('contents', v.contents.filter((_: any, j: number) => j !== i))}>
                <Trash2 size={13} />
              </button>
            </div>
          ))}
        </div>
        <div className="small muted">{tr("¿No encuentras el Beyblade? Créalo primero en la pestaña “Beyblades” del catálogo con su montaje oficial.")}</div>
      </div>
    </Modal>
  );
}

function ImportCatalogModal({ onClose }: { onClose: () => void }) {
  const [file, setFile] = useState<string | null>(null);
  const [preview, setPreview] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const onError = useErrorHandler();
  const toast = useToast();
  const navigate = useNavigate();
  const pick = async () => {
    const f = await call('dialog.open', { title: 'Archivo de catálogo', filters: [{ name: 'Catálogo (JSON o CSV)', extensions: ['json', 'csv'] }] });
    if (!f) return;
    setFile(f);
    try {
      setPreview(await call('catalog.previewFile', f));
    } catch (e) {
      onError(e);
    }
  };
  const run = async (mode: 'review' | 'apply') => {
    setBusy(true);
    try {
      const r = await call('catalog.importFile', file!, mode);
      toast('ok', mode === 'apply' ? tr("Importado: {0} elementos aplicados", r.applied) : tr("{0} cambios pendientes de revisión", r.staged.new + r.staged.modified + r.staged.conflict));
      onClose();
      if (mode === 'review') navigate('/actualizaciones');
    } catch (e) {
      onError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      title={tr("Importar catálogo desde archivo")}
      icon={<FileUp size={18} />}
      onClose={onClose}
      size="lg"
      footer={
        <>
          <button className="btn" onClick={onClose}>
            {tr("Cancelar")}
          </button>
          <button className="btn" disabled={!preview?.ok || busy} onClick={() => run('review')}>
            {tr("Importar y revisar cambios")}
          </button>
          <button className="btn primary" disabled={!preview?.ok || busy} onClick={() => run('apply')}>
            {tr("Importar y aplicar")}
          </button>
        </>
      }
    >
      <div className="stack">
        <div>
          {tr("Acepta el formato JSON documentado (")}<span className="mono">{tr("beyblade-x-vault-catalog")}</span>{tr(") o un CSV con una fila por Beyblade. Ver")} <b>{tr("docs/FORMATO_CATALOGO.md")}</b>{tr(". Se crea una copia de seguridad antes de aplicar. Nada se elimina y tu colección no se modifica.")}
        </div>
        <button className="btn" onClick={pick}>
          <FileUp size={15} /> {tr("Elegir archivo…")}
        </button>
        {file && <div className="mono small">{file}</div>}
        {preview && (
          <>
            {preview.ok ? (
              <Alert kind="ok">
                {tr("Archivo válido:")} {preview.counts.products} {tr("productos,")} {preview.counts.beyblades} {tr("Beyblades,")} {preview.counts.parts} {tr("piezas.")}
              </Alert>
            ) : (
              <Alert kind="danger">{tr("El archivo no es válido.")}</Alert>
            )}
            {preview.issues.length > 0 && (
              <div className="small" style={{ maxHeight: 160, overflow: 'auto' }}>
                {preview.issues.slice(0, 50).map((i: any, n: number) => (
                  <div key={n} className={preview.ok ? 'muted' : 'error-text'}>
                    {i.path}: {i.message}
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
