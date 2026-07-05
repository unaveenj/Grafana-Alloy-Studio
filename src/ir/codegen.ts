/**
 * Codegen: IR -> Alloy configuration text.
 *
 * Emits formatting that matches `alloy fmt` conventions closely: tab
 * indentation, attribute `=` alignment within a block scope, blank line
 * between top-level blocks. The WASM printer (official) is layered on top in
 * the export path when loaded, guaranteeing canonical output; this TS printer
 * keeps the live preview instant and dependency-free.
 */

import type { Attribute, Block, ComponentNode, Pipeline, Value } from "./types";

const IDENT_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;

export function emitValue(v: Value, indent: string): string {
  if (v.kind === "expression") return v.source;
  const val = v.value;
  if (val === null) return "null";
  switch (typeof val) {
    case "string":
      return JSON.stringify(val);
    case "number":
    case "boolean":
      return String(val);
  }
  if (Array.isArray(val)) {
    if (val.length === 0) return "[]";
    const inner = indent + "\t";
    const items = val.map((e) => inner + emitValue(e, inner));
    return "[\n" + items.join(",\n") + ",\n" + indent + "]";
  }
  // object literal
  const entries = Object.entries(val);
  if (entries.length === 0) return "{}";
  const inner = indent + "\t";
  const body = entries
    .map(([k, sub]) => {
      const key = IDENT_RE.test(k) ? JSON.stringify(k) : JSON.stringify(k);
      return `${inner}${key} = ${emitValue(sub, inner)}`;
    })
    .join(",\n");
  return "{\n" + body + ",\n" + indent + "}";
}

function emitAttributes(attrs: Attribute[], indent: string): string[] {
  if (attrs.length === 0) return [];
  const width = Math.max(...attrs.map((a) => a.name.length));
  return attrs.map(
    (a) => `${indent}${a.name.padEnd(width)} = ${emitValue(a.value, indent)}`,
  );
}

function emitBlock(b: Block, indent: string): string {
  const header = b.label ? `${b.name} ${JSON.stringify(b.label)}` : b.name;
  const inner = indent + "\t";
  const lines: string[] = [];
  lines.push(...emitAttributes(b.attributes, inner));
  for (const sub of b.blocks) {
    if (lines.length > 0) lines.push("");
    lines.push(emitBlock(sub, inner));
  }
  if (lines.length === 0) return `${indent}${header} { }`;
  return `${indent}${header} {\n${lines.join("\n")}\n${indent}}`;
}

export function emitComponent(node: ComponentNode): string {
  const block: Block = {
    name: node.name,
    label: node.label,
    attributes: node.attributes,
    blocks: node.blocks,
  };
  return emitBlock(block, "");
}

export function emitPipeline(p: Pipeline): string {
  return p.nodes.map(emitComponent).join("\n\n") + (p.nodes.length ? "\n" : "");
}
