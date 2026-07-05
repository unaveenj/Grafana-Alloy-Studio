/**
 * Golden tests for IR -> codegen, validated two ways:
 * 1. Structural: emitted text matches expectations.
 * 2. Oracle: emitted text parses cleanly through Grafana's OFFICIAL parser
 *    (wasm/alloy-syntax-cli), and our formatting matches its canonical
 *    `alloy fmt` output byte-for-byte where we claim it does.
 */
import { describe, it, expect } from "vitest";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { emitPipeline } from "../src/ir/codegen";
import { deriveEdges, type ComponentNode } from "../src/ir/types";

const CLI = new URL("../wasm/alloy-syntax-cli", import.meta.url).pathname;
const hasOracle = existsSync(CLI);

function oracleFormat(src: string): string {
  return execFileSync(CLI, { input: src, encoding: "utf8" });
}

const lit = (value: any) => ({ kind: "literal", value }) as const;
const expr = (source: string) => ({ kind: "expression", source }) as const;

const scrape: ComponentNode = {
  id: "prometheus.scrape.app",
  name: "prometheus.scrape",
  label: "app",
  attributes: [
    { name: "targets", value: lit([lit({ __address__: lit("localhost:9090") })]) },
    { name: "forward_to", value: lit([expr("prometheus.remote_write.default.receiver")]) },
    { name: "scrape_interval", value: lit("15s") },
  ],
  blocks: [
    {
      name: "basic_auth",
      attributes: [
        { name: "username", value: lit("admin") },
        { name: "password", value: expr('sys.env("ADMIN_PASSWORD")') },
      ],
      blocks: [],
    },
  ],
};

const remoteWrite: ComponentNode = {
  id: "prometheus.remote_write.default",
  name: "prometheus.remote_write",
  label: "default",
  attributes: [],
  blocks: [
    {
      name: "endpoint",
      attributes: [{ name: "url", value: lit("https://mimir.example.com/api/v1/push") }],
      blocks: [],
    },
  ],
};

describe("codegen", () => {
  it("emits a two-component metrics pipeline", () => {
    const out = emitPipeline({ nodes: [scrape, remoteWrite], edges: [] });
    expect(out).toContain('prometheus.scrape "app" {');
    expect(out).toContain('password = sys.env("ADMIN_PASSWORD")'); // expression verbatim
    expect(out).toContain("forward_to");
    expect(out).toContain('prometheus.remote_write "default" {');
  });

  it("aligns attribute assignments like alloy fmt", () => {
    const out = emitPipeline({ nodes: [scrape], edges: [] });
    // `targets`, `forward_to`, `scrape_interval` -> pad to longest name
    expect(out).toContain("targets         =");
    expect(out).toContain("scrape_interval =");
  });

  it.skipIf(!hasOracle)("is accepted verbatim by the official Alloy parser", () => {
    const out = emitPipeline({ nodes: [scrape, remoteWrite], edges: [] });
    const canonical = oracleFormat(out); // throws (test fails) on parse error
    expect(canonical.length).toBeGreaterThan(0);
  });

  it.skipIf(!hasOracle)("matches canonical alloy fmt output for simple pipelines", () => {
    const out = emitPipeline({ nodes: [remoteWrite], edges: [] });
    expect(oracleFormat(out).trim()).toBe(out.trim());
  });
});

describe("edge derivation", () => {
  it("derives an edge from a forward_to reference", () => {
    const known = new Set(["prometheus.scrape", "prometheus.remote_write"]);
    const edges = deriveEdges([scrape, remoteWrite], known);
    expect(edges).toHaveLength(1);
    expect(edges[0]).toMatchObject({
      from: "prometheus.remote_write.default",
      fromExport: "receiver",
      to: "prometheus.scrape.app",
      toAttrPath: "forward_to",
    });
  });

  it("does not create edges from non-reference expressions", () => {
    const known = new Set(["prometheus.scrape"]);
    const edges = deriveEdges([scrape], known);
    expect(edges).toHaveLength(0); // sys.env(...) is not a component ref
  });
});
