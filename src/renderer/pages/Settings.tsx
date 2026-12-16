import React, { useState } from 'react';
import { Database, Download, FolderOpen, HardDriveDownload, Info, Keyboard, Moon, RotateCcw, ShieldCheck, Sun, Trash2, Upload , Languages, Smartphone } from 'lucide-react';
import { call } from '../lib/api';
import { useData } from '../lib/hooks';
import { fmtBytes, fmtDateTime } from '../lib/format';
import { Alert, Field, Loading, Modal, Spinner, useConfirm, useErrorHandler, useToast } from '../components/ui';

import { t as tr, LANGUAGES, getLanguage, setLanguage } from '../i18n';
import { LegalText } from '../components/Legal';
import { APP_CONFIG } from '../../shared/appConfig';
import { downloadUpdate } from '../components/UpdateBanner';


export function SettingsPage() {
  const { data: settings } = useData(() => call('settings.get'), []);
  const { data: info } = useData(() => call('app.info'), []);
  const { data: backups } = useData(() => call('backup.list'), []);
  const { data: sources } = useData(() => call('catalog.sources'), []);
  const [busy, setBusy] = useState<string | null>(null);
  const [integrity, setIntegrity] = useState<{ ok: boolean; messages: string[] } | null>(null);
  const [about, setAbout] = useState(false);
  const toast = useToast();
  const onError = useErrorHandler();
  const confirm = useConfirm();
  if (!settings || !info) return <div className="page"><Loading /></div>;
  const set = (values: Record<string, string>) => call('settings.set', values).catch(onError);

  const doBusy = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try {
      await fn();
    } catch (e) {
      onError(e);
    } finally {
      setBusy(null);
    }
  };

  const restore = async (file: string) => {
    const check = await call('backup.inspect', file);
    if (!check.ok) return toast('error', tr("La copia no es válida: {0}", check.messages.join('; ')));
    const ok = await confirm({
      title: tr("Restaurar copia de seguridad"),
      danger: true,
      typeToConfirm: 'RESTAURAR',
      confirmText: tr("Restaurar"),
      message: (
        <div className="stack">
          <div>
            {tr("Se sustituirán todos los datos actuales por los de la copia (")}{check.counts.packs} {tr("packs,")} {check.counts.beyblades} {tr("Beyblades,")} {check.counts.pieces} {tr("piezas,")} {check.counts.builds} {tr("builds).")}
          </div>
          <Alert>{tr("Antes se creará automáticamente una copia de tus datos actuales, por si necesitas volver atrás.")}</Alert>
        </div>
      ),
    });
    if (!ok) return;
    await doBusy('restore', async () => {
      const r = await call('backup.restore', file);
      toast('ok', tr("Copia restaurada. Copia previa guardada en {0}", r.safetyBackup));
    });
  };

  const restoreFromFile = async () => {
    const f = await call('dialog.open', { title: 'Elegir copia de seguridad (.db)', filters: [{ name: 'Copia de Beyblade X Vault', extensions: ['db'] }] });
    if (f) restore(f);
  };

  const exportJson = async (withImages: boolean) => {
    const file = await call('dialog.save', { defaultPath: `beyblade-x-vault-exportacion${withImages ? '-con-imagenes' : ''}.json`, filters: [{ name: 'JSON', extensions: ['json'] }] });
    if (!file) return;
    await doBusy('export', async () => {
      const r = await call('data.exportJson', file, withImages);
      toast('ok', tr("Exportación completa creada ({0})", fmtBytes(r.bytes)));
    });
  };

  const exportPocket = async () => {
    const file = await call('dialog.save', { defaultPath: 'beyblade-x-vault-movil.html', filters: [{ name: 'HTML', extensions: ['html'] }] });
    if (!file) return;
    await doBusy('pocket', async () => {
      const r = await call('data.exportPocket', file);
      toast('ok', tr("Archivo para el móvil creado ({0}). Pásatelo al teléfono y ábrelo con el navegador.", fmtBytes(r.bytes)));
      call('shell.showItem', r.file).catch(() => {});
    });
  };

  const importJson = async () => {
    const file = await call('dialog.open', { title: 'Importar exportación completa', filters: [{ name: 'Exportación JSON', extensions: ['json'] }] });
    if (!file) return;
    const ok = await confirm({
      title: tr("Importar exportación completa"),
      danger: true,
      typeToConfirm: 'IMPORTAR',
      confirmText: tr("Importar"),
      message: <div>{tr("Se reconstruirá la base de datos con el contenido del archivo y sustituirá a la actual. Antes se crea una copia de seguridad automática.")}</div>,
    });
    if (!ok) return;
    await doBusy('import', async () => {
      await call('data.importJson', file);
      toast('ok', tr("Datos importados correctamente"));
    });
  };

  const exportCsv = async (kind: string, label: string) => {
    const file = await call('dialog.save', { defaultPath: `beyblade-x-${label}.csv`, filters: [{ name: 'CSV', extensions: ['csv'] }] });
    if (!file) return;
    await doBusy('csv', async () => {
      await call('data.exportCsv', kind, file);
      toast('ok', tr("CSV exportado"));
    });
  };

  return (
    <div className="page" style={{ maxWidth: 1200 }}>
      <div className="page-head">
        <div>
          <h1>{tr("Ajustes")}</h1>
          <div className="subtitle">{tr("Idioma, apariencia, actualizaciones, copias de seguridad y datos")}</div>
        </div>
        <div className="actions">
          <button className="btn" onClick={() => setAbout(true)}>
            <Info size={15} /> {tr("Acerca de")}
          </button>
        </div>
      </div>

      <div className="grid cols-2" style={{ alignItems: 'start' }}>
        <div className="stack">
          <div className="panel">
            <div className="panel-head">
              <h3>{tr("Ajustes generales")}</h3>
            </div>
            <div className="stack">
              <Field label={<span className="row" style={{ gap: 6 }}><Languages size={14} /> {tr("Idioma")}</span>}>
                <div className="lang-grid">
                  {LANGUAGES.map((l) => (
                    <button
                      key={l.code}
                      className={`lang-option ${getLanguage() === l.code ? 'active' : ''}`}
                      onClick={async () => {
                        await call('settings.set', { language: l.code });
                        setLanguage(l.code);
                      }}
                    >
                      {l.name}
                    </button>
                  ))}
                </div>
              </Field>
              <Field label={tr("Tema")}>
                <div className="btn-group">
                  <button className={`btn ${settings.theme !== 'light' ? 'active' : ''}`} onClick={() => set({ theme: 'dark' })}>
                    <Moon size={15} /> {tr("Oscuro")}
                  </button>
                  <button className={`btn ${settings.theme === 'light' ? 'active' : ''}`} onClick={() => set({ theme: 'light' })}>
                    <Sun size={15} /> {tr("Claro")}
                  </button>
                </div>
              </Field>
              <div className="form-grid">
                <Field label={tr("Tamaño de la interfaz")}>
                  <select className="input" value={settings.uiScale || '100'} onChange={(e) => set({ uiScale: e.target.value })}>
                    <option value="90">90 %</option>
                    <option value="100">100 %</option>
                    <option value="110">110 %</option>
                    <option value="125">125 %</option>
                  </select>
                </Field>
                <Field label={tr("Animaciones")}>
                  <select className="input" value={settings.animations || 'on'} onChange={(e) => set({ animations: e.target.value })}>
                    <option value="on">{tr("Activadas")}</option>
                    <option value="off">{tr("Desactivadas")}</option>
                  </select>
                </Field>
                <Field label={tr("Moneda predeterminada")} hint={tr("Para los precios de compra")}>
                  <select className="input" value={settings.currency || 'EUR'} onChange={(e) => set({ currency: e.target.value })}>
                    {['EUR', 'USD', 'JPY', 'CNY', 'GBP', 'CAD', 'AUD', 'MXN'].map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </Field>
                <Field label={tr("Avisar de nuevas versiones")}>
                  <select className="input" value={settings.checkUpdates || 'on'} onChange={(e) => set({ checkUpdates: e.target.value })}>
                    <option value="on">{tr("Sí")}</option>
                    <option value="off">{tr("No")}</option>
                  </select>
                </Field>
                <div className="span-all">
                  <UpdateChecker version={info.version} portableFolder={info.portable} />
                </div>
              </div>
            </div>
          </div>

          <div className="panel">
            <div className="panel-head">
              <h3>{tr("Actualización del catálogo")}</h3>
            </div>
            <Field label={tr("Frecuencia")} hint={tr("Desactivada por defecto. La aplicación funciona igual aunque la actualización falle o no haya Internet.")}>
              <select className="input" value={settings.autoUpdate} onChange={(e) => set({ autoUpdate: e.target.value })}>
                <option value="manual">{tr("Manual")}</option>
                <option value="startup">{tr("Al iniciar la aplicación")}</option>
                <option value="weekly">{tr("Semanal")}</option>
                <option value="monthly">{tr("Mensual")}</option>
              </select>
            </Field>
            <div className="small muted" style={{ marginTop: 10 }}>
              {tr("Fuentes:")} {(sources ?? []).filter((s) => s.kind === 'api' || s.kind === 'html').map((s) => s.name).join(' · ')}
            </div>
          </div>

          <div className="panel">
            <div className="panel-head">
              <h3>{tr("Ubicación de los datos")}</h3>
            </div>
            <dl className="kv" style={{ gridTemplateColumns: '150px 1fr' }}>
              <dt>{tr("Modo")}</dt>
              <dd>{info.portable ? tr("Portable (carpeta junto al ejecutable)") : tr("Estándar (carpeta de usuario)")}</dd>
              <dt>{tr("Carpeta de datos")}</dt>
              <dd className="mono" style={{ wordBreak: 'break-all' }}>
                {info.dataDir}
              </dd>
              <dt>{tr("Base de datos")}</dt>
              <dd>
                {fmtBytes(info.dbSize)} {tr("· esquema v")}{info.schemaVersion}
              </dd>
            </dl>
            <div className="row" style={{ marginTop: 12 }}>
              <button className="btn sm" onClick={() => call('shell.openPath', info.dataDir)}>
                <FolderOpen size={14} /> {tr("Abrir carpeta")}
              </button>
            </div>
            <div className="small muted" style={{ marginTop: 10 }}>
              {info.portable
                ? tr("Los datos viajan con la carpeta del programa. Copia la carpeta completa para moverla.")
                : tr("Puedes mover el ejecutable donde quieras: los datos se quedan en tu carpeta de usuario. Para usar el modo portable, crea una carpeta llamada \"BeybladeXVault-Data\" junto al .exe (ver README).")}
            </div>
          </div>

          <div className="panel">
            <div className="panel-head">
              <h3>
                <Keyboard size={15} style={{ verticalAlign: -2 }} /> {tr("Atajos de teclado")}
              </h3>
            </div>
            <div className="kv" style={{ gridTemplateColumns: '120px 1fr' }}>
              {[
                [tr("Ctrl K  ó  /"), tr("Buscador global")],
                [tr("Ctrl N"), tr("Añadir pack")],
                [tr("Ctrl B"), tr("Nueva build")],
                [tr("Ctrl 1 … 9"), tr("Ir a cada sección")],
                [tr("Ctrl ,"), tr("Ajustes")],
                [tr("D"), tr("Desmontar (en la ficha de un Beyblade)")],
                [tr("R"), tr("Restaurar montaje original (en la ficha de un Beyblade)")],
                [tr("Esc"), tr("Cerrar ventanas")],
                [tr("↑ ↓ Enter"), tr("Navegar en buscadores y selectores")],
              ].map(([k, v]) => (
                <React.Fragment key={k}>
                  <dt>
                    <kbd>{k}</kbd>
                  </dt>
                  <dd>{v}</dd>
                </React.Fragment>
              ))}
            </div>
          </div>
        </div>

        <div className="stack">
          <div className="panel">
            <div className="panel-head">
              <h3>
                <ShieldCheck size={15} style={{ verticalAlign: -2 }} /> {tr("Copias de seguridad")}
              </h3>
              <div className="actions">
                <button
                  className="btn primary sm"
                  disabled={!!busy}
                  onClick={() =>
                    doBusy('backup', async () => {
                      const b = await call('backup.create', 'manual');
                      toast('ok', `Copia creada: ${b.fileName}`);
                    })
                  }
                >
                  {busy === 'backup' ? <Spinner size={13} /> : <HardDriveDownload size={14} />} {tr("Crear copia ahora")}
                </button>
              </div>
            </div>
            <div className="small muted" style={{ marginBottom: 12 }}>
              {tr("Los cambios se guardan automáticamente en la base de datos al instante. Además se crean copias completas automáticas y siempre antes de cada actualización del catálogo, importación o restauración.")}
            </div>
            <div className="form-grid">
              <Field label={tr("Copia automática")}>
                <select className="input" value={settings.autoBackup} onChange={(e) => set({ autoBackup: e.target.value })}>
                  <option value="off">{tr("Desactivada")}</option>
                  <option value="startup">{tr("Cada vez que se abre la app")}</option>
                  <option value="daily">{tr("Diaria (al abrir)")}</option>
                  <option value="weekly">{tr("Semanal (al abrir)")}</option>
                </select>
              </Field>
              <Field label={tr("Copias automáticas a conservar")}>
                <input type="number" min={3} max={500} className="input" value={settings.backupKeep} onChange={(e) => set({ backupKeep: e.target.value })} />
              </Field>
              <Field label={tr("Carpeta de copias")} className="span-all" hint={tr("Puedes elegir otra unidad, una carpeta sincronizada en la nube o un USB.")}>
                <div className="row nowrap">
                  <input className="input mono" readOnly value={info.backupDir} />
                  <button
                    className="btn"
                    onClick={async () => {
                      const d = await call('dialog.open', { title: 'Carpeta para las copias de seguridad', directory: true });
                      if (d) set({ backupDir: d });
                    }}
                  >
                    {tr("Cambiar")}
                  </button>
                  {settings.backupDir && (
                    <button className="btn ghost" onClick={() => set({ backupDir: '' })} title={tr("Volver a la carpeta por defecto")}>
                      <RotateCcw size={14} />
                    </button>
                  )}
                  <button className="btn icon" onClick={() => call('shell.openPath', info.backupDir)} title={tr("Abrir carpeta")}>
                    <FolderOpen size={14} />
                  </button>
                </div>
              </Field>
            </div>
            <div className="divider" />
            <div className="row" style={{ marginBottom: 10 }}>
              <b>{tr("Copias disponibles")}</b>
              <span className="spacer" />
              <button className="btn sm" onClick={restoreFromFile} disabled={!!busy}>
                <Upload size={14} /> {tr("Restaurar desde archivo…")}
              </button>
            </div>
            <div style={{ maxHeight: 320, overflow: 'auto' }}>
              {!backups?.length ? (
                <div className="muted small">{tr("Todavía no hay copias.")}</div>
              ) : (
                <div className="list">
                  {backups.map((b) => (
                    <div key={b.filePath} className="list-item">
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div className="small" style={{ fontWeight: 600 }}>
                          {fmtDateTime(b.createdAt)} <span className="badge">{b.reason}</span>
                        </div>
                        <div className="small muted ellipsis mono">{b.fileName}</div>
                      </div>
                      <span className="small muted">{fmtBytes(b.byteSize)}</span>
                      {b.exists ? (
                        <>
                          <button className="btn sm" disabled={!!busy} onClick={() => restore(b.filePath)}>
                            {tr("Restaurar")}
                          </button>
                          <button className="btn sm icon ghost" onClick={() => call('shell.showItem', b.filePath)} title={tr("Mostrar en carpeta")}>
                            <FolderOpen size={13} />
                          </button>
                          <button
                            className="btn sm icon ghost"
                            title={tr("Eliminar copia")}
                            onClick={async () => {
                              if (await confirm({ title: tr("Eliminar copia"), danger: true, message: `¿Eliminar definitivamente ${b.fileName}?`, confirmText: tr("Eliminar") })) call('backup.delete', b.filePath).catch(onError);
                            }}
                          >
                            <Trash2 size={13} />
                          </button>
                        </>
                      ) : (
                        <span className="badge danger">{tr("No encontrada")}</span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="divider" />
            <div className="row">
              <button
                className="btn sm"
                onClick={() =>
                  doBusy('integrity', async () => {
                    setIntegrity(await call('backup.integrity'));
                  })
                }
              >
                <Database size={14} /> {tr("Comprobar integridad de la base de datos")}
              </button>
              {integrity && (integrity.ok ? <span className="badge ok">{tr("Base de datos correcta")}</span> : <span className="badge danger">{tr("Problemas detectados")}</span>)}
            </div>
            {integrity && !integrity.ok && (
              <div style={{ marginTop: 10 }}>
                <Alert kind="danger">
                  {integrity.messages.slice(0, 10).map((m, i) => (
                    <div key={i}>{m}</div>
                  ))}
                  {tr("Restaura una copia de seguridad reciente.")}
                </Alert>
              </div>
            )}
          </div>

          <div className="panel">
            <div className="panel-head">
              <h3>{tr("Llevar al móvil")}</h3>
            </div>
            <div className="stack">
              <div className="small muted">
                {tr("Crea un único archivo con tu colección, tus piezas, tus builds y tu lista de deseos, adaptado a la pantalla del móvil. Pásatelo por WhatsApp, Telegram, correo o la nube y ábrelo con el navegador del teléfono: funciona sin internet y sin instalar nada. Es sólo de consulta; si cambias algo en el PC, vuelve a exportarlo.")}
              </div>
              <div className="row">
                <button className="btn primary" disabled={!!busy} onClick={exportPocket}>
                  <Smartphone size={14} /> {tr("Exportar para el móvil")}
                </button>
              </div>
            </div>
          </div>

          <div className="panel">
            <div className="panel-head">
              <h3>{tr("Exportar e importar datos")}</h3>
            </div>
            <div className="stack">
              <div className="row">
                <button className="btn" disabled={!!busy} onClick={() => exportJson(false)}>
                  <Download size={14} /> {tr("Exportación completa (JSON)")}
                </button>
                <button className="btn" disabled={!!busy} onClick={() => exportJson(true)}>
                  <Download size={14} /> {tr("Completa con imágenes")}
                </button>
                <button className="btn" disabled={!!busy} onClick={importJson}>
                  <Upload size={14} /> {tr("Importar exportación JSON")}
                </button>
              </div>
              <div className="row">
                <span className="small muted">{tr("CSV:")}</span>
                <button className="btn sm" onClick={() => exportCsv('packs', 'packs')}>
                  {tr("Packs")}
                </button>
                <button className="btn sm" onClick={() => exportCsv('beyblades', 'beyblades')}>
                  {tr("Beyblades")}
                </button>
                <button className="btn sm" onClick={() => exportCsv('pieces', 'inventario')}>
                  {tr("Inventario")}
                </button>
                <button className="btn sm" onClick={() => exportCsv('builds', 'builds')}>
                  {tr("Builds")}
                </button>
                <button className="btn sm" onClick={() => exportCsv('history', 'historial')}>
                  {tr("Historial")}
                </button>
              </div>
              <div className="small muted">{tr("El CSV usa punto y coma y codificación UTF-8 con BOM: se abre directamente en Excel en español.")}</div>
            </div>
          </div>
        </div>
      </div>
      {about && (
        <Modal title={tr("Beyblade X Vault")} size="lg" onClose={() => setAbout(false)}>
          <div className="stack">
            <div>
              {tr("Versión")} <b>{info.version}</b> {tr("· esquema de base de datos v")}{info.schemaVersion}
            </div>
            <div>{tr("Gestor personal de colección, piezas físicas, montajes de fábrica y builds competitivas de Beyblade X. Funciona sin Internet; sólo la actualización del catálogo y las imágenes remotas usan la red.")}</div>
            <div>
              {tr("Creada por")} <b className="by-name">{APP_CONFIG.author}</b>
            </div>
            <div className="divider" />
            <LegalText />
            <div className="small muted mono" style={{ wordBreak: 'break-all' }}>
              {info.dbPath}
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

function UpdateChecker({ version, portableFolder }: { version: string; portableFolder: boolean }) {
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<Awaited<ReturnType<typeof call<'app.checkUpdate'>>> | null>(null);
  const check = async () => {
    setBusy(true);
    try {
      setRes(await call('app.checkUpdate'));
    } catch {
      setRes(null);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="row">
      <button className="btn sm" onClick={check} disabled={busy}>
        {busy ? <Spinner size={13} /> : <RotateCcw size={14} />} {tr("Buscar actualizaciones")}
      </button>
      <span className="small muted">{tr("Versión instalada: v{0}", version)}</span>
      {res?.status === 'up_to_date' && <span className="badge ok">{tr("Tienes la última versión")}</span>}
      {res?.status === 'available' && (
        <>
          <span className="badge accent">{tr("Nueva versión: v{0}", res.latest)}</span>
          <button className="btn primary sm" onClick={() => downloadUpdate(res, portableFolder)}>
            <Download size={14} /> {tr("Descargar")}
          </button>
        </>
      )}
      {res?.status === 'unavailable' && <span className="badge">{tr("Todavía no hay versiones publicadas")}</span>}
      {res?.status === 'offline' && <span className="badge warn">{tr("Sin conexión a Internet")}</span>}
      {res?.status === 'disabled' && <span className="badge">{tr("Comprobación de versiones no configurada")}</span>}
    </div>
  );
}
