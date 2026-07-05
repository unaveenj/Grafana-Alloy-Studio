import { useEffect, useState } from "react";
import { useStudio } from "../app/store";
import { loadSchema, type AttrSchema, type ComponentSchema } from "../app/schema";
import type { Attribute, Value } from "../ir/types";
import { emitValue } from "../ir/codegen";

/** One schema-driven field with an fx (expression) toggle. */
function Field({
  schema,
  attr,
  onChange,
}: {
  schema: AttrSchema;
  attr?: Attribute;
  onChange: (v: Value | null) => void;
}) {
  const v = attr?.value;
  const isExpr = v?.kind === "expression";
  const isCapsule = schema.capsules.length > 0;

  const textValue =
    v === undefined
      ? ""
      : v.kind === "expression"
        ? v.source
        : typeof v.value === "object" && v.value !== null
          ? emitValue(v, "")
          : String(v.value ?? "");

  if (isCapsule) {
    // Wiring fields are managed by drawing edges on the canvas.
    return (
      <div className="field">
        <label>
          {schema.name}
          {schema.required && <span className="req">*</span>}
          <span className="field-type">{schema.type}</span>
        </label>
        <div className="field-wiring">{textValue || "— wire on canvas —"}</div>
      </div>
    );
  }

  const commitLiteral = (raw: string) => {
    if (raw === "") return onChange(null);
    let parsed: Value;
    if (schema.type === "bool") parsed = { kind: "literal", value: raw === "true" };
    else if (schema.type === "number" || schema.type === "int")
      parsed = { kind: "literal", value: Number(raw) };
    else if (/^(list|map|array|object)/.test(schema.type) || /^[[{]/.test(raw.trim()))
      // Complex literal typed as source — store as expression to preserve exactly.
      parsed = { kind: "expression", source: raw };
    else parsed = { kind: "literal", value: raw };
    onChange(parsed);
  };

  return (
    <div className="field">
      <label title={schema.description}>
        {schema.name}
        {schema.required && <span className="req">*</span>}
        <span className="field-type">{schema.type}</span>
        <button
          className={`fx${isExpr ? " on" : ""}`}
          title="Toggle raw Alloy expression (env vars, references, functions)"
          onClick={() =>
            onChange(
              isExpr
                ? textValue
                  ? { kind: "literal", value: textValue }
                  : null
                : { kind: "expression", source: textValue },
            )
          }
        >
          fx
        </button>
      </label>
      {schema.type === "bool" && !isExpr ? (
        <select value={textValue} onChange={(e) => commitLiteral(e.target.value)}>
          <option value="">(unset{schema.default ? ` — default ${schema.default}` : ""})</option>
          <option value="true">true</option>
          <option value="false">false</option>
        </select>
      ) : (
        <input
          className={isExpr ? "expr" : ""}
          placeholder={isExpr ? 'sys.env("VAR")' : (schema.default ?? "")}
          value={textValue}
          onChange={(e) =>
            isExpr
              ? onChange(e.target.value ? { kind: "expression", source: e.target.value } : null)
              : commitLiteral(e.target.value)
          }
        />
      )}
    </div>
  );
}

export function Inspector() {
  const { nodes, selectedId, setAttr, removeComponent } = useStudio();
  const node = nodes.find((n) => n.id === selectedId);
  const [schema, setSchema] = useState<ComponentSchema | null>(null);
  const [openBlock, setOpenBlock] = useState<string | null>(null);

  useEffect(() => {
    setSchema(null);
    setOpenBlock(null);
    if (node) void loadSchema(node.name).then(setSchema);
  }, [node?.name, node?.id]);

  if (!node) {
    return (
      <aside className="inspector">
        <div className="inspector-empty">Select a component to configure it.</div>
      </aside>
    );
  }

  const findAttr = (blockName: string | null, name: string) => {
    const attrs = blockName
      ? node.blocks.find((b) => b.name === blockName)?.attributes
      : node.attributes;
    return attrs?.find((a) => a.name === name);
  };

  return (
    <aside className="inspector">
      <header>
        <div>
          <h3>{node.name}</h3>
          <div className="inspector-label">"{node.label}"</div>
        </div>
        <button className="danger" onClick={() => removeComponent(node.id)}>
          Delete
        </button>
      </header>
      {node.opaque && (
        <div className="opaque-note">
          No schema available — this component is preserved verbatim on export.
        </div>
      )}
      {schema && (
        <>
          <section>
            {[...schema.attributes]
              .sort((a, b) => Number(b.required) - Number(a.required))
              .map((a) => (
                <Field
                  key={a.name}
                  schema={a}
                  attr={findAttr(null, a.name)}
                  onChange={(v) => setAttr(node.id, null, a.name, v)}
                />
              ))}
          </section>
          {Object.keys(schema.blocks).length > 0 && (
            <section>
              <h4>Blocks</h4>
              {Object.values(schema.blocks).map((b) => (
                <details
                  key={b.name}
                  open={openBlock === b.name}
                  onToggle={(e) => (e.target as HTMLDetailsElement).open && setOpenBlock(b.name)}
                >
                  <summary>{b.name}</summary>
                  {b.attributes.map((a) => (
                    <Field
                      key={a.name}
                      schema={a}
                      attr={findAttr(b.name, a.name)}
                      onChange={(v) => setAttr(node.id, b.name, a.name, v)}
                    />
                  ))}
                </details>
              ))}
            </section>
          )}
          <a className="docs-link" href={schema.docsUrl} target="_blank" rel="noreferrer">
            Component docs ↗
          </a>
        </>
      )}
    </aside>
  );
}
