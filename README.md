# ⬡ Alloy Studio

**Visual pipeline builder for [Grafana Alloy](https://grafana.com/docs/alloy/latest/).** Compose observability pipelines on a canvas, configure components through schema-driven forms, and export valid Alloy configuration — without hand-writing a line of it.

> 100% client-side. No backend, no account, no telemetry. Your config never leaves your browser.

## Why

Writing Alloy configuration by hand means memorizing component names, argument tables, capsule types, and reference syntax. Grafana's visual pipeline tooling lives in Grafana Cloud (Fleet Management); their open-source [alloy-configurator](https://github.com/grafana/alloy-configurator) is experimental, form-only, and covers a fraction of components. Alloy Studio fills the gap:

- **Full component coverage, generated — not hand-written.** All 180+ components (`prometheus.*`, `loki.*`, `otelcol.*`, `discovery.*`, …) are driven by JSON schemas extracted from the official Alloy reference docs. New Alloy release → regenerate schemas → done.
- **A real editable canvas.** Drag components, draw wires. Connections are validated against Alloy's capsule type system (`MetricsReceiver`, `LokiReceiver`, `otelcol.Consumer`, …) — you can't wire a log source into a metrics sink.
- **Expressions are first-class.** Every field has an `fx` toggle for raw Alloy expressions (`sys.env("TOKEN")`, component references, functions). Nothing gets flattened into a string.
- **Round-trip by design.** The internal representation preserves what it doesn't understand: unknown components pass through untouched. Import (paste your existing config) is powered by Grafana's *official* parser compiled to WebAssembly — the same code Alloy itself runs. *(Import UI: in progress — the WASM module builds today, see `wasm/`.)*

## Quick start

```bash
npm install
npm run dev
```

Or use the hosted version at https://unaveenj.github.io/Grafana-Alloy-Studio/ (once Pages is enabled) — it's a static site.

## Architecture

```
scripts/schema-gen.mjs   Parses Alloy reference docs (markdown tables) into JSON
                         schemas + a capsule wiring registry, pinned per release.
src/ir/                  Core graph IR — single source of truth. Values are
                         literal-or-expression unions; edges derived from refs.
src/ir/codegen.ts        IR → Alloy text (alloy fmt-compatible formatting).
wasm/                    Grafana's official syntax parser/printer, built both as
                         a native CLI (test oracle) and a WASM module (browser).
src/components/          Palette · Canvas (React Flow) · Inspector · Config pane.
```

Key invariant: **the tool must never destroy configuration it doesn't understand.** Unknown attributes, unknown components, and any expression survive edit → export verbatim.

### Regenerating schemas for a new Alloy release

```bash
git clone --depth 1 --branch <TAG> https://github.com/grafana/alloy /tmp/alloy
npm run schema-gen -- \
  --docs /tmp/alloy/docs/sources/reference/components \
  --shared /tmp/alloy/docs/sources/shared \
  --out schemas/latest
cp schemas/latest/*.json public/schemas/
```

### Building the WASM parser

```bash
cd wasm && GOOS=js GOARCH=wasm go build -o alloy-syntax.wasm .   # ~2.6 MB
```

## Testing

```bash
npm test
```

Codegen output is verified against the **official Alloy parser** (`wasm/alloy-syntax-cli`) as an oracle: everything Alloy Studio emits must parse cleanly, and simple pipelines must match canonical `alloy fmt` output byte-for-byte.

## Roadmap

- [x] Schema generation from Alloy docs (183 components)
- [x] Canvas editor with capsule-validated wiring
- [x] Schema-driven forms with expression toggle
- [x] Live config output, copy/download, starter templates
- [ ] Import existing configs (WASM parser → IR)
- [ ] Multi-step wizard (signals → sources → destinations)
- [ ] Share pipelines via URL
- [ ] Monaco editor pane with Alloy syntax highlighting
- [ ] Comment preservation on round-trip (best-effort)

Out of scope for v1: multi-file configs, `declare`/custom modules.

## License

Apache-2.0. Not affiliated with Grafana Labs. Grafana, Alloy, Loki, and related marks belong to their respective owners.
