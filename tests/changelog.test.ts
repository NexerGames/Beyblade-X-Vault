import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { parseChangelog } from '../src/renderer/lib/changelog';

describe('Changelog de la ventana de actualización', () => {
  it('muestra las novedades de RELEASE_NOTES.md sin el título ni el pie', () => {
    const blocks = parseChangelog(fs.readFileSync('RELEASE_NOTES.md', 'utf8'), 'es');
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

  it('elige la sección del idioma de la app', () => {
    const md = fs.readFileSync('RELEASE_NOTES.md', 'utf8');
    const head = (l: string) => parseChangelog(md, l)[0].text;
    expect(head('es')).toMatch(/Novedades/);
    expect(head('en')).toMatch(/What's new/);
    expect(head('ja')).toMatch(/新機能/);
    expect(head('zh')).toMatch(/更新内容/);
    expect(head('fr')).toMatch(/What's new/); // sin sección propia → inglés
    for (const l of ['es', 'en', 'ja', 'zh']) {
      const all = parseChangelog(md, l).map((b) => b.text).join(' ');
      expect(all).not.toMatch(/lang:|Todos tus datos son privados/);
    }
  });

  it('las notas antiguas sin secciones se muestran enteras', () => {
    const blocks = parseChangelog('### Novedades / What\'s new\n- Uno · One', 'ja');
    expect(blocks).toEqual([{ kind: 'h', text: "Novedades / What's new" }, { kind: 'li', text: 'Uno · One' }]);
  });
});
