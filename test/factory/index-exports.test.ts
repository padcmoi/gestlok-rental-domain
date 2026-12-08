import { readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

// src/index.ts lists the types by name, because the d.ts bundler turns `export type * from` into value exports.
// This keeps the list honest: every type of every module is exported, under its name, and no value but the factory.

const SRC = fileURLToPath(new URL("../../src", import.meta.url));
const INDEX = join(SRC, "index.ts");

const modules = readdirSync(SRC, { recursive: true, encoding: "utf8" })
  .filter((file) => file.endsWith(".ts") && !file.endsWith(".d.ts") && file.includes("/"))
  .sort()
  .map((file) => join(SRC, file));

const program = ts.createProgram([INDEX, ...modules], {
  target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  resolveJsonModule: true,
  strict: true,
  skipLibCheck: true,
  noEmit: true,
  types: [],
});
const checker = program.getTypeChecker();

function exportsOf(file: string) {
  const source = program.getSourceFile(file);
  const moduleSymbol = source ? checker.getSymbolAtLocation(source) : undefined;
  return moduleSymbol ? checker.getExportsOfModule(moduleSymbol) : [];
}

function targetOf(symbol: ts.Symbol) {
  return symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
}

function isTypeOnlyExport(symbol: ts.Symbol) {
  return (symbol.declarations ?? []).some(
    (declaration) => ts.isExportSpecifier(declaration) && (declaration.isTypeOnly || declaration.parent.parent.isTypeOnly)
  );
}

describe("src/index.ts", () => {
  const indexExports = new Map(exportsOf(INDEX).map((symbol) => [symbol.name, symbol]));

  it("exports every type of every module, under its name", () => {
    const missing: string[] = [];
    for (const file of modules) {
      for (const exported of exportsOf(file)) {
        const target = targetOf(exported);
        if (!(target.flags & ts.SymbolFlags.Type)) {
          continue;
        }
        const fromIndex = indexExports.get(exported.name);
        if (!fromIndex || targetOf(fromIndex) !== target) {
          missing.push(`${file.slice(SRC.length + 1)}: ${exported.name}`);
        }
      }
    }
    expect(missing).toEqual([]);
  });

  it("exports the factory as its only value, and its config types", () => {
    const values = [...indexExports.values()]
      .filter((symbol) => !isTypeOnlyExport(symbol) && targetOf(symbol).flags & ts.SymbolFlags.Value)
      .map((symbol) => symbol.name);
    expect(values).toEqual(["createRentalDomain"]);
    for (const name of ["RentalDomain", "RentalDomainConfig", "AgencyKey", "AgencyInfo"]) {
      expect(indexExports.has(name), name).toBe(true);
    }
  });
});
