#!/usr/bin/env node
/**
 * schema-gen: Generate component JSON schemas from Grafana Alloy reference docs.
 *
 * Usage:
 *   node scripts/schema-gen.mjs --docs <path-to-alloy-repo>/docs/sources/reference/components --out schemas/<version>
 *
 * Parses the structured markdown tables in each component reference page:
 *   - front matter (title, stability stage)
 *   - `## Arguments` table            -> top-level attributes
 *   - `## Blocks` table + `### x` sections -> nested block schemas (with hierarchy)
 *   - `## Exported fields` table      -> exports (used for wiring/capsule types)
 *
 * Output: one JSON file per component + an index.json + capsule type registry.
 */

import { readFileSync, writeFileSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { join, basename } from "node:path";

// ---------- CLI ----------
const args = process.argv.slice(2);
function argOf(flag, fallback) {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : fallback;
}
const DOCS_DIR = argOf("--docs", null);
const OUT_DIR = argOf("--out", "schemas/dev");
const SHARED_DIR = argOf("--shared", null);
const QUIET = args.includes("--quiet");
if (!DOCS_DIR) {
  console.error("Usage: schema-gen.mjs --docs <components-docs-dir> --out <out-dir>");
  process.exit(1);
}

// ---------- Helpers ----------
const log = (...a) => !QUIET && console.log(...a);
const warn = (...a) => console.warn("  [warn]", ...a);

/**
 * Resolve Hugo {{< docs/shared lookup="..." >}} includes by inlining the shared
 * snippet file (relative to <docs root>/sources/shared/). Shared snippets carry
 * the argument tables for common blocks like `output`, `tls`, `debug_metrics`.
 */
function resolveSharedIncludes(text, sharedRoot) {
  if (!sharedRoot) return text;
  return text.replace(
    /\{\{<\s*docs\/shared\s+lookup="([^"]+)"[\s\S]*?>\}\}/g,
    (whole, lookup) => {
      try {
        const inc = readFileSync(join(sharedRoot, lookup), "utf8");
        // Strip the snippet's own front matter and demote nothing (tables parse as-is).
        return inc.replace(/^---\n[\s\S]*?\n---\n/, "");
      } catch {
        warn(`unresolved shared include: ${lookup}`);
        return "";
      }
    },
  );
}

/** Strip Hugo shortcodes like {{< param "PRODUCT_NAME" >}} and {{< docs/... >}} lines. */
function stripShortcodes(text) {
  return text
    .replace(/\{\{<\s*param\s+"PRODUCT_NAME"\s*>\}\}/g, "Alloy")
    .replace(/\{\{<\s*param\s+[^>]*>\}\}/g, "")
    .replace(/^\s*\{\{<[\s\S]*?>\}\}\s*$/gm, "")
    .replace(/\{\{<[\s\S]*?>\}\}/g, "");
}

/** Strip inline markdown: `code`, [link](url), [ref][id], **bold**. */
function stripInlineMd(s) {
  return s
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\[[^\]]*\]/g, "$1")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .trim();
}

