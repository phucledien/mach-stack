import { createHash } from "node:crypto";
import ts from '@typescript/typescript6';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
function compilerResolver(config) {
  if (!config) return null;
  const configPath = path.resolve(config);
  const loaded = ts.readConfigFile(configPath, ts.sys.readFile);
  if (loaded.error) throw new Error(ts.flattenDiagnosticMessageText(loaded.error.messageText, "\n"));
  const parsed = ts.parseJsonConfigFileContent(loaded.config, ts.sys, path.dirname(configPath), {}, configPath);
  if (parsed.errors.length) throw new Error(parsed.errors.map((e) => ts.flattenDiagnosticMessageText(e.messageText, "\n")).join("\n"));
  const cache = ts.createModuleResolutionCache(path.dirname(configPath), ts.sys.useCaseSensitiveFileNames
    ? (file) => file : (file) => file.toLowerCase(), parsed.options);
  return (specifier, from) => ts.resolveModuleName(specifier, from, parsed.options, ts.sys, cache);
}

function loadLayerPolicy(file) {
  let config;
  try {
    config = JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    throw new Error(`Invalid architecture policy: ${error.message}`, { cause: error });
  }

  const reject = (message) => {
    throw new Error(`Invalid architecture policy: ${message}`);
  };
  const object = (value, fields, label) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) reject(`${label} must be an object`);
    for (const key of Object.keys(value).sort()) {
      if (!fields.includes(key)) reject(`${label} has unknown field ${JSON.stringify(key)}`);
    }
  };
  object(config, ["version", "layers", "allow"], "policy");
  if (config.version !== 1) reject("expected version 1");
  if (!Array.isArray(config.layers) || config.layers.length === 0) reject("layers must be a non-empty array");
  if (!Array.isArray(config.allow)) reject("allow must be an array");

  const layers = new Map();
  const roots = new Map();
  for (const [index, layer] of config.layers.entries()) {
    const label = `layers[${index}]`;
    object(layer, ["name", "roots", "pure"], label);
    if (typeof layer.name !== "string" || !/^[a-z][a-z0-9-]*$/.test(layer.name)) {
      reject(`${label}.name must be a lowercase layer ID`);
    }
    if (layers.has(layer.name)) reject(`duplicate layer ${layer.name}`);
    if (Object.hasOwn(layer, "pure") && typeof layer.pure !== "boolean") reject(`${label}.pure must be boolean`);
    if (!Array.isArray(layer.roots) || layer.roots.length === 0) reject(`${label}.roots must be a non-empty array`);

    layers.set(layer.name, layer.pure === true);
    for (const root of layer.roots) {
      if (typeof root !== "string" || !root.split("/").every((part) => /^[A-Za-z0-9_-][A-Za-z0-9_.-]*$/.test(part))) {
        reject(`${label}.roots must contain relative directory paths without dot segments or globs`);
      }
      const folded = root.toLowerCase();
      if (roots.has(folded)) reject(`duplicate or case-colliding directory ${root}`);
      roots.set(folded, { root, layer: layer.name });
    }
  }
  for (const root of [...roots.keys()].sort()) {
    const parts = root.split("/");
    for (let i = 1; i < parts.length; i++) {
      const ancestor = parts.slice(0, i).join("/");
      if (roots.has(ancestor)) reject(`overlapping directories ${roots.get(ancestor).root} and ${roots.get(root).root}`);
    }
  }

  const allowed = new Map([...layers.keys()].map((layer) => [layer, new Set()]));
  for (const [index, edge] of config.allow.entries()) {
    const label = `allow[${index}]`;
    object(edge, ["from", "to"], label);
    if (!layers.has(edge.from) || !layers.has(edge.to)) reject(`${label} must name declared layers`);
    if (allowed.get(edge.from).has(edge.to)) reject(`duplicate allowed edge ${edge.from} -> ${edge.to}`);
    allowed.get(edge.from).add(edge.to);
  }

  const directoryLayers = new Map([...roots.values()].map(({ root, layer }) => [root, layer]));
  return {
    fingerprint() {
      // Ignore JSON object/key and set order, not the effective layer policy.
      const effective = {
        revision: "mach-declarative-layers-v1",
        roots: [...directoryLayers].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0),
        layers: [...layers.keys()].sort().map((layer) => [layer, layers.get(layer), [...allowed.get(layer)].sort()]),
      };
      return createHash("sha256").update(JSON.stringify(effective)).digest("hex");
    },
    classify(file) {
      const parts = file.split("/");
      for (let i = parts.length - 1; i > 0; i--) {
        const layer = directoryLayers.get(parts.slice(0, i).join("/"));
        if (layer) return layer;
      }
      return undefined;
    },
    allowed: (from, to) => allowed.get(from)?.has(to) ?? false,
    pure: (layer) => layers.get(layer) === true,
  };
}

