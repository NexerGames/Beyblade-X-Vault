import { describe, expect, it } from 'vitest';
import { memDb, partId, registerShark, registerWizard } from './helpers';
import { registerPack } from '../src/core/services/collection';
import { swapSlot } from '../src/core/services/assembly';
import { pocketData, pocketHtml } from '../src/core/services/pocket';

describe('Versión de bolsillo (móvil)', () => {
  it('resume Beyblades, piezas agrupadas y montaje de fábrica de los modificados', () => {
    const db = memDb();
    const w = registerWizard(db, registerPack).beybladeIds[0];
    const s = registerShark(db, registerPack).beybladeIds[0];
    swapSlot(db, w, s, 'bit');
    const d = pocketData(db, '9.9.9');
    expect(d.beyblades).toHaveLength(2);
    const wiz = d.beyblades.find((b) => b.name.includes('Wizard'))!;
    expect(wiz.original).toBe(false);
    expect(wiz.factory!.map((p) => p.name)).toContain('Ball');
    expect(d.beyblades.every((b) => b.original || b.factory)).toBe(true);
    const ball = d.pieces.find((p) => p.name === 'Ball')!;
    expect(ball).toMatchObject({ total: 1, free: 0 });
    expect(ball.mounted).toHaveLength(1);
    expect(d.pieces.map((p) => p.family)).toEqual([...d.pieces.map((p) => p.family)].sort((a, b) => ['blade', 'ratchet', 'bit', 'other'].indexOf(a) - ['blade', 'ratchet', 'bit', 'other'].indexOf(b)));
    expect(partId(db, 'bit:ball')).toBeTruthy();
  });

  it('genera un HTML autónomo, adaptado al móvil y sin inyección de datos', () => {
    const db = memDb();
    registerWizard(db, registerPack, '</script><img src=x onerror=alert(1)>');
    const html = pocketHtml(db, '1.0.0');
    expect(html.startsWith('<!DOCTYPE html>')).toBe(true);
    expect(html).toContain('name="viewport"');
    expect(html).toContain('safe-area-inset-bottom');
    expect(html).toContain("default-src 'none'");
    // El nombre malicioso sólo aparece escapado dentro del JSON, nunca como etiqueta.
    expect(html).not.toContain('</script><img');
    expect(html.match(/<\/script>/g)).toHaveLength(2);
    expect(html).not.toMatch(/innerHTML/);
    const json = html.match(/<script type="application\/json" id="vault-data">([\s\S]*?)<\/script>/)![1];
    expect(JSON.parse(json).data.beyblades[0].name).toBe('</script><img src=x onerror=alert(1)>');
  });
});
