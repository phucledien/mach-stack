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

  return createDeclarativeLayerEvaluator(config);
}

function finding(code, message, file, location) {
  return { code, message, file, line: location?.line ?? null, column: location?.column ?? null };
}

// Candidate adapter seam, intentionally carried in the single-file checker
// until a second language validates the boundary.
export function createDeclarativeLayerEvaluator(config) {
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
  function classify({ kind, path: relative }) {
    if (kind !== "file" && kind !== "package") throw new Error(`Unsupported architecture node kind: ${kind}`);
    const parts = relative.split("/");
    const depth = kind === "file" ? parts.length - 1 : parts.length;
    for (let i = depth; i > 0; i--) {
      const layer = directoryLayers.get(parts.slice(0, i).join("/"));
      if (layer) return layer;
    }
    return undefined;
  }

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
    isPure(node) {
      return layers.get(classify(node)) === true;
    },
    inspectNode(node) {
      if (!classify(node)) return finding("ARCH-007", `${node.path}: no configured layer`, node.path);
    },
    inspectEdge({ from, to, location }) {
      const a = classify(from);
      const b = classify(to);
      if (a && b && !allowed.get(a).has(b)) {
        return finding("ARCH-001", `${from.path} -> ${to.path}: forbidden dependency (${a} -> ${b})`,
          location?.file ?? from.path, location);
      }
    },
  };
}

function allowedByStarter(from,to) {
  const [a,m,area]=from.split('/'), [b,n,target]=to.split('/');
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
function observeTypeScript(sourceRoot, tsconfig, additionallyPure) {
const root = path.resolve(sourceRoot);
const files = (dir) => readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(path.join(dir,e.name)):e.isFile()?[path.join(dir,e.name)]:[]).filter(f=>f.endsWith('.ts'));
const rel = f => path.relative(root,f).split(path.sep).join('/');
const resolve = compilerResolver(tsconfig);
const sourceFiles = files(root).sort();
const inventory = new Map(sourceFiles.map((file) => [file, { kind: "file", path: rel(file) }]));
const records = []; const graph = new Map();
function sourceLocation(file, source, node) {
  if (!source || !node) return undefined;
  const pos = source.getLineAndCharacterOfPosition(node.getStart(source));
  return {file, line: pos.line + 1, column: pos.character + 1};
}
function emit(code, message, file = null, source = null, node = null) {
  records.push({ kind: "diagnostic", diagnostic: finding(code, message, file, sourceLocation(file, source, node)) });
}
if (sourceFiles.length === 0) {
  emit('ARCH-000', 'Architecture: no TypeScript sources found');
}
for(const abs of sourceFiles){
  const owner = inventory.get(abs);
  const from = owner.path; graph.set(from,[]);
  records.push({ kind: "unit", unit: owner });
  const pure = from.includes('/domain/') || from.startsWith('kernel/') || additionallyPure(owner);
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
    const target = inventory.get(resolved);
    graph.get(from).push(target.path);
    records.push({ kind: "dependency", edge: {
      from: owner, to: target, specifier: spec, location: sourceLocation(from, source, node),
    } });
  }
  function visit(n){
    if((ts.isImportDeclaration(n)||ts.isExportDeclaration(n))&&n.moduleSpecifier&&ts.isStringLiteralLike(n.moduleSpecifier)) check(n.moduleSpecifier.text,n);
    if(ts.isImportTypeNode(n)&&ts.isLiteralTypeNode(n.argument)&&ts.isStringLiteralLike(n.argument.literal)) check(n.argument.literal.text,n);
    if(ts.isImportEqualsDeclaration(n)) emit("ARCH-004", `${from}: import equals is not supported`, from, source, n);
    if(ts.isCallExpression(n)&&(n.expression.kind===ts.SyntaxKind.ImportKeyword||(ts.isIdentifier(n.expression)&&n.expression.text==='require'))){
      const arg=n.arguments[0]; if(arg&&ts.isStringLiteralLike(arg)) check(arg.text,n); else emit("ARCH-004", `${from}: computed import is forbidden`, from, source, n);
    }
    if(pure){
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
return { records, graph };
}

export function checkArchitecture(sourceRoot, {tsconfig, policy, collectDebt = false} = {}) {
const layerPolicy = policy === undefined ? null : loadLayerPolicy(policy);
if (collectDebt && !layerPolicy) throw new Error("Baseline requires an explicit --policy");
const {records, graph} = observeTypeScript(sourceRoot, tsconfig, (unit) => layerPolicy?.isPure(unit));
const diagnostics = [];
const debt = [];
for (const record of records) {
  let diagnostic;
  if (record.kind === "diagnostic") diagnostic = record.diagnostic;
  else if (record.kind === "unit") diagnostic = layerPolicy?.inspectNode(record.unit);
  else {
    const { from, to, specifier, location } = record.edge;
    if (layerPolicy) diagnostic = layerPolicy.inspectEdge(record.edge);
    else if (!allowedByStarter(from.path, to.path)) {
      diagnostic = finding("ARCH-001", `${from.path} -> ${to.path}: forbidden dependency`, from.path, location);
    }
    if (diagnostic && collectDebt) debt.push({ from: from.path, to: to.path, specifier, index: diagnostics.length });
  }
  if (diagnostic) diagnostics.push(diagnostic);
}
return {
  files: [...graph.keys()],
  edges: [...graph].flatMap(([from, to]) => [...new Set(to)].sort().map((target) => ({from, to: target}))),
  errors: [...new Set(diagnostics.map(({message}) => message))],
  diagnostics,
  ...(collectDebt ? { debt, policyFingerprint: layerPolicy.fingerprint() } : {}),
};
}
