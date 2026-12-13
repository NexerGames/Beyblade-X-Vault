import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { parseChangelog } from '../src/renderer/lib/changelog';

describe('Changelog de la ventana de actualización', () => {
  it('muestra las novedades de RELEASE_NOTES.md sin el título ni el pie', () => {
    const blocks = parseChangelog(fs.readFileSync('RELEASE_NOTES.md', 'utf8'));
    expect(blocks[0].kind).toBe('h');
    expect(blocks.some((b) => b.kind === 'li')).toBe(true);
    expect(blocks.some((b) => /Beyblade X Vault$/.test(b.text))).toBe(false);
    expect(blocks.some((b) => /App no oficial/.test(b.text))).toBe(false);
  });

  it('no interpreta HTML: el texto queda como texto', () => {
    const blocks = parseChangelog('### Cambios\n- <img src=x onerror=alert(1)> **ok**');
    expect(blocks).toEqual([
      { kind: 'h', text: 'Cambios' },
      { kind: 'li', text: '<img src=x onerror=alert(1)> **ok**' },
    ]);
  });

  it('sin títulos devuelve todo el texto', () => {
    expect(parseChangelog('Arreglos varios\n\n- uno')).toEqual([
      { kind: 'p', text: 'Arreglos varios' },
      { kind: 'li', text: 'uno' },
    ]);
  });
});
