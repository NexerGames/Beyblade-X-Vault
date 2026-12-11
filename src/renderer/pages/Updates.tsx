import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, CloudOff, Database, Download, ImageDown, RefreshCw, ShieldCheck, X , Library, Trophy } from 'lucide-react';
import { call } from '../lib/api';
import { useData, useLocalState } from '../lib/hooks';
import { fmtDateTime, fmtRelative } from '../lib/format';
import { Alert, Empty, Loading, Spinner, Tabs, useConfirm, useErrorHandler, useToast } from '../components/ui';

import { t as tr } from '../i18n';

const STATUS: Record<string, [string, string]> = {
  success: ['ok', tr("Completada")],
  partial: ['warn', tr("Parcial")],
  failed: ['danger', tr("Fallida")],
  offline: ['', tr("Sin conexión")],
  running: ['accent', tr("En curso")],
  applied: ['ok', tr("Aplicada")],
};
const ENTITY: Record<string, string> = { product: tr("Producto"), beyblade: tr("Beyblade"), part: tr("Pieza") };

export function UpdatesPage() {
  const navigate = useNavigate();
  const [running, setRunning] = useState(false);
  const [lastRun, setLastRun] = useState<any>(null);
  const [tab, setTab] = useState<'new' | 'modified' | 'conflict' | 'incomplete'>('new');
  const [entity, setEntity] = useState('');
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [open, setOpen] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const { data: counts } = useData(() => call('sync.stagingCounts'), []);
  const { data: staging, loading } = useData(() => call('sync.staging', { changeType: tab, entity: entity || undefined }), [tab, entity]);
  const { data: history } = useData(() => call('sync.history'), []);
  const { data: sources } = useData(() => call('catalog.sources'), []);
  const { data: settings } = useData(() => call('settings.get'), []);
  const toast = useToast();
  const onError = useErrorHandler();
  const confirm = useConfirm();
  const summary = lastRun ?? history?.find((h) => h.trigger !== 'seed' && h.summary?.sources)?.summary;

  const [what, setWhat] = useLocalState<{ catalog: boolean; meta: boolean }>('updateWhat', { catalog: true, meta: true });
  const { data: metaStatus } = useData(() => call('meta.status'), []);
  const run = async () => {
    if (!what.catalog && !what.meta) return;
    setRunning(true);
    try {
      if (what.meta) {
        try {
          const m = await call('meta.update');
          toast('ok', tr("Datos competitivos actualizados: {0} combinaciones y {1} torneos recientes", m.combos, m.tournaments));
        } catch (e) {
          onError(e);
        }
      }
      if (!what.catalog) return;
      const s = await call('sync.run', 'manual');
      setLastRun(s);
      const n = s.staged.new + s.staged.modified + s.staged.conflict;
      if (s.status === 'offline') toast('info', tr("No hay conexión a Internet. Tu colección sigue funcionando con normalidad."));
      else if (s.status === 'failed') toast('error', tr("No se pudo consultar ninguna fuente. Revisa los detalles abajo."));
      else toast('ok', n ? tr("{0} cambio(s) detectados, pendientes de tu revisión", n) : tr("El catálogo ya está al día"));
      setTab(s.staged.new ? 'new' : 'modified');
    } catch (e) {
      onError(e);
    } finally {
      setRunning(false);
    }
  };

  const items = staging ?? [];
  const allSelected = items.length > 0 && items.every((i) => selected.has(i.id));
  const toggle = (id: number) => setSelected((s) => (s.has(id) ? (s.delete(id), new Set(s)) : new Set(s.add(id))));
  const accept = async (ids: number[]) => {
    if (!ids.length) return;
    setBusy(true);
    try {
      const r = await call('sync.accept', ids);
      toast('ok', tr("Aplicados {0} cambio(s) (incluye dependencias). Se creó una copia de seguridad antes.", r.applied));
      setSelected(new Set());
    } catch (e) {
      onError(e);
    } finally {
      setBusy(false);
    }
  };
  const reject = async (ids: number[]) => {
    if (!ids.length) return;
    try {
      await call('sync.reject', ids);
      toast('ok', tr("{0} cambio(s) rechazados. No volverán a proponerse salvo que la fuente los modifique.", ids.length));
      setSelected(new Set());
    } catch (e) {
      onError(e);
    }
  };
  const acceptAll = async () => {
    if (!(await confirm({ title: tr("Aceptar todos"), message: tr("Se aplicarán los {0} cambios de esta lista. Se creará una copia de seguridad antes. No se elimina nada ni se toca tu colección.", items.length), confirmText: tr("Aceptar todos") }))) return;
    accept(items.map((i) => i.id));
  };
  const downloadImages = async () => {
    setBusy(true);
    try {
      const r = await call('sync.downloadImages');
      toast('ok', tr("Imágenes guardadas para uso sin conexión: {0} de {1}{2}", r.ok, r.total, r.failed ? ` (${r.failed} fallidas)` : ''));
    } catch (e) {
      onError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>{tr("Actualizar datos")}</h1>
          <div className="subtitle">{tr("Elige qué actualizar: el catálogo de productos o los datos competitivos. En el catálogo nada se aplica sin tu aprobación.")}</div>
        </div>
        <div className="actions">
          <button className="btn" onClick={downloadImages} disabled={busy}>
            <ImageDown size={15} /> {tr("Descargar imágenes para uso offline")}
          </button>
        </div>
      </div>

      <div className="update-chooser">
        <label className={`select-card ${what.catalog ? 'selected' : ''}`}>
          <input type="checkbox" checked={what.catalog} onChange={(e) => setWhat({ ...what, catalog: e.target.checked })} />
          <Library size={22} color="var(--accent)" />
          <div style={{ flex: 1 }}>
            <b>{tr("Catálogo de productos")}</b>
            <div className="small muted">{tr("Packs, Beyblades y piezas nuevas (Beyblade Wiki y web oficial de Takara Tomy).")}</div>
            <div className="small muted">{tr("Última actualización: {0}", settings?.lastCatalogSync ? fmtRelative(settings.lastCatalogSync) : tr("nunca"))}</div>
          </div>
        </label>
        <label className={`select-card ${what.meta ? 'selected' : ''}`}>
          <input type="checkbox" checked={what.meta} onChange={(e) => setWhat({ ...what, meta: e.target.checked })} />
          <Trophy size={22} color="var(--gold)" />
          <div style={{ flex: 1 }}>
            <b>{tr("Datos competitivos")}</b>
            <div className="small muted">{tr("Combinaciones top, tier list y torneos recientes de la WBO (BEYWATCH.GG).")}</div>
            <div className="small muted">{tr("Última actualización: {0}", metaStatus?.lastUpdate ? fmtRelative(metaStatus.lastUpdate) : tr("nunca"))}</div>
          </div>
        </label>
        <button className="btn primary" onClick={run} disabled={running || (!what.catalog && !what.meta)} style={{ height: 46, padding: '0 22px' }}>
          {running ? <Spinner /> : <RefreshCw size={16} />} {running ? tr("Actualizando…") : what.catalog && what.meta ? tr("Actualizar ambos") : what.meta ? tr("Actualizar datos competitivos") : tr("Actualizar catálogo")}
        </button>
      </div>

      <div className="grid" style={{ gridTemplateColumns: '1.3fr 1fr', marginBottom: 16 }}>
        <div className="panel">
          <div className="panel-head">
            <h3>{tr("Fuentes de información")}</h3>
          </div>
          <div className="list">
            {(sources ?? [])
              .filter((s) => s.kind === 'api' || s.kind === 'html')
              .map((s) => (
                <div key={s.key} className="list-item" style={{ alignItems: 'flex-start' }}>
                  <label className="check" title={tr("Activar o desactivar esta fuente")}>
                    <input type="checkbox" checked={s.enabled} onChange={(e) => call('catalog.setSourceEnabled', s.key, e.target.checked).catch(onError)} />
                  </label>
                  <div style={{ flex: 1 }}>
                    <div className="row" style={{ gap: 8 }}>
                      <b>{tr(s.name)}</b>
                      <span className="badge">{s.kind === 'api' ? tr("API pública") : tr("Página pública")}</span>
                      {s.lastStatus && <span className={`badge ${s.lastStatus === 'ok' ? 'ok' : s.lastStatus === 'partial' ? 'warn' : 'danger'}`}>{s.lastStatus === 'ok' ? 'OK' : s.lastStatus === 'partial' ? tr("Parcial") : tr("Error")}</span>}
                    </div>
                    <div className="small muted">{s.description ? tr(s.description) : ''}</div>
                    <div className="small muted">
                      {tr("Última consulta:")} {s.lastSyncAt ? fmtRelative(s.lastSyncAt) : tr("nunca")}
                      {s.lastError ? ` · ${s.lastError}` : ''}
                    </div>
                    {s.license && <div className="small muted">{tr("Licencia/atribución:")} {s.license ? tr(s.license) : ''}</div>}
                  </div>
                </div>
              ))}
          </div>
          <div className="divider" />
          <div className="small muted">
            {tr("Fuentes evaluadas y descartadas: web de Hasbro (sin API ni listado estable; contenido dinámico protegido). Los datos de productos Hasbro (códigos y nombres) se obtienen del Beyblade Wiki. Si una fuente deja de funcionar, puedes importar un catálogo JSON/CSV desde Catálogo → Importar.")}
          </div>
        </div>
        <div className="panel">
          <div className="panel-head">
            <h3>{tr("Estado")}</h3>
          </div>
          <dl className="kv" style={{ gridTemplateColumns: '170px 1fr' }}>
            <dt>{tr("Última actualización")}</dt>
            <dd>{settings?.lastCatalogSync ? fmtDateTime(settings.lastCatalogSync) : tr("Nunca")}</dd>
            <dt>{tr("Pendientes de revisar")}</dt>
            <dd>
              <b>{counts?.total ?? 0}</b> ({counts?.new ?? 0} {tr("nuevos ·")} {counts?.modified ?? 0} {tr("modificados ·")} {counts?.conflict ?? 0} {tr("conflictos)")}
            </dd>
            <dt>{tr("Actualización automática")}</dt>
            <dd>
              <select className="input sm" value={settings?.autoUpdate ?? 'manual'} onChange={(e) => call('settings.set', { autoUpdate: e.target.value }).catch(onError)}>
                <option value="manual">{tr("Manual (desactivada)")}</option>
                <option value="startup">{tr("Al iniciar la aplicación")}</option>
                <option value="weekly">{tr("Semanal")}</option>
                <option value="monthly">{tr("Mensual")}</option>
              </select>
            </dd>
          </dl>
          {summary && (
            <>
              <div className="divider" />
              <div className="label" style={{ marginBottom: 8 }}>
                {tr("Resultado de la última consulta")}
              </div>
              {summary.online === false && (
                <Alert>
                  <CloudOff size={14} /> {tr("Sin conexión a Internet: no se ha modificado nada.")}
                </Alert>
              )}
              {(summary.sources ?? []).map((s: any) => (
                <div key={s.key} className="small" style={{ marginBottom: 6 }}>
                  {s.status === 'ok' ? <CheckCircle2 size={13} color="var(--ok)" /> : <AlertTriangle size={13} color="var(--danger)" />} <b>{s.name}</b>:{' '}
                  {s.status === 'ok' ? tr("{0} productos, {1} Beyblades, {2} piezas leídos", s.counts?.products ?? 0, s.counts?.beyblades ?? 0, s.counts?.parts ?? 0) : s.error}
                  {s.failures?.length > 0 && (
                    <details>
                      <summary className="muted">{s.failures.length} {tr("elemento(s) no se pudieron consultar")}</summary>
                      <div className="muted" style={{ maxHeight: 140, overflow: 'auto' }}>
                        {s.failures.map((f: any, i: number) => (
                          <div key={i}>
                            {f.ref}: {f.error}
                          </div>
                        ))}
                      </div>
                    </details>
                  )}
                </div>
              ))}
            </>
          )}
        </div>
      </div>

      <div className="panel" style={{ marginBottom: 16 }}>
        <div className="panel-head">
          <h3>{tr("Revisión de cambios")}</h3>
          <div className="actions">
            <select className="input sm" value={entity} onChange={(e) => setEntity(e.target.value)}>
              <option value="">{tr("Todo")}</option>
              <option value="product">{tr("Productos")}</option>
              <option value="beyblade">{tr("Beyblades")}</option>
              <option value="part">{tr("Piezas")}</option>
            </select>
          </div>
        </div>
        <Tabs
          value={tab}
          onChange={(t) => (setTab(t), setSelected(new Set()))}
          items={[
            { key: 'new', label: tr("Nuevos"), count: counts?.new },
            { key: 'modified', label: tr("Modificados"), count: counts?.modified },
            { key: 'conflict', label: tr("Conflictos con tus cambios"), count: counts?.conflict },
            { key: 'incomplete', label: tr("Pendientes de verificar"), count: counts?.incomplete },
          ]}
        />
        {tab === 'conflict' && <div style={{ marginBottom: 10 }}><Alert kind="warn">{tr("Estos elementos los editaste tú. Sólo se sobrescriben si los aceptas expresamente.")}</Alert></div>}
        {loading && !staging ? (
          <Loading />
        ) : items.length === 0 ? (
          <Empty icon={<ShieldCheck size={24} />} title={tr("Nada pendiente en esta lista")}>
            {tr("Pulsa “Actualizar catálogo” para buscar productos nuevos.")}
          </Empty>
        ) : (
          <>
            <div className="toolbar">
              <label className="check">
                <input type="checkbox" checked={allSelected} onChange={(e) => setSelected(e.target.checked ? new Set(items.map((i) => i.id)) : new Set())} /> {tr("Seleccionar todo (")}{items.length})
              </label>
              <span className="spacer" />
              <button className="btn" disabled={!selected.size || busy} onClick={() => reject([...selected])}>
                <X size={14} /> {tr("Rechazar (")}{selected.size})
              </button>
              <button className="btn" disabled={!selected.size || busy} onClick={() => accept([...selected])}>
                <CheckCircle2 size={14} /> {tr("Aceptar (")}{selected.size})
              </button>
              <button className="btn primary" disabled={busy} onClick={acceptAll}>
                <Database size={14} /> {tr("Aceptar toda la lista")}
              </button>
            </div>
            <div className="list">
              {items.slice(0, 500).map((it) => (
                <React.Fragment key={it.id}>
                  <div className="list-item">
                    <input type="checkbox" checked={selected.has(it.id)} onChange={() => toggle(it.id)} />
                    <button className="btn ghost sm icon" onClick={() => setOpen(open === it.id ? null : it.id)}>
                      {open === it.id ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                    </button>
                    <span className="badge" style={{ width: 82, justifyContent: 'center' }}>
                      {ENTITY[it.entity]}
                    </span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <b>{it.title}</b> <span className="mono small muted">{it.payload.code ?? ''}</span>
                      {it.diff?.changes?.length > 0 && <div className="small muted ellipsis">{it.diff.changes.map((c: any) => c.label).join(', ')}</div>}
                    </div>
                    {it.incomplete && <span className="badge pending">{tr("Incompleto")}</span>}
                    <span className="small muted">{it.sourceName}</span>
                    <button className="btn sm" onClick={() => accept([it.id])} disabled={busy}>
                      {tr("Aceptar")}
                    </button>
                    <button className="btn sm ghost" onClick={() => reject([it.id])}>
                      {tr("Rechazar")}
                    </button>
                  </div>
                  {open === it.id && <StagingDetail item={it} />}
                </React.Fragment>
              ))}
              {items.length > 500 && <div className="muted small" style={{ padding: 10 }}>{tr("Mostrando 500 de")} {items.length}{tr(". “Aceptar toda la lista” incluye todos.")}</div>}
            </div>
          </>
        )}
      </div>

      <div className="panel">
        <div className="panel-head">
          <h3>{tr("Historial de sincronización")}</h3>
        </div>
        {!history?.length ? (
          <div className="muted small">{tr("Sin registros.")}</div>
        ) : (
          <div className="table-wrap" style={{ border: 'none' }}>
            <table className="table">
              <thead>
                <tr>
                  <th>{tr("Fecha")}</th>
                  <th>{tr("Origen")}</th>
                  <th>{tr("Estado")}</th>
                  <th>{tr("Detectado")}</th>
                  <th>{tr("Errores")}</th>
                </tr>
              </thead>
              <tbody>
                {history.map((h) => {
                  const [cls, label] = STATUS[h.status] ?? ['', h.status];
                  const st = h.summary?.staged;
                  return (
                    <tr key={h.id}>
                      <td>{fmtDateTime(h.startedAt)}</td>
                      <td>{h.trigger === 'manual' ? tr("Manual") : h.trigger === 'automatic' ? tr("Automática") : h.trigger === 'import' ? tr("Importación de archivo") : h.trigger === 'seed' ? tr("Catálogo incluido") : h.trigger}</td>
                      <td>
                        <span className={`badge ${cls}`}>{label}</span>
                      </td>
                      <td className="small">{st ? tr("{0} nuevos · {1} modificados · {2} conflictos", st.new, st.modified, st.conflict) : h.summary?.products !== undefined ? `${h.summary.products} productos` : '—'}</td>
                      <td className="small muted">{h.error ?? '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function StagingDetail({ item }: { item: any }) {
  const p = item.payload;
  const rows = useMemo(() => {
    if (item.entity === 'product')
      return [
        [tr("Código"), p.code],
        [tr("Marca"), p.brand === 'takara_tomy' ? tr("Takara Tomy") : p.brand === 'hasbro' ? tr("Hasbro") : p.brand],
        [tr("Tipo"), p.productType],
        [tr("Lanzamiento"), p.releaseDate],
        [tr("Precio"), p.priceText],
        [tr("Contenido"), (p.contents ?? []).map((c: any) => (c.variant ? c.variant + ' ' : '') + (c.beyblade ?? c.part)).join(', ')],
      ];
    if (item.entity === 'beyblade')
      return [
        [tr("Nombre Hasbro"), p.westernName],
        [tr("Sistema"), p.system],
        [tr("Montaje oficial"), Object.entries(p.parts ?? {}).map(([k, v]) => `${k}: ${String(v).split(':')[1]}`).join(' / ')],
      ];
    return [
      [tr("Tipo"), p.kind],
      [tr("Abreviatura"), p.abbreviation],
      [tr("Nombre Hasbro"), p.westernName],
      [tr("Descripción"), p.description],
    ];
  }, [item]);
  return (
    <div style={{ padding: '6px 10px 14px 76px' }} className="small">
      {item.diff?.changes?.length > 0 ? (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>{tr("Campo")}</th>
                <th>{tr("Valor actual")}</th>
                <th>{tr("Valor propuesto")}</th>
              </tr>
            </thead>
            <tbody>
              {item.diff.changes.map((c: any, i: number) => (
                <tr key={i}>
                  <td>{c.label}</td>
                  <td className="muted">{c.from === null || c.from === undefined || c.from === '' ? '—' : typeof c.from === 'object' ? JSON.stringify(c.from) : String(c.from)}</td>
                  <td>{typeof c.to === 'object' ? JSON.stringify(c.to) : String(c.to)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <dl className="kv">
          {rows
            .filter(([, v]) => v)
            .map(([k, v]) => (
              <React.Fragment key={k as string}>
                <dt>{k}</dt>
                <dd>{v as string}</dd>
              </React.Fragment>
            ))}
        </dl>
      )}
      {item.diff?.missingRefs?.length > 0 && <div className="muted" style={{ marginTop: 6 }}>{tr("Al aceptarlo se incorporarán también:")} {item.diff.missingRefs.map((r: any) => r.uid).join(', ')}</div>}
      {p.sourceUrl && (
        <div style={{ marginTop: 6 }}>
          <a href={p.sourceUrl} onClick={(e) => (e.preventDefault(), call('shell.openExternal', p.sourceUrl))}>
            <Download size={11} /> {tr("Ver en la fuente")}
          </a>
        </div>
      )}
    </div>
  );
}