/** Parse front matter title + stage. */
function parseFrontMatter(text) {
  const m = text.match(/^---\n([\s\S]*?)\n---/);
  const out = { title: null, stage: "general-availability" };
  if (!m) return out;
  const t = m[1].match(/^title:\s*(.+)$/m);
  if (t) out.title = t[1].trim().replace(/^["']|["']$/g, "");
  const s = m[1].match(/stage:\s*([\w-]+)/);
  if (s) out.stage = s[1];
  return out;
}

/**
 * Parse a markdown table into an array of row objects keyed by lowercased header.
 * `lines` starts at the header row.
 */
function parseTable(lines, start) {
  const rows = [];
  let i = start;
  const splitRow = (line) =>
    line
      .replace(/^\s*\|/, "")
      .replace(/\|\s*$/, "")
      .split("|")
      .map((c) => c.trim());
  const header = splitRow(lines[i]).map((h) => stripInlineMd(h).toLowerCase());
  i += 1;
  if (!lines[i] || !/^\s*\|?[\s:|-]+\|?\s*$/.test(lines[i])) return { rows, end: start };
  i += 1;
  while (i < lines.length && /^\s*\|/.test(lines[i])) {
    const cells = splitRow(lines[i]);
    const row = {};
    header.forEach((h, idx) => (row[h] = cells[idx] ?? ""));
    rows.push(row);
    i += 1;
  }
  return { rows, end: i };
}

/** Find the first markdown table between line indexes [from, to). */
function findTable(lines, from, to) {
  for (let i = from; i < to - 1; i++) {
    if (/^\s*\|/.test(lines[i]) && /^\s*\|?[\s:|-]+\|?\s*$/.test(lines[i + 1] ?? "")) {
      return parseTable(lines, i);
    }
  }
  return null;
}

/** Normalize a doc "Type" cell into a structured type descriptor. */
function parseType(raw) {
  const cleaned = stripInlineMd(raw).trim();
  const capsules = [];
  // capsule(...) or bare capsule names like MetricsReceiver, LokiReceiver, otelcol.Consumer
  const capsuleRe = /\b(capsule\(([^)]+)\)|[A-Z][A-Za-z]*Receiver|otelcol\.Consumer|storage\.Appendable)\b/g;
  let m;
  while ((m = capsuleRe.exec(cleaned))) capsules.push(m[2] ?? m[1]);
  return { raw: cleaned, capsules };
}

function parseDefault(raw) {
  const v = raw.trim();
  if (v === "" || v === "-") return undefined;
  return stripInlineMd(v).replace(/^["']|["']$/g, "");
}

/** Parse argument-style table rows -> attribute list. */
function rowsToAttributes(rows) {
  return rows
    .filter((r) => (r.name ?? "").trim() !== "")
    .map((r) => {
      const name = stripInlineMd(r.name ?? "");
      const type = parseType(r.type ?? "");
      return {
        name,
        type: type.raw,
        capsules: type.capsules,
        description: stripInlineMd(r.description ?? ""),
        default: parseDefault(r.default ?? ""),
        required: /^yes/i.test((r.required ?? "").trim()),
      };
    });
}

/** First paragraph after the `# component` H1, clamped to two sentences. */
function parseSummary(lines) {
  const h1 = lines.findIndex((l) => /^#\s+/.test(l));
  if (h1 < 0) return "";
  let i = h1 + 1;
  while (i < lines.length && lines[i].trim() === "") i++;
  const para = [];
  while (i < lines.length && lines[i].trim() !== "" && !/^#/.test(lines[i])) {
    para.push(lines[i].trim());
    i++;
  }
  const text = stripInlineMd(para.join(" "));
  // Split only at sentence ends followed by a capital letter, so dots inside
  // component names (prometheus.scrape) don't terminate sentences.
  const sentences = text.split(/(?<=[.!?])\s+(?=[A-Z])/);
  return sentences.slice(0, 2).join(" ").trim();
}

/** Extract the Usage code fence. */
function parseUsage(lines) {
  const i = lines.findIndex((l) => /^##\s+Usage/.test(l));
  if (i < 0) return null;
  const open = lines.findIndex((l, idx) => idx > i && /^```/.test(l));
  if (open < 0) return null;
  const close = lines.findIndex((l, idx) => idx > open && /^```/.test(l));
  if (close < 0) return null;
  return lines.slice(open + 1, close).join("\n").trim();
}

/** Section boundaries: return [start, end) line range of a `## Heading`. */
function sectionRange(lines, headingRe) {
  const start = lines.findIndex((l) => headingRe.test(l));
  if (start < 0) return null;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    if (/^##\s+/.test(lines[i]) && !/^###/.test(lines[i])) {
      end = i;
      break;
    }
  }
  return [start, end];
}

/** Parse all `### blockname` subsections into block schemas keyed by heading name. */
function parseBlockSections(lines) {
  const blocks = {};
  for (let i = 0; i < lines.length; i++) {
    const h = lines[i].match(/^###\s+`?([\w.]+)`?(?:\s+block)?\s*$/);
    if (!h) continue;
    let end = lines.length;
    for (let j = i + 1; j < lines.length; j++) {
      if (/^##{1,2}\s+/.test(lines[j]) && !/^####/.test(lines[j])) {
        end = j;
        break;
      }
    }
    const table = findTable(lines, i + 1, end);
    blocks[h[1]] = {
      name: h[1],
      description: stripInlineMd(
        (lines.slice(i + 1, end).find((l) => l.trim() && !/^\s*\|/.test(l) && !/^#/.test(l)) ?? "").trim(),
      ),
      attributes: table ? rowsToAttributes(table.rows) : [],
    };
  }
  return blocks;
}

/** Parse the `## Blocks` summary table for hierarchy + required flags. */
function parseBlockHierarchy(lines) {
  const range = sectionRange(lines, /^##\s+Blocks?\b/);
  if (!range) return [];
  const table = findTable(lines, range[0], range[1]);
  if (!table) return [];
  return table.rows
    .filter((r) => (r.block ?? "").trim() !== "")
    .map((r) => {
      const path = stripInlineMd(r.block ?? "")
        .split(">")
        .map((p) => p.trim())
        .filter(Boolean);
      return {
        path,
        description: stripInlineMd(r.description ?? ""),
        required: /^yes/i.test((r.required ?? "").trim()),
      };
    });
}

/** Parse `## Exported fields` -> exports. */
function parseExports(lines) {
  const range = sectionRange(lines, /^##\s+Exported fields\b/);
  if (!range) return [];
  const body = lines.slice(range[0], range[1]).join("\n");
  if (/doesn'?t export any fields/i.test(body)) return [];
  const table = findTable(lines, range[0], range[1]);
  if (!table) return [];
  return table.rows
    .filter((r) => (r.name ?? "").trim() !== "")
    .map((r) => {
      const type = parseType(r.type ?? "");
      return {
        name: stripInlineMd(r.name ?? ""),
        type: type.raw,
        capsules: type.capsules,
        description: stripInlineMd(r.description ?? ""),
      };
    });
}

/** Which capsule types does this component ACCEPT (arguments) and PROVIDE (exports)? */
function wiring(schema) {
  const accepts = new Set();
  const walk = (attrs) => attrs.forEach((a) => a.capsules.forEach((c) => accepts.add(c)));
  walk(schema.attributes);
  Object.values(schema.blocks).forEach((b) => walk(b.attributes));
  const provides = new Set();
  schema.exports.forEach((e) => e.capsules.forEach((c) => provides.add(c)));
  return { accepts: [...accepts], provides: [...provides] };
}

// ---------- Main ----------
function* walkMd(dir) {
  for (const entry of readdirSync(dir)) {
    const p = join(dir, entry);
    if (statSync(p).isDirectory()) yield* walkMd(p);
    else if (entry.endsWith(".md") && !entry.startsWith("_")) yield p;
  }
}

mkdirSync(OUT_DIR, { recursive: true });
const index = [];
const capsuleRegistry = {};
let ok = 0,
  skipped = 0;

for (const file of walkMd(DOCS_DIR)) {
  const raw = readFileSync(file, "utf8");
  const text = stripShortcodes(resolveSharedIncludes(raw, SHARED_DIR));
  const lines = text.split("\n");
  const fm = parseFrontMatter(text);
  const name = fm.title ?? basename(file, ".md");

  // Component pages have a Usage section; category index pages don't.
  const usage = parseUsage(lines);
  if (!usage) {
    skipped++;
    continue;
  }

  const argRange = sectionRange(lines, /^##\s+Arguments?\b/);
  const argTable = argRange ? findTable(lines, argRange[0], argRange[1]) : null;

  const schema = {
    name,
    stage: fm.stage,
    summary: parseSummary(lines),
    usage,
    attributes: argTable ? rowsToAttributes(argTable.rows) : [],
    blockHierarchy: parseBlockHierarchy(lines),
    blocks: parseBlockSections(lines),
    exports: parseExports(lines),
    docsUrl: `https://grafana.com/docs/alloy/latest/reference/components/${name.split(".")[0]}/${name}/`,
  };
  schema.wiring = wiring(schema);

  schema.wiring.provides.forEach((c) => {
    (capsuleRegistry[c] ??= { providers: [], consumers: [] }).providers.push(name);
  });
  schema.wiring.accepts.forEach((c) => {
    (capsuleRegistry[c] ??= { providers: [], consumers: [] }).consumers.push(name);
  });

  writeFileSync(join(OUT_DIR, `${name}.json`), JSON.stringify(schema, null, 2));
  index.push({
    name,
    stage: schema.stage,
    summary: schema.summary,
    attributes: schema.attributes.length,
    blocks: Object.keys(schema.blocks).length,
    exports: schema.exports.length,
    accepts: schema.wiring.accepts,
    provides: schema.wiring.provides,
  });
  ok++;
  if (schema.attributes.length === 0 && Object.keys(schema.blocks).length === 0) {
    warn(`${name}: no attributes or blocks parsed — check page format (${file})`);
  }
}

writeFileSync(join(OUT_DIR, "index.json"), JSON.stringify(index, null, 2));
writeFileSync(join(OUT_DIR, "capsules.json"), JSON.stringify(capsuleRegistry, null, 2));
log(`schema-gen: ${ok} components written, ${skipped} non-component pages skipped -> ${OUT_DIR}`);
