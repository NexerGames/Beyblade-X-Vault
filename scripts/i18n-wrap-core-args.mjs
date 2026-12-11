// Segunda pasada: traduce también los fragmentos de texto pasados como parámetros a tc().
import ts from 'ts5';
import fs from 'node:fs';
import path from 'node:path';
const files = [];
const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (p.endsWith('.ts')) files.push(p); } };
walk('src/core');
const human = (s) => /\p{L}{3,}/u.test(s);
let total = 0;
for (const file of files) {
  const src = fs.readFileSync(file, 'utf8');
  if (!src.includes('tc(')) continue;
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const edits = [];
  const wrap = (node) => {
    if (ts.isParenthesizedExpression(node)) return wrap(node.expression);
    if (ts.isConditionalExpression(node)) return wrap(node.whenTrue), wrap(node.whenFalse);
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) return wrap(node.left), wrap(node.right);
    if ((ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) && human(node.text)) edits.push({ s: node.getStart(sf), e: node.getEnd(), t: `tc(${JSON.stringify(node.text)})` });
    else if (ts.isTemplateExpression(node)) {
      let key = node.head.text; const args = [];
      node.templateSpans.forEach((sp, i) => { key += `{${i}}` + sp.literal.text; args.push(sp.expression); });
      if (human(key.replace(/\{\d+\}/g, ''))) {
        // los huecos pueden contener a su vez textos: se transforman en el propio texto del argumento
        const argTexts = args.map((a) => { const inner = []; const sub = (n) => { if (ts.isConditionalExpression(n)) return sub(n.whenTrue), sub(n.whenFalse); if ((ts.isStringLiteral(n)) && human(n.text)) inner.push(n); }; sub(a); let txt = a.getText(sf); for (const n of inner.sort((x, y) => y.getStart(sf) - x.getStart(sf))) { const off = n.getStart(sf) - a.getStart(sf); txt = txt.slice(0, off) + `tc(${JSON.stringify(n.text)})` + txt.slice(off + n.getWidth(sf)); } return txt; });
        edits.push({ s: node.getStart(sf), e: node.getEnd(), t: `tc(${JSON.stringify(key)}, ${argTexts.join(', ')})` });
      }
    }
  };
  const visit = (node) => {
    if (ts.isCallExpression(node) && node.expression.getText(sf) === 'tc') { node.arguments.slice(1).forEach(wrap); return; }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  if (!edits.length) continue;
  edits.sort((a, b) => b.s - a.s);
  let out = src;
  for (const x of edits) out = out.slice(0, x.s) + x.t + out.slice(x.e);
  fs.writeFileSync(file, out);
  total += edits.length;
  console.log(file, edits.length);
}
console.log('Total:', total);
