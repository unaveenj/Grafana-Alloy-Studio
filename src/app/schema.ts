/** Schema loading + wiring compatibility (capsule type matching). */

export interface AttrSchema {
  name: string;
  type: string;
  capsules: string[];
  description: string;
  default?: string;
  required: boolean;
}

export interface BlockSchema {
  name: string;
  description: string;
  attributes: AttrSchema[];
}

export interface ComponentSchema {
  name: string;
  stage: string;
  usage: string;
  attributes: AttrSchema[];
  blocks: Record<string, BlockSchema>;
  blockHierarchy: { path: string[]; required: boolean }[];
  exports: { name: string; type: string; capsules: string[] }[];
  wiring: { accepts: string[]; provides: string[] };
  docsUrl: string;
}

export interface IndexEntry {
  name: string;
  stage: string;
  summary: string;
  accepts: string[];
  provides: string[];
}

// Playground builds embed schemas directly (no fetch); web builds fetch from /schemas.
let embedded: { index: IndexEntry[]; schemas: Record<string, ComponentSchema> } | null = null;
if (import.meta.env.VITE_EMBED_SCHEMAS === "1") {
  const m = await import("./schema-embed");
  embedded = { index: m.EMBEDDED_INDEX, schemas: m.EMBEDDED_SCHEMAS };
}

const base = `${import.meta.env.BASE_URL}schemas`;
const cache = new Map<string, ComponentSchema>();
let indexCache: IndexEntry[] | null = null;

export async function loadIndex(): Promise<IndexEntry[]> {
  if (embedded) return (indexCache ??= embedded.index);
  if (!indexCache) {
    indexCache = await (await fetch(`${base}/index.json`)).json();
  }
  return indexCache!;
}

export async function loadSchema(name: string): Promise<ComponentSchema | null> {
  if (embedded) return embedded.schemas[name] ?? null;
  if (cache.has(name)) return cache.get(name)!;
  const res = await fetch(`${base}/${name}.json`);
  if (!res.ok) return null;
  const s = (await res.json()) as ComponentSchema;
  cache.set(name, s);
  return s;
}

export function getSummary(name: string): string {
  return indexCache?.find((i) => i.name === name)?.summary ?? name;
}

export function getCachedSchema(name: string): ComponentSchema | undefined {
  return cache.get(name);
}

/**
 * Can `from` feed `to`? Returns the matched capsule + the attribute path on
 * `to` where the reference should be written, or null if incompatible.
 *
 * Attribute resolution: prefer a top-level attribute whose capsules intersect
 * `from.provides`; otherwise look in blocks (e.g. otelcol `output`). When the
 * target has several candidates (output.metrics/logs/traces), disambiguate by
 * signal keywords in the source export/component name.
 */
export function findConnection(
  from: ComponentSchema,
  to: ComponentSchema,
): { capsule: string; attrPath: string; blockName?: string; attrName: string } | null {
  const provides = new Set(from.wiring.provides);
  type Cand = { capsule: string; attrPath: string; blockName?: string; attrName: string };
  const candidates: Cand[] = [];
  for (const a of to.attributes) {
    const cap = a.capsules.find((c) => provides.has(c));
    if (cap) candidates.push({ capsule: cap, attrPath: a.name, attrName: a.name });
  }
  for (const b of Object.values(to.blocks)) {
    for (const a of b.attributes) {
      const cap = a.capsules.find((c) => provides.has(c));
      if (cap)
        candidates.push({
          capsule: cap,
          attrPath: `${b.name}.${a.name}`,
          blockName: b.name,
          attrName: a.name,
        });
    }
  }
  if (candidates.length === 0) return null;
  if (candidates.length === 1) return candidates[0];
  // Disambiguate by signal keyword from the source component/export names.
  const hint = `${from.name} ${from.exports.map((e) => e.name).join(" ")}`.toLowerCase();
  const signal = ["metrics", "logs", "traces", "profiles"].find((s) => hint.includes(s.slice(0, -1)));
  if (signal) {
    const bySignal = candidates.find((c) => c.attrName.includes(signal));
    if (bySignal) return bySignal;
  }
  return candidates[0];
}

/** The export field on `from` to reference for a given capsule. */
export function exportFieldFor(from: ComponentSchema, capsule: string): string {
  const e = from.exports.find((x) => x.capsules.includes(capsule));
  return e?.name ?? "receiver";
}
