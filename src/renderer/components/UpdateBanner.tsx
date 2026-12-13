import React, { useEffect, useState } from 'react';
import { Download, RefreshCw, ShieldCheck, Sparkles } from 'lucide-react';
import { call } from '../lib/api';
import { fmtDate } from '../lib/format';
import { Modal } from './ui';
import { getLanguage, t as tr } from '../i18n';
import { parseChangelog } from '../lib/changelog';

type UpdateInfo = Awaited<ReturnType<typeof call<'app.checkUpdate'>>>;

/** Descarga la versión adecuada: el .exe, o el .zip si se usa la versión carpeta. */
export function downloadUpdate(u: UpdateInfo, portableFolder: boolean) {
  const url = (portableFolder ? u.zipUrl : u.exeUrl) ?? u.exeUrl ?? u.pageUrl;
  if (url) call('shell.openExternal', url).catch(() => {});
}

function Inline({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith('**') && p.endsWith('**') ? <b key={i}>{p.slice(2, -2)}</b> : p.startsWith('`') && p.endsWith('`') ? <code key={i}>{p.slice(1, -1)}</code> : <React.Fragment key={i}>{p}</React.Fragment>,
      )}
    </>
  );
}

export function Changelog({ notes }: { notes: string }) {
  const blocks = parseChangelog(notes, getLanguage());
  const out: React.ReactNode[] = [];
  let list: React.ReactNode[] = [];
  const flush = () => {
    if (list.length) out.push(<ul key={'ul' + out.length}>{list}</ul>);
    list = [];
  };
  blocks.forEach((b, i) => {
    if (b.kind === 'li') return list.push(<li key={i}><Inline text={b.text} /></li>);
    flush();
    out.push(b.kind === 'h' ? <h4 key={i}><Inline text={b.text} /></h4> : <p key={i}><Inline text={b.text} /></p>);
  });
  flush();
  return <div className="changelog">{out}</div>;
}

/** Versión que el usuario ha decidido saltarse: no se vuelve a avisar de ella (sí de las siguientes). */
export const SKIP_KEY = 'bxv:skippedVersion';

type Phase = { kind: 'idle' } | { kind: 'downloading'; done: number; total: number | null } | { kind: 'ready'; verified: boolean } | { kind: 'error'; message: string };

export function UpdateBanner({ update, portableFolder, onClose }: { update: UpdateInfo; portableFolder: boolean; onClose: () => void }) {
  // Ventana típica de "Hay una nueva actualización" con el changelog, al detectarla.
  const [notes, setNotes] = useState(!!update.notes);
  const [started, setStarted] = useState(false);
  // La versión portable .exe puede actualizarse sola; la versión carpeta, no.
  const [canInstall, setCanInstall] = useState(false);
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });
  useEffect(() => {
    call('update.canInstall').then(setCanInstall, () => setCanInstall(false));
    return window.vault.onEvent((ev) => {
      if (ev?.type === 'update-progress') setPhase({ kind: 'downloading', done: ev.done, total: ev.total });
    });
  }, []);
  const install = async () => {
    setPhase({ kind: 'downloading', done: 0, total: update.exeSize ?? null });
    try {
      const r = await call('update.download');
      setPhase({ kind: 'ready', verified: r.verified });
    } catch (e) {
      setPhase({ kind: 'error', message: (e as Error).message });
    }
  };
  const mb = (n: number) => (n / 1048576).toFixed(0);
  const primary = () => (canInstall ? install() : (downloadUpdate(update, portableFolder), setStarted(true)));
  return (
    <>
      <div className="update-banner">
        <Sparkles size={18} color="var(--accent)" />
        <div style={{ flex: 1 }}>
          <b>{tr('¡Nueva versión disponible! v{0}', update.latest)}</b>{' '}
          <span className="muted small">{tr('(tienes la v{0})', update.current)}</span>
          {phase.kind === 'downloading' && (
            <div className="small">
              {tr('Descargando… {0} de {1} MB', mb(phase.done), phase.total ? mb(phase.total) : '?')}
              <div className="mini-bar" style={{ width: 220, marginTop: 4 }}>
                <div style={{ width: `${phase.total ? Math.min(100, (phase.done / phase.total) * 100) : 5}%` }} />
              </div>
            </div>
          )}
          {phase.kind === 'ready' && (
            <div className="small">
              <ShieldCheck size={13} style={{ verticalAlign: '-2px', color: 'var(--ok)' }} />{' '}
              {phase.verified ? tr('Descargada y comprobada con la huella publicada en GitHub.') : tr('Descargada.')} {tr('Al reiniciar se hace una copia de seguridad y se abre la versión nueva. Tu colección se conserva.')}
            </div>
          )}
          {phase.kind === 'error' && <div className="small" style={{ color: 'var(--danger)' }}>{tr('No se pudo actualizar: {0}', phase.message)}</div>}
          {phase.kind === 'idle' && started && <div className="small">{tr('Se está descargando en tu navegador. Cuando termine, cierra esta app y abre el archivo nuevo: tu colección se conserva.')}</div>}
          {phase.kind === 'idle' && !started && <div className="small muted">{canInstall ? tr('¿Quieres actualizar ahora? Se descarga y se instala sola.') : tr('¿Quieres descargarla?')}</div>}
        </div>
        {update.notes && (
          <button className="btn ghost sm" onClick={() => setNotes(true)}>
            {tr('Ver novedades')}
          </button>
        )}
        {phase.kind === 'ready' ? (
          <button className="btn primary sm" onClick={() => call('update.restart').catch((e) => setPhase({ kind: 'error', message: (e as Error).message }))}>
            <RefreshCw size={14} /> {tr('Reiniciar y actualizar')}
          </button>
        ) : (
          <button className="btn primary sm" disabled={phase.kind === 'downloading'} onClick={primary}>
            <Download size={14} /> {canInstall ? tr('Actualizar ahora') : tr('Descargar')}
          </button>
        )}
        {phase.kind === 'error' && (
          <button className="btn sm" onClick={() => (downloadUpdate(update, portableFolder), setStarted(true), setPhase({ kind: 'idle' }))}>
            {tr('Descargar desde GitHub')}
          </button>
        )}
        <button className="btn ghost sm" onClick={onClose}>
          {tr('Más tarde')}
        </button>
      </div>
      {notes && (
        <Modal
          title={tr('Nueva actualización detectada')}
          size="sm"
          icon={<Sparkles size={18} color="var(--accent)" />}
          onClose={() => setNotes(false)}
          footer={
            <>
              <button
                className="btn ghost sm"
                onClick={() => {
                  localStorage.setItem(SKIP_KEY, update.latest ?? '');
                  setNotes(false);
                  onClose();
                }}
              >
                {tr('Saltar esta versión')}
              </button>
              <span className="spacer" />
              <button className="btn" onClick={() => setNotes(false)}>
                {tr('Más tarde')}
              </button>
              {phase.kind === 'idle' && (
                <button className="btn primary" onClick={() => (primary(), setNotes(false))}>
                  <Download size={14} /> {canInstall ? tr('Actualizar ahora') : tr('Descargar')}
                </button>
              )}
            </>
          }
        >
          <div className="update-versions">
            <span className="muted">v{update.current}</span> → <b>v{update.latest}</b>
            {update.publishedAt && <span className="small muted"> · {fmtDate(update.publishedAt)}</span>}
          </div>
          <div className="changelog-title">{tr('Novedades')}</div>
          <Changelog notes={update.notes ?? ''} />
          <div className="small muted" style={{ marginTop: 10 }}>{tr('Tu colección se conserva al actualizar.')}</div>
        </Modal>
      )}
    </>
  );
}
