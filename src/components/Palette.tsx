import { useMemo, useState } from "react";
import { useStudio } from "../app/store";
import type { IndexEntry } from "../app/schema";

/** Floating two-line summary card, positioned next to the hovered item. */
function HoverCard({ item, y }: { item: IndexEntry; y: number }) {
  return (
    <div className="hovercard" style={{ top: Math.min(y, window.innerHeight - 130) }}>
      <div className="hovercard-name">
        {item.name}
        {item.stage !== "general-availability" && (
          <span className={`stage stage-${item.stage}`}>{item.stage}</span>
        )}
      </div>
      <div className="hovercard-summary">{item.summary || "No summary available."}</div>
      {(item.provides.length > 0 || item.accepts.length > 0) && (
        <div className="hovercard-wiring">
          {item.accepts.length > 0 && <span>in: {item.accepts.join(", ")}</span>}
          {item.provides.length > 0 && <span>out: {item.provides.join(", ")}</span>}
        </div>
      )}
    </div>
  );
}

export function Palette() {
  const { index, addComponent } = useStudio();
  const [q, setQ] = useState("");
  const [hover, setHover] = useState<{ item: IndexEntry; y: number } | null>(null);

  const groups = useMemo(() => {
    const filtered = index.filter((c) => c.name.toLowerCase().includes(q.toLowerCase()));
    const byFamily = new Map<string, typeof filtered>();
    for (const c of filtered) {
      const fam = c.name.split(".")[0];
      if (!byFamily.has(fam)) byFamily.set(fam, []);
      byFamily.get(fam)!.push(c);
    }
    return [...byFamily.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [index, q]);

  return (
    <aside className="palette">
      <input
        className="palette-search"
        placeholder={`Search ${index.length} components…`}
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      <div className="palette-list">
        {groups.map(([family, comps]) => (
          <details key={family} open={q.length > 0 || ["prometheus", "loki", "otelcol"].includes(family)}>
            <summary>
              {family} <span className="count">{comps.length}</span>
            </summary>
            {comps.map((c) => (
              <div
                key={c.name}
                className="palette-item"
                draggable
                onDragStart={(e) =>
                  e.dataTransfer.setData("application/x-alloy-component", c.name)
                }
                onDoubleClick={() =>
                  void addComponent(c.name, {
                    x: 120 + Math.random() * 200,
                    y: 120 + Math.random() * 200,
                  })
                }
                onMouseEnter={(e) =>
                  setHover({ item: c, y: (e.currentTarget as HTMLElement).getBoundingClientRect().top })
                }
                onMouseLeave={() => setHover(null)}
              >
                <span className="palette-item-name">{c.name}</span>
                {c.stage !== "general-availability" && (
                  <span className={`stage stage-${c.stage}`}>{c.stage.slice(0, 4)}</span>
                )}
              </div>
            ))}
          </details>
        ))}
      </div>
      {hover && <HoverCard item={hover.item} y={hover.y} />}
    </aside>
  );
}
