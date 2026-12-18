import React, { useState } from 'react';
import { ArrowRight, Package, Undo2, Wrench } from 'lucide-react';
import { call } from '../lib/api';
import { useData } from '../lib/hooks';
import { Loading, Modal, VaultImg, useErrorHandler, useToast } from './ui';
import { t as tr } from '../i18n';
import { KIND_LABEL, type PartKind } from '../../shared/constants';

type Row = Awaited<ReturnType<typeof call<'assembly.previewDisassemble'>>>[number];

/**
 * Desmontar un Beyblade mostrando a dónde vuelve cada pieza (su Beyblade de fábrica, su set y su ubicación),
 * para saber dónde guardarla también en la vida real.
 */
export function DisassembleModal({ beybladeId, beybladeName, onClose, onDone }: { beybladeId: number; beybladeName: string; onClose: () => void; onDone?: () => void }) {
  const { data: rows } = useData(() => call('assembly.previewDisassemble', beybladeId), [beybladeId]);
  const [returnHome, setReturnHome] = useState(true);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const onError = useErrorHandler();
  const homeCount = (rows ?? []).filter((r) => r.dest === 'home').length;

  const go = async () => {
    setBusy(true);
    try {
      const r = await call('assembly.disassemble', beybladeId, { returnHome });
      toast('ok', tr("{0} desmontado", beybladeName) + (r.returned.length ? ' · ' + tr("{0} piezas devueltas a su sitio", r.returned.length) : ''));
      onClose();
      onDone?.();
    } catch (e) {
      onError(e);
    } finally {
      setBusy(false);
    }
  };

  const destination = (r: Row) => {
    if (r.dest === 'home' && returnHome)
      return (
        <div className="dest home">
          <b>{r.homeName}</b>
          <span className="small">{tr("se monta en su ranura {0}", tr(KIND_LABEL[r.homeSlot as PartKind] ?? r.homeSlot ?? ''))}</span>
        </div>
      );
    const why =
      r.dest === 'home'
        ? tr("Es de {0}", r.homeName)
        : r.dest === 'own'
          ? tr("Es de este Beyblade")
          : r.dest === 'occupied'
            ? tr("Es de {0}, pero ahora lleva {1}", r.homeName, r.occupiedBy)
            : tr("Pieza suelta (no viene con ningún Beyblade)");
    return (
      <div className="dest free">
        <b>{tr("Queda libre")}</b>
        <span className="small">{why}</span>
      </div>
    );
  };

  return (
    <Modal
      title={tr("Desmontar {0}", beybladeName)}
      icon={<Wrench size={18} />}
      size="lg"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            {tr("Cancelar")}
          </button>
          <button className="btn primary" disabled={busy || !rows?.length} onClick={go}>
            <Wrench size={14} /> {tr("Desmontar")}
          </button>
        </>
      }
    >
      {!rows ? (
        <Loading />
      ) : !rows.length ? (
        <div className="muted">{tr("Este Beyblade no tiene piezas montadas.")}</div>
      ) : (
        <div className="stack">
          <div className="small muted">{tr("Así queda cada pieza. Te sirve también para saber dónde guardarla en la vida real.")}</div>
          <div className="disasm-rows">
            {rows.map((r) => (
              <div key={r.slot} className="disasm-row">
                <div className="thumb" style={{ width: 40, height: 40 }}>
                  <VaultImg imageId={r.imageId} url={r.imageUrl} thumb icon={<span />} />
                </div>
                <div className="disasm-piece">
                  <div className="small muted">{tr(KIND_LABEL[r.slot as PartKind] ?? r.slot)}</div>
                  <b className="ellipsis">{r.partName}</b>
                  <div className="small muted ellipsis">
                    {r.code}
                    {r.packName && (
                      <>
                        {' · '}
                        <Package size={11} /> {r.packName}
                      </>
                    )}
                    {r.location && <> · 📍 {r.location}</>}
                  </div>
                </div>
                <ArrowRight size={20} className={`disasm-arrow ${r.dest === 'home' && returnHome ? 'home' : ''}`} />
                {destination(r)}
              </div>
            ))}
          </div>
          {homeCount > 0 && (
            <label className="check">
              <input type="checkbox" checked={returnHome} onChange={(e) => setReturnHome(e.target.checked)} /> <Undo2 size={13} /> {tr("Devolver cada pieza a su Beyblade de fábrica (si tiene la ranura vacía)")}
            </label>
          )}
          <div className="small muted">{tr("El montaje de fábrica no se modifica: podrás restaurarlo cuando quieras.")}</div>
        </div>
      )}
    </Modal>
  );
}
