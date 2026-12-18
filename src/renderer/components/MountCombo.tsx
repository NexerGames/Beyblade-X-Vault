import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Wrench } from 'lucide-react';
import { call } from '../lib/api';
import { useData } from '../lib/hooks';
import { Alert, Loading, Modal, VaultImg, useErrorHandler, useToast } from './ui';
import { t as tr } from '../i18n';

/** Pieza de una combinación competitiva ya enlazada con el catálogo. */
export interface ComboPart {
  slot: string;
  slotLabel: string;
  name: string;
  partId: number | null;
  imageId?: number | null;
  imageUrl?: string | null;
}
export interface MountableCombo {
  displayName: string;
  parts: ComboPart[];
  bladeType?: string | null;
}

type Piece = Awaited<ReturnType<typeof call<'inventory.pieces'>>>[number];

const STRATEGY_BY_TYPE: Record<string, string> = { attack: 'attack', defense: 'defense', stamina: 'stamina', balance: 'balance' };

/** Orden de preferencia de una unidad para montarla en el Beyblade destino. */
function rank(p: Piece, target: number | null) {
  if (target && p.mountedBeybladeId === target) return 0;
  if (p.state === 'free') return 1;
  if (p.state === 'damaged' && !p.mountedBeybladeId && !p.reservedBuildId) return 2;
  if (p.mountedBeybladeId && !p.reservedBuildId) return 3;
  return 4;
}

function unitLabel(p: Piece, target: number | null) {
  const where = p.mountedBeybladeId
    ? p.mountedBeybladeId === target
      ? tr("ya está montada aquí")
      : tr("montada en {0}", p.mountedBeybladeName)
    : p.reservedBuildId
      ? tr("reservada por la build {0}", p.reservedBuildName)
      : p.state === 'damaged'
        ? tr("libre (dañada)")
        : tr("libre");
  return `${p.code} · ${where}`;
}

/**
 * Montar una combinación de Competitivo en uno de tus Beyblades: eliges el Beyblade y, para cada pieza,
 * de dónde sale (libre o de otro Beyblade). Se guarda también en Mis builds.
 */
