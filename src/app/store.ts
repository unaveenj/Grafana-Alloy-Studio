import { create } from "zustand";
import {
  deriveEdges,
  type Attribute,
  type Block,
  type ComponentNode,
  type PipelineEdge,
  type Value,
} from "../ir/types";
import {
  findConnection,
  exportFieldFor,
  loadSchema,
  type IndexEntry,
} from "./schema";

interface StudioState {
  nodes: ComponentNode[];
  edges: PipelineEdge[];
  index: IndexEntry[];
  selectedId: string | null;
  knownNames: Set<string>;

  setIndex: (i: IndexEntry[]) => void;
  addComponent: (name: string, position: { x: number; y: number }) => Promise<void>;
  removeComponent: (id: string) => void;
  moveComponent: (id: string, position: { x: number; y: number }) => void;
  select: (id: string | null) => void;
  connect: (fromId: string, toId: string) => Promise<string | null>;
  disconnect: (edgeId: string) => void;
  setAttr: (nodeId: string, blockName: string | null, attr: string, value: Value | null) => void;
  loadPipeline: (nodes: ComponentNode[]) => void;
}

let labelCounter: Record<string, number> = {};

function freshLabel(name: string, existing: ComponentNode[]): string {
  const short = name.split(".").pop() ?? "c";
  let n = labelCounter[name] ?? 0;
  let label: string;
  do {
    label = n === 0 ? "default" : `${short}_${n}`;
    n++;
  } while (existing.some((e) => e.name === name && e.label === label));
  labelCounter[name] = n;
  return label;
}

const reDerive = (nodes: ComponentNode[], known: Set<string>) => deriveEdges(nodes, known);