export function checkArchitecture(sourceRoot, {tsconfig, policy, collectDebt = false} = {}) {
const root = path.resolve(sourceRoot);
const files = (dir) => readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(path.join(dir,e.name)):e.isFile()?[path.join(dir,e.name)]:[]).filter(f=>f.endsWith('.ts'));
const rel = f => path.relative(root,f).split(path.sep).join('/');
const parts = f => f.split('/');
const resolve = compilerResolver(tsconfig);
const layerPolicy = policy === undefined ? null : loadLayerPolicy(policy);
if (collectDebt && !layerPolicy) throw new Error("Baseline requires an explicit --policy");
const debt = [];
const diagnostics = []; const graph = new Map();
function emit(code, message, file = null, source = null, node = null) {
  const pos = source && node ? source.getLineAndCharacterOfPosition(node.getStart(source)) : null;
  diagnostics.push({code, message, file, line: pos ? pos.line + 1 : null, column: pos ? pos.character + 1 : null});
}
function allowedByStarter(from,to) {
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
const inventory = new Set(sourceFiles);
const classifications = layerPolicy ? new Map(sourceFiles.map((file) => {
  const relative = rel(file);
  return [relative, layerPolicy.classify(relative)];
})) : null;
if (sourceFiles.length === 0) {
  emit('ARCH-000', 'Architecture: no TypeScript sources found');
}
for(const abs of sourceFiles){
  const from=rel(abs); graph.set(from,[]);
  const sourceLayer = classifications?.get(from);
  if (classifications && !sourceLayer) emit("ARCH-007", `${from}: no configured layer`, from);
  const source=ts.createSourceFile(abs,readFileSync(abs,'utf8'),ts.ScriptTarget.Latest,true);
  function check(spec,node){
    if (!resolve && !spec.startsWith(".")) {
      emit("ARCH-002", `${from}: external/alias import ${spec} is not in starter allowlist`, from, source, node);
      return;
    }
    const resolution = resolve?.(spec, abs).resolvedModule;
    if (resolution?.isExternalLibraryImport && !inventory.has(path.resolve(resolution.resolvedFileName))) {
      emit("ARCH-002", `${from}: external/alias import ${spec} is not in starter allowlist`, from, source, node);
      return;
    }
    const resolved = resolve
      ? (resolution ? path.resolve(resolution.resolvedFileName) : null)
      : path.resolve(path.dirname(abs), spec.replace(/\.js$/, ".ts"));
    if (!resolved || !inventory.has(resolved)) {
      emit("ARCH-003", `${from}: unresolved/outside source ${spec}`, from, source, node);
      return;
    }
    const to = rel(resolved);
    graph.get(from).push(to);
    if (layerPolicy) {
      const targetLayer = classifications.get(to);
      if (sourceLayer && targetLayer && !layerPolicy.allowed(sourceLayer, targetLayer)) {
        if (collectDebt) debt.push({ from, to, specifier: spec, index: diagnostics.length });
        emit("ARCH-001", `${from} -> ${to}: forbidden dependency (${sourceLayer} -> ${targetLayer})`, from, source, node);
      }
    } else if (!allowedByStarter(from, to)) emit("ARCH-001", `${from} -> ${to}: forbidden dependency`, from, source, node);
  }
  function visit(n){
    if((ts.isImportDeclaration(n)||ts.isExportDeclaration(n))&&n.moduleSpecifier&&ts.isStringLiteralLike(n.moduleSpecifier)) check(n.moduleSpecifier.text,n);
    if(ts.isImportTypeNode(n)&&ts.isLiteralTypeNode(n.argument)&&ts.isStringLiteralLike(n.argument.literal)) check(n.argument.literal.text,n);
    if(ts.isImportEqualsDeclaration(n)) emit("ARCH-004", `${from}: import equals is not supported`, from, source, n);
    if(ts.isCallExpression(n)&&(n.expression.kind===ts.SyntaxKind.ImportKeyword||(ts.isIdentifier(n.expression)&&n.expression.text==='require'))){
      const arg=n.arguments[0]; if(arg&&ts.isStringLiteralLike(arg)) check(arg.text,n); else emit("ARCH-004", `${from}: computed import is forbidden`, from, source, n);
    }
    if(from.includes('/domain/')||from.startsWith('kernel/')||layerPolicy?.pure(sourceLayer)){
      if(ts.isIdentifier(n)&&['fetch','setTimeout','setInterval','process','XMLHttpRequest','WebSocket','crypto','performance'].includes(n.text)) emit("ARCH-005", `${from}: possible side effect (${n.text})`, from, source, n);
      if(ts.isPropertyAccessExpression(n)&&((n.expression.getText(source)==='Date'&&n.name.text==='now')||(n.expression.getText(source)==='Math'&&n.name.text==='random'))) emit("ARCH-005", `${from}: uncontrolled time/randomness`, from, source, n);
      if(ts.isNewExpression(n)&&n.expression.getText(source)==='Date'&&(!n.arguments||n.arguments.length===0)) emit("ARCH-005", `${from}: uncontrolled clock`, from, source, n);
    }
    ts.forEachChild(n,visit);
  }
  visit(source);
}
const visited=new Set(),active=new Set();
function dfs(n,trail=[]){if(active.has(n)){emit("ARCH-006", `cycle: ${[...trail,n].join(" -> ")}`, n);return;}if(visited.has(n))return;active.add(n);for(const next of graph.get(n)||[])dfs(next,[...trail,n]);active.delete(n);visited.add(n);}
for(const n of graph.keys())dfs(n);
return {
  files: [...graph.keys()],
  edges: [...graph].flatMap(([from, to]) => [...new Set(to)].sort().map((target) => ({from, to: target}))),
  errors: [...new Set(diagnostics.map(({message}) => message))],
  diagnostics,
  ...(collectDebt ? { debt, policyFingerprint: layerPolicy.fingerprint() } : {}),
};
}
