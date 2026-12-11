// Envuelve con tc() los textos del núcleo que ve el usuario: resúmenes del historial
// (propiedad summary), mensajes de VaultError y de assert(). No toca SQL ni datos.
import ts from 'ts5';
import fs from 'node:fs';
import path from 'node:path';

const files = [];
const walk = (d) => {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p);
    else if (p.endsWith('.ts') && !p.endsWith('i18n.ts') && !p.endsWith('schema.ts')) files.push(p);
  }
};
walk('src/core');

const human = (s) => /\p{L}{2,}/u.test(s);
let total = 0;
for (const file of files) {
  const src = fs.readFileSync(file, 'utf8');
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const edits = [];
  const wrapExpr = (node) => {
    // Cadena o plantilla "humana" -> tc(...). Ternarios: se envuelven sus ramas.
    if (ts.isParenthesizedExpression(node)) return wrapExpr(node.expression);
    if (ts.isConditionalExpression(node)) return wrapExpr(node.whenTrue), wrapExpr(node.whenFalse);
    if ((ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) && human(node.text)) {
      edits.push({ start: node.getStart(sf), end: node.getEnd(), text: `tc(${JSON.stringify(node.text)})` });
    } else if (ts.isTemplateExpression(node)) {
      let key = node.head.text;
      const args = [];
      node.templateSpans.forEach((s, i) => {
        key += `{${i}}` + s.literal.text;
        args.push(s.expression.getText(sf));
      });
      if (human(key.replace(/\{\d+\}/g, ''))) edits.push({ start: node.getStart(sf), end: node.getEnd(), text: `tc(${JSON.stringify(key)}, ${args.join(', ')})` });
    } else if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
      wrapExpr(node.left), wrapExpr(node.right);
    }
  };
  const visit = (node) => {
    if (ts.isPropertyAssignment(node) && node.name.getText(sf) === 'summary') {
      wrapExpr(node.initializer);
      return;
    }
    if (ts.isNewExpression(node) && node.expression.getText(sf) === 'VaultError' && node.arguments?.[1]) {
      wrapExpr(node.arguments[1]);
      node.arguments.slice(2).forEach((a) => ts.forEachChild(a, visit));
      return;
    }
    if (ts.isCallExpression(node) && node.expression.getText(sf) === 'assert' && node.arguments[2]) {
      wrapExpr(node.arguments[2]);
      return;
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  if (!edits.length) continue;
  edits.sort((a, b) => b.start - a.start);
  let out = src;
  for (const e of edits) out = out.slice(0, e.start) + e.text + out.slice(e.end);
  if (!/import \{ tc \} from/.test(out)) {
    const rel = path.relative(path.dirname(file), 'src/core/i18n').replace(/\\/g, '/');
    const imp = `import { tc } from '${rel.startsWith('.') ? rel : './' + rel}';\n`;
    const last = [...out.matchAll(/^import [\s\S]*?;\s*$/gm)].pop();
    const idx = last ? last.index + last[0].length : 0;
    out = out.slice(0, idx) + '\n' + imp + out.slice(idx);
  }
  total += edits.length;
  console.log(`${file}: ${edits.length}`);
  fs.writeFileSync(file, out);
}
console.log('Total:', total);
