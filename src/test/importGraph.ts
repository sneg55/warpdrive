import path from "node:path";
import ts from "typescript";

interface ImportGraph {
  roots: readonly string[];
  read: (rel: string) => string | undefined;
  isTarget: (rel: string) => boolean;
}

const SERVER_DIRECTIVE = /^\s*["']use server["']/;
const RESOLUTION_SUFFIXES = ["", ".ts", ".tsx", "/index.ts", "/index.tsx"];

function runtimeSpecifier(node: ts.Node): ts.Node | undefined {
  if (ts.isImportDeclaration(node)) {
    return node.importClause?.phaseModifier === ts.SyntaxKind.TypeKeyword
      ? undefined
      : node.moduleSpecifier;
  }
  if (ts.isExportDeclaration(node)) return node.isTypeOnly ? undefined : node.moduleSpecifier;
  if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
    return node.arguments[0];
  }
  return undefined;
}

function runtimeSpecifiers(rel: string, source: string): string[] {
  const found: string[] = [];
  const visit = (node: ts.Node): void => {
    const specifier = runtimeSpecifier(node);
    if (specifier !== undefined && ts.isStringLiteralLike(specifier)) found.push(specifier.text);
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile(rel, source, ts.ScriptTarget.Latest));
  return found;
}

function resolve(from: string, specifier: string, read: ImportGraph["read"]): string | undefined {
  const base = specifier.startsWith("@/")
    ? specifier.slice(2)
    : specifier.startsWith(".")
      ? path.posix.join(path.posix.dirname(from), specifier)
      : undefined;
  if (base === undefined) return undefined;
  return RESOLUTION_SUFFIXES.map((suffix) => base + suffix).find((rel) => read(rel) !== undefined);
}

export function importChains({ roots, read, isTarget }: ImportGraph): string[][] {
  const chains: string[][] = [];
  const seen = new Set(roots);
  const queue = roots.map((root) => [root]);
  for (const chain of queue) {
    const rel = chain.at(-1) ?? "";
    if (isTarget(rel)) {
      chains.push(chain);
      continue;
    }
    const source = read(rel) ?? "";
    if (SERVER_DIRECTIVE.test(source)) continue;
    for (const specifier of runtimeSpecifiers(rel, source)) {
      const next = resolve(rel, specifier, read);
      if (next === undefined || seen.has(next)) continue;
      seen.add(next);
      queue.push([...chain, next]);
    }
  }
  return chains;
}
