import { useMemo, useState } from "react";
import { useStudio } from "../app/store";
import { emitPipeline } from "../ir/codegen";

export function ConfigPane() {
  const { nodes, edges } = useStudio();
  const [copied, setCopied] = useState(false);
  const text = useMemo(() => emitPipeline({ nodes, edges }), [nodes, edges]);

  const copy = async () => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const download = () => {
    const blob = new Blob([text], { type: "text/plain" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "config.alloy";
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="config-pane">
      <header>
        <span>config.alloy</span>
        <div>
          <button onClick={copy}>{copied ? "Copied ✓" : "Copy"}</button>
          <button onClick={download}>Download</button>
        </div>
      </header>
      <pre>
        <code>{text || "// Your pipeline will appear here as you build it."}</code>
      </pre>
    </div>
  );
}