export const useStudio = create<StudioState>((set, get) => ({
  nodes: [],
  edges: [],
  index: [],
  selectedId: null,
  knownNames: new Set(),

  setIndex: (index) =>
    set({ index, knownNames: new Set(index.map((i) => i.name)) }),

  addComponent: async (name, position) => {
    const schema = await loadSchema(name);
    const { nodes, knownNames } = get();
    const label = freshLabel(name, nodes);
    const attributes: Attribute[] =
      schema?.attributes
        .filter((a) => a.required)
        .map((a) => ({
          name: a.name,
          value: { kind: "literal", value: a.capsules.length ? [] : defaultFor(a.type) } as Value,
        })) ?? [];
    const blocks: Block[] =
      schema?.blockHierarchy
        .filter((b) => b.required && b.path.length === 1)
        .map((b) => ({ name: b.path[0], attributes: [], blocks: [] })) ?? [];
    const node: ComponentNode = {
      id: `${name}.${label}`,
      name,
      label,
      attributes,
      blocks,
      opaque: !schema,
      position,
    };
    const next = [...nodes, node];
    set({ nodes: next, edges: reDerive(next, knownNames), selectedId: node.id });
  },

  removeComponent: (id) => {
    const { nodes, knownNames, selectedId } = get();
    const next = nodes.filter((n) => n.id !== id);
    // NOTE: dangling references in other nodes are left in place intentionally —
    // they surface as validation errors rather than silently mutating configs.
    set({
      nodes: next,
      edges: reDerive(next, knownNames),
      selectedId: selectedId === id ? null : selectedId,
    });
  },

  moveComponent: (id, position) =>
    set((s) => ({ nodes: s.nodes.map((n) => (n.id === id ? { ...n, position } : n)) })),

  select: (selectedId) => set({ selectedId }),

  connect: async (fromId, toId) => {
    const { nodes, knownNames } = get();
    const from = nodes.find((n) => n.id === fromId);
    const to = nodes.find((n) => n.id === toId);
    if (!from || !to) return "node not found";
    const fromSchema = (await loadSchema(from.name)) ?? undefined;
    const toSchema = (await loadSchema(to.name)) ?? undefined;
    if (!fromSchema || !toSchema) return "cannot wire components without schemas";
    const conn = findConnection(fromSchema, toSchema);
    if (!conn) {
      return `${from.name} provides [${fromSchema.wiring.provides.join(", ") || "nothing"}] — ${to.name} accepts [${toSchema.wiring.accepts.join(", ") || "nothing"}]`;
    }
    const refSource = `${from.id}.${exportFieldFor(fromSchema, conn.capsule)}`;
    const next = nodes.map((n) => {
      if (n.id !== toId) return n;
      const clone: ComponentNode = structuredClone(n);
      let attrs: Attribute[];
      if (conn.blockName) {
        let block = clone.blocks.find((b) => b.name === conn.blockName);
        if (!block) {
          block = { name: conn.blockName, attributes: [], blocks: [] };
          clone.blocks.push(block);
        }
        attrs = block.attributes;
      } else {
        attrs = clone.attributes;
      }
      let attr = attrs.find((a) => a.name === conn.attrName);
      if (!attr) {
        attr = { name: conn.attrName, value: { kind: "literal", value: [] } };
        attrs.push(attr);
      }
      const ref: Value = { kind: "expression", source: refSource };
      if (attr.value.kind === "literal" && Array.isArray(attr.value.value)) {
        if (!attr.value.value.some((v) => v.kind === "expression" && v.source === refSource)) {
          attr.value = { kind: "literal", value: [...attr.value.value, ref] };
        }
      } else {
        attr.value = { kind: "literal", value: [ref] };
      }
      return clone;
    });
    set({ nodes: next, edges: reDerive(next, knownNames) });
    return null;
  },

  disconnect: (edgeId) => {
    const { nodes, edges, knownNames } = get();
    const edge = edges.find((e) => e.id === edgeId);
    if (!edge) return;
    const refPrefix = `${edge.from}.`;
    const next = nodes.map((n) => {
      if (n.id !== edge.to) return n;
      const clone: ComponentNode = structuredClone(n);
      const strip = (attrs: Attribute[]) => {
        for (const a of attrs) {
          if (a.value.kind === "literal" && Array.isArray(a.value.value)) {
            a.value = {
              kind: "literal",
              value: a.value.value.filter(
                (v) => !(v.kind === "expression" && v.source.startsWith(refPrefix)),
              ),
            };
          }
        }
      };
      strip(clone.attributes);
      const walkBlocks = (bs: Block[]) => bs.forEach((b) => (strip(b.attributes), walkBlocks(b.blocks)));
      walkBlocks(clone.blocks);
      return clone;
    });
    set({ nodes: next, edges: reDerive(next, knownNames) });
  },

  setAttr: (nodeId, blockName, attrName, value) => {
    const { nodes, knownNames } = get();
    const next = nodes.map((n) => {
      if (n.id !== nodeId) return n;
      const clone: ComponentNode = structuredClone(n);
      let attrs = clone.attributes;
      if (blockName) {
        let block = clone.blocks.find((b) => b.name === blockName);
        if (!block) {
          block = { name: blockName, attributes: [], blocks: [] };
          clone.blocks.push(block);
        }
        attrs = block.attributes;
      }
      const i = attrs.findIndex((a) => a.name === attrName);
      if (value === null) {
        if (i >= 0) attrs.splice(i, 1);
      } else if (i >= 0) {
        attrs[i] = { name: attrName, value };
      } else {
        attrs.push({ name: attrName, value });
      }
      return clone;
    });
    set({ nodes: next, edges: reDerive(next, knownNames) });
  },

  loadPipeline: (nodes) => {
    labelCounter = {};
    const { knownNames } = get();
    set({ nodes, edges: reDerive(nodes, knownNames), selectedId: null });
  },
}));

function defaultFor(type: string): string | number | boolean | Value[] {
  if (type.startsWith("list")) return [];
  if (type === "number" || type === "int") return 0;
  if (type === "bool" || type === "boolean") return false;
  return "";
}
