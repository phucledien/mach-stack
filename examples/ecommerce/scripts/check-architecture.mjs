import ts from '@typescript/typescript6';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// The default always checks the application; explicit roots support isolated fixtures.
const args = process.argv.slice(2);
if (args.length !== 0 && (args.length !== 2 || args[0] !== '--root' || !args[1])) {
  console.error('Usage: check-architecture.mjs [--root <source-directory>]');
  process.exit(2);
}
const root = args.length === 2 ? path.resolve(args[1]) : fileURLToPath(new URL('../src/', import.meta.url));
const files = (dir) => readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(path.join(dir,e.name)):[path.join(dir,e.name)]).filter(f=>f.endsWith('.ts'));
const rel = f => path.relative(root,f).split(path.sep).join('/');
const parts = f => f.split('/');
const errors=[]; const graph=new Map();
function allowed(from,to) {
  const [a,m,area]=parts(from), [b,n,target]=parts(to);
  if(a==='kernel') return b==='kernel';
  if(a==='platform') return b==='platform'||b==='kernel';
  if(a==='app') return b!=='modules'||['index.ts','wiring.ts'].includes(target);
  if(a==='workflows') return b==='kernel'||b==='workflows'||(b==='modules'&&target==='index.ts');
  if(a!=='modules') return false;
  if(b==='kernel') return true;
  if(b==='platform') return area==='adapters';
  if(b!=='modules'||m!==n) return false;
  if(area==='domain') return target==='domain';
  if(area==='ports') return target==='domain'||target==='ports';
  if(area==='operations') return ['domain','ports','operations','contract.ts'].includes(target);
  if(area==='adapters') return ['domain','ports','adapters'].includes(target);
  if(area==='contract.ts') return target==='domain';
  if(area==='index.ts') return ['contract.ts','domain'].includes(target);
  if(area==='orders.ts') return ['contract.ts','ports','operations'].includes(target);
  return true; // wiring and other module-local files; explicit rules for sensitive zones above
}
const sourceFiles = files(root).sort();
if (sourceFiles.length === 0) {
  console.error('Architecture: no TypeScript sources found');
  process.exit(1);
}
for(const abs of sourceFiles){
  const from=rel(abs); graph.set(from,[]);
  const source=ts.createSourceFile(abs,readFileSync(abs,'utf8'),ts.ScriptTarget.Latest,true);
  function check(spec,node){
    if(!spec.startsWith('.')) { errors.push(`${from}: external/alias import ${spec} is not in starter allowlist`); return; }
    const resolved=path.resolve(path.dirname(abs),spec.replace(/\.js$/,'.ts'));
    const to=rel(resolved);
    if(to.startsWith('../')||!existsSync(resolved)){errors.push(`${from}: unresolved/outside source ${spec}`);return;}
    graph.get(from).push(to);
    if(!allowed(from,to)) errors.push(`${from} -> ${to}: forbidden dependency`);
  }
  function visit(n){
    if((ts.isImportDeclaration(n)||ts.isExportDeclaration(n))&&n.moduleSpecifier&&ts.isStringLiteralLike(n.moduleSpecifier)) check(n.moduleSpecifier.text,n);
    if(ts.isImportTypeNode(n)&&ts.isLiteralTypeNode(n.argument)&&ts.isStringLiteralLike(n.argument.literal)) check(n.argument.literal.text,n);
    if(ts.isImportEqualsDeclaration(n)) errors.push(`${from}: import equals is not supported`);
    if(ts.isCallExpression(n)&&(n.expression.kind===ts.SyntaxKind.ImportKeyword||(ts.isIdentifier(n.expression)&&n.expression.text==='require'))){
      const arg=n.arguments[0]; if(arg&&ts.isStringLiteralLike(arg)) check(arg.text,n); else errors.push(`${from}: computed import is forbidden`);
    }
    if(from.includes('/domain/')||from.startsWith('kernel/')){
      if(ts.isIdentifier(n)&&['fetch','setTimeout','setInterval','process','XMLHttpRequest','WebSocket','crypto','performance'].includes(n.text)) errors.push(`${from}: possible side effect (${n.text})`);
      if(ts.isPropertyAccessExpression(n)&&((n.expression.getText(source)==='Date'&&n.name.text==='now')||(n.expression.getText(source)==='Math'&&n.name.text==='random'))) errors.push(`${from}: uncontrolled time/randomness`);
      if(ts.isNewExpression(n)&&n.expression.getText(source)==='Date'&&(!n.arguments||n.arguments.length===0)) errors.push(`${from}: uncontrolled clock`);
    }
    ts.forEachChild(n,visit);
  }
  visit(source);
}
const visited=new Set(),active=new Set();
function dfs(n,trail=[]){if(active.has(n)){errors.push(`cycle: ${[...trail,n].join(' -> ')}`);return;}if(visited.has(n))return;active.add(n);for(const next of graph.get(n)||[])dfs(next,[...trail,n]);active.delete(n);visited.add(n);}
for(const n of graph.keys())dfs(n);
if(errors.length){console.error([...new Set(errors)].join('\n'));process.exitCode=1;}else console.log(`Architecture: ${graph.size} TypeScript files checked; no forbidden edges or cycles.`);
