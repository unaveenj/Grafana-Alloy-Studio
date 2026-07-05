/**
 * Alloy Studio core IR — the single source of truth.
 *
 * Everything (wizard, canvas, form editors, codegen, import) reads and writes
 * this representation. Design invariants:
 *
 * 1. Every attribute value is either a Literal (structured, form-editable) or
 *    an Expression (verbatim Alloy source, preserved exactly). Import must
 *    NEVER downgrade an expression it can't understand into a literal.
 * 2. Unknown components/attributes survive round-trips untouched (opaque
 *    passthrough).
 * 3. Edges are DERIVED from expression references (e.g. `forward_to =
 *    [prometheus.remote_write.default.receiver]`), not stored independently —
 *    the config text is always the ground truth for connectivity.
 */

/** A value as it appears in an attribute or inside lists/maps. */
export type Value = Literal | Expression;

export interface Literal {
  kind: "literal";
  value: string | number | boolean | null | Value[] | { [key: string]: Value };
}

/** Verbatim Alloy expression source, e.g. `sys.env("TOKEN")` or a reference. */
export interface Expression {
  kind: "expression";
  source: string;
}

/** A component reference expression like prometheus.remote_write.default.receiver */
export interface ComponentRef {
  componentName: string; // "prometheus.remote_write"
  label: string; // "default"
  exportField: string; // "receiver"
}

export interface Attribute {
  name: string;
  value: Value;
}

/** A nested block (e.g. basic_auth { ... }), possibly repeated (e.g. stage.json). */
export interface Block {
  name: string;
  label?: string;
  attributes: Attribute[];
  blocks: Block[];
}

/** A component instance node in the pipeline graph. */
export interface ComponentNode {
  id: string; // `${name}.${label}` unique in file (or name for singletons)
  name: string; // "prometheus.scrape"
  label?: string; // "app" — some blocks (logging, tracing) are unlabeled
  attributes: Attribute[];
  blocks: Block[];
  /** True when we have no schema for this component: render read-only, pass through untouched. */
  opaque?: boolean;
  /** Canvas position; not serialized into Alloy output. */
  position?: { x: number; y: number };
}

/** A derived edge: `from` component's export consumed by `to` component's attribute. */
export interface PipelineEdge {
  id: string;
  from: string; // node id
  fromExport: string; // "receiver"
  to: string; // node id
  toAttrPath: string; // "forward_to" or "output.metrics"
  capsule?: string; // "MetricsReceiver" etc., when known from schema
}

export interface Pipeline {
  nodes: ComponentNode[];
  /** Derived; recomputed after any mutation. Kept on the object for rendering. */
  edges: PipelineEdge[];
}

// ---------- Reference helpers ----------

const REF_RE = /^([a-z][\w]*(?:\.[\w]+)*?)\.([A-Za-z_][\w]*)\.([A-Za-z_][\w]*)$/;

/**
 * Try to interpret an expression as a component reference.
 * `prometheus.remote_write.default.receiver` -> { componentName, label, exportField }
 * Returns null for anything else (function calls, arithmetic, env lookups...).
 */
export function parseComponentRef(
  source: string,
  knownComponentNames: ReadonlySet<string>,
): ComponentRef | null {
  const s = source.trim();
  // Longest-match component name: try progressively shorter dotted prefixes.
  const parts = s.split(".");
  for (let cut = parts.length - 2; cut >= 2; cut--) {
    const name = parts.slice(0, cut - 1).join(".");
    if (knownComponentNames.has(name) && cut <= parts.length - 1) {
      const label = parts[cut - 1];
      const exportField = parts.slice(cut).join(".");
      if (/^[A-Za-z_]\w*$/.test(label) && exportField.length > 0) {
        return { componentName: name, label, exportField };
      }
    }
  }
  const m = s.match(REF_RE);
  if (m && knownComponentNames.has(m[1])) {
    return { componentName: m[1], label: m[2], exportField: m[3] };
  }
  return null;
}

/** Walk every Value in a node (attributes + nested blocks), yielding [attrPath, value]. */
export function* walkValues(
  node: ComponentNode,
): Generator<[path: string, value: Value]> {
  function* walkAttrValue(path: string, v: Value): Generator<[string, Value]> {
    yield [path, v];
    if (v.kind === "literal") {
      if (Array.isArray(v.value)) {
        for (let i = 0; i < v.value.length; i++)
          yield* walkAttrValue(`${path}[${i}]`, v.value[i]);
      } else if (v.value !== null && typeof v.value === "object") {
        for (const [k, sub] of Object.entries(v.value))
          yield* walkAttrValue(`${path}.${k}`, sub);
      }
    }
  }
  function* walkBlock(prefix: string, b: Block): Generator<[string, Value]> {
    for (const a of b.attributes) yield* walkAttrValue(`${prefix}${b.name}.${a.name}`, a.value);
    for (const sub of b.blocks) yield* walkBlock(`${prefix}${b.name}.`, sub);
  }
  for (const a of node.attributes) yield* walkAttrValue(a.name, a.value);
  for (const b of node.blocks) yield* walkBlock("", b);
}

/** Recompute derived edges for a pipeline from expression references. */
export function deriveEdges(
  nodes: ComponentNode[],
  knownComponentNames: ReadonlySet<string>,
): PipelineEdge[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const edges: PipelineEdge[] = [];
  for (const node of nodes) {
    for (const [path, v] of walkValues(node)) {
      if (v.kind !== "expression") continue;
      const ref = parseComponentRef(v.source, knownComponentNames);
      if (!ref) continue;
      const fromId = ref.label ? `${ref.componentName}.${ref.label}` : ref.componentName;
      if (!byId.has(fromId)) continue;
      edges.push({
        id: `${fromId}:${ref.exportField}->${node.id}:${path}`,
        from: fromId,
        fromExport: ref.exportField,
        to: node.id,
        toAttrPath: path.replace(/\[\d+\]$/, ""),
      });
    }
  }
  return edges;
}
