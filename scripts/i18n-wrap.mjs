// Envuelve con t() los textos visibles de la interfaz (JSX y cadenas "humanas").
// Uso: node scripts/i18n-wrap.mjs [--dry]
import ts from 'ts5';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve('src/renderer');
const files = [];
for (const dir of ['', 'pages', 'components']) {
  for (const f of fs.readdirSync(path.join(ROOT, dir))) if (f.endsWith('.tsx')) files.push(path.join(ROOT, dir, f));
}
const dry = process.argv.includes('--dry');

const TEXT_ATTRS = new Set(['placeholder', 'title', 'label', 'aria-label', 'hint', 'confirmText', 'cancelText', 'message', 'subtitle']);
const DENY_PROPS = new Set(['key', 'to', 'path', 'className', 'type', 'mode', 'kind', 'slot', 'status', 'strategy', 'result', 'sort', 'id', 'value', 'href', 'src', 'url', 'icon', 'color', 'level', 'action', 'code', 'entity', 'changeType', 'period', 'availability', 'family', 'name', 'extensions', 'locale', 'tab', 'f', 'state']);
const DENY_CALLS = new Set(['call', 'navigate', 'useLocalState', 'setItem', 'getItem', 'querySelector', 'addEventListener', 'removeEventListener', 'createElement', 'startsWith', 'endsWith', 'includes', 'test', 'replace', 'split', 'join', 'padStart', 'toLocaleString', 'toLocaleDateString', 'toLocaleTimeString', 'setParams', 'get', 'has', 'selectOption', 'locator', 'matchMedia', 'URL', 'Intl', 'NumberFormat', 'DateTimeFormat', 'require', 'tr', 'setLanguage', 'useState', 'setTab', 'setMode', 'setSort', 'setPeriod', 'indexOf', 'fill', 'push']);

