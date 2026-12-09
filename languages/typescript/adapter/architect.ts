import ts from "@typescript/typescript6";
import { isBuiltin } from "node:module";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { observeTypeScriptCore } from "./typescript-observer.ts";
import type { SyntaxEvent, ObserverIO } from "./typescript-observer.ts";
import type { ArchitectureNode, DiagnosticCode, SourceLocation, finding as makeFinding } from "../../../packages/mach-architect/src/architecture-types.ts";

function compilerResolver(config: string | undefined) {
  if (!config) return null;
  const configPath = path.resolve(config);
  const loaded = ts.readConfigFile(configPath, ts.sys.readFile);
  if (loaded.error) throw new Error(ts.flattenDiagnosticMessageText(loaded.error.messageText, "\n"));
  const parsed = ts.parseJsonConfigFileContent(loaded.config, ts.sys, path.dirname(configPath), {}, configPath);
  if (parsed.errors.length) throw new Error(parsed.errors.map((e) => ts.flattenDiagnosticMessageText(e.messageText, "\n")).join("\n"));
  const cache = ts.createModuleResolutionCache(path.dirname(configPath), ts.sys.useCaseSensitiveFileNames
    ? (file) => file : (file) => file.toLowerCase(), parsed.options);
  return (specifier: string, from: string) => ts.resolveModuleName(specifier, from, parsed.options, ts.sys, cache);
}


function scan(abs: string, from: string, pure: boolean): SyntaxEvent[] {
  const source = ts.createSourceFile(abs, readFileSync(abs, "utf8"), ts.ScriptTarget.Latest, true);
  const events: SyntaxEvent[] = [];
  function location(node: ts.Node): SourceLocation {
    const pos = source.getLineAndCharacterOfPosition(node.getStart(source));
    return { file: from, line: pos.line + 1, column: pos.character + 1 };
  }
  function check(specifier: string, node: ts.Node) {
    events.push({ kind: "import", specifier, location: location(node) });
  }
  function emit(code: DiagnosticCode, message: string, _file: string, _source: ts.SourceFile, node: ts.Node) {
    events.push({ kind: "diagnostic", code, message, location: location(node) });
  }
  function visit(n: ts.Node){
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
  return events;
}

export function observeTypeScript(sourceRoot: string, tsconfig: string | undefined, additionallyPure: (node: ArchitectureNode) => boolean | undefined, finding: typeof makeFinding, options: Pick<ObserverIO, "allowUnobserved"> & { sourceFiles?: readonly string[] } = {}) {
  const root = path.resolve(sourceRoot);
  const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? files(path.join(dir, entry.name)) : entry.isFile() ? [path.join(dir, entry.name)] : []
  ).filter((file) => file.endsWith(".ts"));
  const resolve = compilerResolver(tsconfig);
  return observeTypeScriptCore({
    sourceFiles: () => options.sourceFiles ? [...options.sourceFiles] : files(root),
    ...(options.allowUnobserved ? { allowUnobserved: options.allowUnobserved } : {}),
    relative: (file) => path.relative(root, file).split(path.sep).join("/"),
    resolveImport(specifier, from) {
      if (isBuiltin(specifier)) return { kind: "external" };
      if (!resolve && !specifier.startsWith(".")) return { kind: "external" };
      if (!resolve) return { kind: "candidate", file: path.resolve(path.dirname(from), specifier.replace(/\.js$/, ".ts")), external: false };
      const result = resolve(specifier, from).resolvedModule;
      return { kind: "candidate", file: result ? path.resolve(result.resolvedFileName) : null, external: result?.isExternalLibraryImport === true };
    },
    scan,
  }, additionallyPure, finding);
}
