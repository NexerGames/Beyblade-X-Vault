import React, { useState } from 'react';
import { Download, Sparkles } from 'lucide-react';
import { call } from '../lib/api';
import { fmtDate } from '../lib/format';
import { Modal } from './ui';
import { t as tr } from '../i18n';

type UpdateInfo = Awaited<ReturnType<typeof call<'app.checkUpdate'>>>;

/** Descarga la versión adecuada: el .exe, o el .zip si se usa la versión carpeta. */
export function downloadUpdate(u: UpdateInfo, portableFolder: boolean) {
  const url = (portableFolder ? u.zipUrl : u.exeUrl) ?? u.exeUrl ?? u.pageUrl;
  if (url) call('shell.openExternal', url).catch(() => {});
}

export function UpdateBanner({ update, portableFolder, onClose }: { update: UpdateInfo; portableFolder: boolean; onClose: () => void }) {
  const [notes, setNotes] = useState(false);
  const [started, setStarted] = useState(false);
  return (
    <>
      <div className="update-banner">
        <Sparkles size={18} color="var(--accent)" />
        <div style={{ flex: 1 }}>
          <b>{tr('¡Nueva versión disponible! v{0}', update.latest)}</b>{' '}
          <span className="muted small">{tr('(tienes la v{0})', update.current)}</span>
          {started && <div className="small">{tr('Se está descargando en tu navegador. Cuando termine, cierra esta app y abre el archivo nuevo: tu colección se conserva.')}</div>}
          {!started && <div className="small muted">{tr('¿Quieres descargarla?')}</div>}
        </div>
        {update.notes && (
          <button className="btn ghost sm" onClick={() => setNotes(true)}>
            {tr('Ver novedades')}
          </button>
        )}
        <button
          className="btn primary sm"
          onClick={() => {
            downloadUpdate(update, portableFolder);
            setStarted(true);
          }}
        >
          <Download size={14} /> {tr('Descargar')}
        </button>
        <button className="btn ghost sm" onClick={onClose}>
          {tr('Más tarde')}
        </button>
      </div>
      {notes && (
        <Modal
          title={tr('Novedades de la v{0}', update.latest)}
          icon={<Sparkles size={18} color="var(--accent)" />}
          onClose={() => setNotes(false)}
          footer={
            <>
              {update.pageUrl && (
                <button className="btn" onClick={() => call('shell.openExternal', update.pageUrl!).catch(() => {})}>
                  {tr('Ver en GitHub')}
                </button>
              )}
              <button className="btn primary" onClick={() => (downloadUpdate(update, portableFolder), setStarted(true), setNotes(false))}>
                <Download size={14} /> {tr('Descargar')}
              </button>
            </>
          }
        >
          {update.publishedAt && <div className="small muted" style={{ marginBottom: 8 }}>{tr('Publicada el {0}', fmtDate(update.publishedAt))}</div>}
          <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.5 }}>{update.notes}</div>
        </Modal>
      )}
    </>
  );
}
