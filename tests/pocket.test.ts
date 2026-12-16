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

  it('genera un HTML autónomo, oscuro, legible sin scripts y sin inyección de datos', () => {
    const db = memDb();
    const evil = '</script><img src=x onerror=alert(1)>';
    registerWizard(db, registerPack, evil);
    const html = pocketHtml(db, '1.0.0');
    expect(html.startsWith('<!DOCTYPE html>')).toBe(true);
    expect(html).toContain('name="viewport"');
    expect(html).toContain('safe-area-inset-bottom');
    expect(html).toContain('<meta name="color-scheme" content="dark">');
    expect(html).not.toContain('prefers-color-scheme');
    expect(html).toContain("default-src 'none'");
    // El contenido ya está escrito en el HTML (se ve sin JavaScript, p. ej. en la vista previa del iPhone).
    const noScripts = html.replace(/<script[\s\S]*?<\/script>/g, '');
    expect(noScripts).toContain('WizardRod');
    expect(noScripts).toContain('5-70');
    expect(noScripts.match(/class="card"/g)!.length).toBeGreaterThanOrEqual(4);
    // El nombre malicioso sólo aparece escapado, nunca como etiqueta.
    expect(html).toContain('&lt;/script&gt;&lt;img src=x onerror=alert(1)&gt;');
    expect(html).not.toContain('<img src=x');
    expect(html.match(/<\/script>/g)).toHaveLength(2);
    expect(html).not.toMatch(/innerHTML/);
  });
});
