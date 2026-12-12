import React, { useEffect, useRef, useState } from 'react';
import { Clipboard, ImageDown, Share2 } from 'lucide-react';
import { call } from '../lib/api';
import { ExplodedView, type ExplodedPart } from './Exploded';
import { Modal, useErrorHandler, useToast } from './ui';
import { t as tr } from '../i18n';

/** Espera a que terminen de cargar las imágenes de la tarjeta antes de capturarla. */
async function imagesReady(el: HTMLElement) {
  const imgs = [...el.querySelectorAll('img')];
  await Promise.all(imgs.map((img) => (img.complete ? null : new Promise((r) => ((img.onload = r), (img.onerror = r), setTimeout(r, 4000))))));
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
}

/** Zona de la tarjeta en píxeles de la ventana (teniendo en cuenta el zoom de la interfaz). */
function rectOf(el: HTMLElement) {
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top, width: r.width, height: r.height };
}

/** Ventana con una tarjeta de la build lista para guardar como imagen o copiar al portapapeles. */
export function ShareBuildModal({ name, config, subtitle, parts, onClose }: { name: string; config: string; subtitle?: string; parts: ExplodedPart[]; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const onError = useErrorHandler();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    // La animación de entrada de las capas termina antes de permitir la captura.
    const t = setTimeout(() => setReady(true), 900);
    return () => clearTimeout(t);
  }, []);
  const run = async (kind: 'file' | 'clipboard') => {
    if (!ref.current) return;
    setBusy(true);
    try {
      await imagesReady(ref.current);
      const rect = rectOf(ref.current);
      if (kind === 'file') {
        const p = await call('window.captureToFile', rect, name);
        if (p) toast('ok', tr('Imagen guardada'));
      } else {
        await call('window.captureToClipboard', rect);
        toast('ok', tr('Imagen copiada: pégala donde quieras (Ctrl+V)'));
      }
    } catch (e) {
      onError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      title={tr('Compartir build')}
      icon={<Share2 size={18} />}
      onClose={onClose}
      footer={
        <>
          <button className="btn" disabled={busy || !ready} onClick={() => run('clipboard')}>
            <Clipboard size={15} /> {tr('Copiar imagen')}
          </button>
          <button className="btn primary" disabled={busy || !ready} onClick={() => run('file')}>
            <ImageDown size={15} /> {tr('Guardar como PNG')}
          </button>
        </>
      }
    >
      <div className="share-wrap">
        <div className="share-card" ref={ref}>
          <div className="share-head">
            <div className="share-title">{name}</div>
            <div className="share-config">{config}</div>
            {subtitle && <div className="share-sub">{subtitle}</div>}
          </div>
          <ExplodedView parts={parts} />
          <div className="share-foot">
            <span>
              BEYBLADE <b>X</b> VAULT
            </span>
            <span className="share-foot-note">{tr('App no oficial · hecha por fans para fans')}</span>
          </div>
        </div>
      </div>
    </Modal>
  );
}