export function MountComboModal({ combo, onClose }: { combo: MountableCombo; onClose: () => void }) {
  const navigate = useNavigate();
  const toast = useToast();
  const onError = useErrorHandler();
  const { data: beys } = useData(() => call('collection.beyblades', { sort: 'name' }), []);
  const { data: units } = useData(
    () => Promise.all(combo.parts.map((p) => (p.partId ? call('inventory.pieces', { partId: p.partId }) : Promise.resolve([] as Piece[])))),
    [combo.displayName],
  );
  const [target, setTarget] = useState<number | null>(null);
  const [choice, setChoice] = useState<Record<string, number | null>>({});
  const [saveBuild, setSaveBuild] = useState(true);
  const [busy, setBusy] = useState(false);

  // Beyblade propuesto: donde ya está montada la mayoría de piezas del combo (empezando por el Blade).
  useEffect(() => {
    if (!units || !beys || target) return;
    const score = new Map<number, number>();
    units.forEach((list, i) => list.forEach((u) => u.mountedBeybladeId && score.set(u.mountedBeybladeId, (score.get(u.mountedBeybladeId) ?? 0) + (i === 0 ? 1.5 : 1))));
    const best = [...score.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    if (best && beys.some((b) => b.id === best)) setTarget(best);
  }, [units, beys]);

  // Unidad propuesta para cada pieza según el Beyblade elegido.
  useEffect(() => {
    if (!units) return;
    const next: Record<string, number | null> = {};
    combo.parts.forEach((p, i) => {
      const sorted = [...units[i]].sort((a, b) => rank(a, target) - rank(b, target) || a.code.localeCompare(b.code));
      next[p.slot] = sorted[0]?.id ?? null;
    });
    setChoice(next);
  }, [units, target]);

  const targetBey = beys?.find((b) => b.id === target) ?? null;
  const chosen = useMemo(
    () => combo.parts.map((p, i) => ({ part: p, unit: units?.[i].find((u) => u.id === choice[p.slot]) ?? null, units: units?.[i] ?? [] })),
    [units, choice, combo],
  );
  const missing = chosen.filter((c) => !c.units.length);
  const ready = !!targetBey && chosen.every((c) => c.unit);

  // Qué va a pasar: piezas que salen de otros Beyblades y piezas del destino que quedan libres.
  const takes = chosen.filter((c) => c.unit?.mountedBeybladeId && c.unit.mountedBeybladeId !== target);
  const usedIds = new Set(chosen.map((c) => c.unit?.id ?? 0));
  const freed = (targetBey?.current ?? []).filter((c) => !usedIds.has(c.pieceId ?? -1));

  const go = async () => {
    if (!ready) return;
    setBusy(true);
    try {
      const pieces = Object.fromEntries(chosen.map((c) => [c.part.slot, c.unit!.id]));
      const r = await call('builds.mountCombo', {
        name: combo.displayName,
        strategy: STRATEGY_BY_TYPE[combo.bladeType ?? ''] ?? null,
        description: tr("Combinación competitiva montada desde Competitivo."),
        beybladeId: target!,
        pieces,
        saveBuild,
      });
      toast('ok', tr("{0} montado en {1}", combo.displayName, targetBey!.name) + (r.buildCreated ? ' · ' + tr("guardado en Mis builds") : r.buildId ? ' · ' + tr("ya estaba en Mis builds") : ''));
      onClose();
      navigate(`/coleccion/beyblade/${target}`);
    } catch (e) {
      onError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={tr("Montar \"{0}\"", combo.displayName)}
      icon={<Wrench size={18} />}
      size="lg"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            {tr("Cancelar")}
          </button>
          <button className="btn primary" disabled={!ready || busy} onClick={go}>
            <Wrench size={14} /> {tr("Montar")}
          </button>
        </>
      }
    >
      {!units || !beys ? (
        <Loading />
      ) : (
        <div className="stack">
          {missing.length > 0 && <Alert kind="warn">{tr("Te falta:")} {missing.map((m) => m.part.name).join(', ')}.</Alert>}
          <div className="field">
            <label>{tr("¿En qué Beyblade lo montas?")}</label>
            <select className="input" value={target ?? ''} onChange={(e) => setTarget(Number(e.target.value) || null)}>
              <option value="">{tr("Elegir Beyblade…")}</option>
              {beys.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} — {b.currentText}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>{tr("¿De dónde coges cada pieza?")}</label>
            <div className="mount-parts">
              {chosen.map((c) => (
                <div key={c.part.slot} className="mount-part">
                  <div className="thumb" style={{ width: 38, height: 38 }}>
                    <VaultImg imageId={c.part.imageId} url={c.part.imageUrl} thumb icon={<span />} />
                  </div>
                  <div style={{ minWidth: 0, flex: '0 0 150px' }}>
                    <div className="small muted">{tr(c.part.slotLabel)}</div>
                    <b className="ellipsis">{c.part.name}</b>
                  </div>
                  {c.units.length ? (
                    <select className="input" style={{ flex: 1, minWidth: 0 }} value={c.unit?.id ?? ''} onChange={(e) => setChoice({ ...choice, [c.part.slot]: Number(e.target.value) })}>
                      {[...c.units]
                        .sort((a, b) => rank(a, target) - rank(b, target) || a.code.localeCompare(b.code))
                        .map((u) => (
                          <option key={u.id} value={u.id}>
                            {unitLabel(u, target)}
                          </option>
                        ))}
                    </select>
                  ) : (
                    <span className="badge danger">{tr("No la tienes")}</span>
                  )}
                </div>
              ))}
            </div>
          </div>
          {targetBey && ready && (
            <div className="mount-summary small">
              {takes.map((c) => (
                <div key={c.part.slot} className="warn-line">
                  <AlertTriangle size={12} /> {tr("{0} se quedará sin {1} ({2})", c.unit!.mountedBeybladeName, tr(c.part.slotLabel), c.part.name)}
                </div>
              ))}
              {freed.map((f) => (
                <div key={f.slot} className="muted">
                  {tr("{0} de {1} quedará libre", f.partName, targetBey.name)}
                </div>
              ))}
              {!takes.length && !freed.length && (
                <div className="ok-line">
                  <CheckCircle2 size={12} /> {tr("No hace falta quitar piezas de otros Beyblades.")}
                </div>
              )}
            </div>
          )}
          <label className="check">
            <input type="checkbox" checked={saveBuild} onChange={(e) => setSaveBuild(e.target.checked)} /> {tr("Guardar también en Mis builds")}
          </label>
          <div className="small muted">{tr("El montaje de fábrica de cada Beyblade no cambia: podrás restaurarlo cuando quieras.")}</div>
        </div>
      )}
    </Modal>
  );
}
