import React, { useState } from 'react';
import { Heart } from 'lucide-react';
import { call } from '../lib/api';
import { useErrorHandler, useToast } from './ui';
import { t as tr } from '../i18n';

/** Corazón para añadir o quitar un producto de la lista de deseos (se ve en Mejores compras). */
export function WishButton({ productId, wished, label }: { productId: number; wished: boolean; label?: boolean }) {
  const onError = useErrorHandler();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const toggle = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (busy) return;
    setBusy(true);
    try {
      await call('buys.setWished', productId, !wished);
      toast('ok', wished ? tr('Quitado de tu lista de deseos') : tr('Añadido a tu lista de deseos (la ves en Mejores compras)'));
    } catch (err) {
      onError(err);
    } finally {
      setBusy(false);
    }
  };
  const title = wished ? tr('Quitar de la lista de deseos') : tr('Añadir a la lista de deseos');
  if (label)
    return (
      <button className={`btn ${wished ? 'wish-on' : ''}`} onClick={toggle} disabled={busy} aria-pressed={wished} title={title}>
        <Heart size={15} className={wished ? 'wish-fill' : ''} /> {wished ? tr('En tu lista de deseos') : tr('Añadir a la lista de deseos')}
      </button>
    );
  return (
    <button className={`wish-btn ${wished ? 'on' : ''}`} onClick={toggle} disabled={busy} aria-pressed={wished} title={title}>
      <Heart size={15} />
    </button>
  );
}
