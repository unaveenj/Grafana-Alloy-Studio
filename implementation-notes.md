# Implementation Notes — Alloy Studio

## Goal
Open-source, client-side web app to visually build/import/edit/export Grafana Alloy pipelines. Hybrid wizard + canvas. Full LGTM via data-driven schemas. Round-trip via official parser (WASM).

## Approved Plan Summary
Steps 1–3 first: repo scaffold + CI, schema-gen (doc-table → JSON schemas), core IR + codegen. Then WASM import, canvas, wizard, export/share.

## Known Knowns
- Official `alloy/syntax` Go module parses + prints, compiles to WASM (2.6MB) — verified in sandbox.
- 195 component doc pages with structured arg tables incl. capsule types.
- Prior art (alloy-configurator) confirms wizard+share-URL value; lacks editable canvas + full schemas.

## Known Unknowns
- Doc-table parsing edge cases (nested blocks, prose variants) — tackled early for signal.
- Comment preservation through round-trip — declared best-effort v1 limitation.

## Unknown Knowns Surfaced
- Expression duality requirement (literal vs raw expression per field).

## Unknown Unknowns Discovered
- (during blind-spot pass) Grafana Fleet Management moved visual editing to paid cloud → OSS gap validated.

## Decisions Made

| Decision | Reason | Risk | Reversible? |
|---|---|---|---|
| Name: Alloy Studio (working) | Approved by default in plan | Trademark check pending | Yes |
| Apache-2.0 license | Matches Alloy ecosystem | — | Hard later |
| Vite+React+TS, React Flow, Zustand | Familiar to owner; industry defaults | — | Partially |
| Schemas generated from docs tables, pinned per release | Avoids hand-written editor trap | Parser edge cases | Yes |
| IR is single source of truth; values are literal-or-expression unions | Round-trip safety | — | No (core) |

## Deviations

| Original plan | Deviation | Reason | Impact |
|---|---|---|---|
| 3-step wizard in v1 | Shipped 3 starter templates (wizard v0) instead | Session scope; templates deliver the wizard's core value (working scaffold → refine on canvas) | Wizard remains roadmap item |
| Import UI in steps 1-3 | WASM module + native oracle built and tested; browser import UI deferred | Import UI depends on AST→IR mapper (next milestone) | Round-trip foundation proven via oracle tests |
| Monaco config pane | Plain <pre> pane | Monaco is a heavy dep; deferred | Cosmetic |

## Files Changed
(see repo tree; all new)

## Verification

| Check | Result | Notes |
|---|---|---|
| schema-gen against real docs | PASS | 183 components, 2 expected no-arg warnings; shared-include bug found & fixed |
| Capsule wiring registry | PASS | otelcol.Consumer 36 providers / 46 consumers; Metrics/Logs/Profiles receivers resolved |
| IR → codegen golden tests | PASS 6/6 | incl. official-parser oracle: output parses AND matches alloy fmt byte-for-byte |
| npm run build | PASS | 385 KB JS (122 KB gz) |
| vite preview smoke | PASS | index + schema JSON served |
| Native + WASM parser builds | PASS | CLI 2.4 MB, WASM 2.6 MB |

## Open Questions
- Final project name / logo.
- Alloy version pinning strategy (latest stable tag at schema-gen time).

## Follow-ups
- WASM parser CI job, canvas, wizard (steps 4–7).