const human = (s) => /\p{L}/u.test(s) && !/^(https?:|\/|#|vault-img|image\/|\.|[a-z0-9_-]+:)/.test(s) && (/\s/.test(s.trim()) || /[^\x00-\x7F]/.test(s) || /^[A-ZÁÉÍÓÚÑ¿¡]/.test(s)) && !/^[A-Z0-9_]+$/.test(s.trim()) && s.trim().length > 1;

function attrName(node) {
  for (let p = node.parent; p; p = p.parent) {
    if (ts.isJsxAttribute(p)) return p.name.getText();
    if (ts.isJsxElement(p) || ts.isJsxSelfClosingElement(p) || ts.isJsxFragment(p)) return null;
  }
  return null;
}

const TEXT_PROPS = new Set(['label', 'title', 'text', 'message', 'hint', 'placeholder', 'description', 'subtitle', 'confirmText', 'cancelText', 'section']);
function excluded(node) {
  let child = node;
  let viaTextProp = false;
  for (let p = node.parent; p; child = p, p = p.parent) {
    if (ts.isImportDeclaration(p) || ts.isExportDeclaration(p)) return true;
    if (ts.isBinaryExpression(p) && [ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken, ts.SyntaxKind.EqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsToken].includes(p.operatorToken.kind)) return true;
    if (ts.isCaseClause(p) && p.expression === child) return true;
    if (ts.isElementAccessExpression(p) && p.argumentExpression === child) return true;
    if (ts.isPropertyAssignment(p) && p.name === child) return true;
    if (ts.isPropertyAssignment(p) && p.initializer === child) {
      const n = p.name.getText().replace(/['"]/g, '');
      if (DENY_PROPS.has(n)) return true;
      if (TEXT_PROPS.has(n)) viaTextProp = true;
    }
    if (ts.isCallExpression(p) && p.arguments.includes(child)) {
      const callee = p.expression;
      const name = ts.isIdentifier(callee) ? callee.text : ts.isPropertyAccessExpression(callee) ? callee.name.text : '';
      if (DENY_CALLS.has(name)) return true;
    }
    if (ts.isNewExpression(p)) return true;
    if (ts.isJsxAttribute(p)) return !(TEXT_ATTRS.has(p.name.getText()) || viaTextProp);
    if (ts.isTypeNode(p) || ts.isLiteralTypeNode(p)) return true;
    if (ts.isJsxElement(p) || ts.isJsxSelfClosingElement(p)) return false;
    if (ts.isFunctionLike(p) || ts.isSourceFile(p)) return false;
  }
  return false;
}

let total = 0;
for (const file of files) {
  const src = fs.readFileSync(file, 'utf8');
  if (src.includes('// i18n:skip')) continue;
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const edits = [];
  const visit = (node) => {
    if (ts.isJsxText(node)) {
      const raw = node.getFullText(sf);
      const trimmed = raw.trim();
      if (trimmed && /\p{L}/u.test(trimmed)) {
        const lead = raw.slice(0, raw.indexOf(trimmed[0]));
        const trail = raw.slice(raw.lastIndexOf(trimmed[trimmed.length - 1]) + 1);
        const key = trimmed.replace(/\s*\n\s*/g, ' ');
        edits.push({ start: node.getFullStart(), end: node.getEnd(), text: `${lead}{tr(${JSON.stringify(key)})}${trail}` });
      }
      return;
    }
    if ((ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) && human(node.text) && !excluded(node)) {
      const inAttr = ts.isJsxAttribute(node.parent);
      const call = `tr(${JSON.stringify(node.text)})`;
      edits.push({ start: node.getStart(sf), end: node.getEnd(), text: inAttr ? `{${call}}` : call });
      return;
    }
    if (ts.isTemplateExpression(node) && !excluded(node)) {
      const parts = [node.head.text, ...node.templateSpans.map((s) => s.literal.text)];
      const statics = parts.join(' ');
      if (human(statics) && /\p{L}{2,}/u.test(statics) && !/^\s*$/.test(statics.replace(/[^\p{L}]/gu, ''))) {
        const nameAttr = attrName(node);
        if (nameAttr && !TEXT_ATTRS.has(nameAttr)) return;
        let key = node.head.text;
        const args = [];
        node.templateSpans.forEach((s, i) => {
          key += `{${i}}` + s.literal.text;
          args.push(s.expression.getText(sf));
        });
        // Sólo si hay texto real además de los huecos
        if (key.replace(/\{\d+\}/g, '').replace(/[^\p{L}]/gu, '').length >= 2) {
          edits.push({ start: node.getStart(sf), end: node.getEnd(), text: `tr(${JSON.stringify(key)}, ${args.join(', ')})` });
          return;
        }
      }
    }
    // Constantes de etiquetas: KIND_LABEL[x] -> t(KIND_LABEL[x])
    if (ts.isElementAccessExpression(node) && ts.isIdentifier(node.expression) && /_LABEL$/.test(node.expression.text) && !(ts.isCallExpression(node.parent) && node.parent.expression.getText(sf) === 'tr')) {
      if (!(ts.isPropertyAccessExpression(node.parent) || ts.isBinaryExpression(node.parent) && node.parent.left === node)) {
        // visitar hijos primero no es necesario: el índice no contiene texto
        edits.push({ start: node.getStart(sf), end: node.getEnd(), text: `tr(${node.getText(sf)})` });
        return;
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  if (!edits.length) continue;
  edits.sort((a, b) => b.start - a.start);
  let out = src;
  for (const e of edits) out = out.slice(0, e.start) + e.text + out.slice(e.end);
  // Importar t
  const rel = path.relative(path.dirname(file), path.join(ROOT, 'i18n')).replace(/\\/g, '/') || '.';
  const imp = `import { t as tr } from '${rel.startsWith('.') ? rel : './' + rel}';\n`;
  if (!/import \{ t as tr \} from/.test(out)) {
    const lastImport = [...out.matchAll(/^import .*?;\s*$/gms)].pop();
    const idx = lastImport ? lastImport.index + lastImport[0].length : 0;
    out = out.slice(0, idx) + (idx ? '\n' : '') + imp + out.slice(idx);
  }
  total += edits.length;
  console.log(`${path.relative(ROOT, file)}: ${edits.length}`);
  if (!dry) fs.writeFileSync(file, out);
}
console.log('Total:', total);
