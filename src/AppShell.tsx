import { useEffect } from "react";
import { Canvas } from "./components/Canvas";
import { Palette } from "./components/Palette";
import { Inspector } from "./components/Inspector";
import { ConfigPane } from "./components/ConfigPane";
import { loadIndex } from "./app/schema";
import { useStudio } from "./app/store";
import { TEMPLATES } from "./app/templates";

export default function AppShell() {
  const { setIndex, loadPipeline, nodes } = useStudio();

  useEffect(() => {
    void loadIndex().then(setIndex);
  }, [setIndex]);

  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">⬡</span> Alloy Studio
          <span className="brand-sub">visual pipeline builder for Grafana Alloy</span>
        </div>
        <div className="templates">
          <span>Start:</span>
          {TEMPLATES.map((t) => (
            <button
              key={t.id}
              title={t.description}
              onClick={() => {
                if (
                  nodes.length === 0 ||
                  window.confirm("Replace the current pipeline with this template?")
                ) {
                  loadPipeline(structuredClone(t.nodes));
                }
              }}
            >
              {t.title}
            </button>
          ))}
        </div>
        <a
          className="gh"
          href="https://github.com/unaveenj/Grafana-Alloy-Studio"
          target="_blank"
          rel="noreferrer"
          title="Source on GitHub"
        >
          GitHub
        </a>
      </header>
      <main className="workspace">
        <Palette />
        <Canvas />
        <Inspector />
        <ConfigPane />
      </main>
    </div>
  );
}
