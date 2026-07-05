import { useCallback, useMemo, useState } from "react";
import {
  ReactFlow,
  Background,
  Controls,
  Handle,
  Position,
  type Connection,
  type Edge,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { useStudio } from "../app/store";
import { getSummary } from "../app/schema";

type StudioNodeData = { name: string; label?: string; opaque?: boolean };

function familyOf(name: string): string {
  return name.split(".")[0];
}

const FAMILY_COLORS: Record<string, string> = {
  prometheus: "#e6522c",
  loki: "#f5d15c",
  otelcol: "#7b61ff",
  discovery: "#4fc3f7",
  local: "#8bc34a",
  remote: "#8bc34a",
  faro: "#ff7bd5",
  pyroscope: "#ffa726",
  mimir: "#ff8a65",
  beyla: "#26a69a",
};

function StudioNode({ data, selected }: NodeProps<Node<StudioNodeData>>) {
  const color = FAMILY_COLORS[familyOf(data.name)] ?? "#90a4ae";
  return (
    <div
      className={`studio-node${selected ? " selected" : ""}${data.opaque ? " opaque" : ""}`}
      title={getSummary(data.name)}
    >
      <Handle type="target" position={Position.Left} />
      <div className="node-family" style={{ background: color }} />
      <div className="node-body">
        <div className="node-name">{data.name}</div>
        {data.label && <div className="node-label">"{data.label}"</div>}
        {data.opaque && <div className="node-opaque-tag">no schema — passthrough</div>}
      </div>
      <Handle type="source" position={Position.Right} />
    </div>
  );
}

const nodeTypes = { studio: StudioNode };

export function Canvas() {
  const { nodes, edges, moveComponent, select, connect, disconnect, addComponent } = useStudio();
  const [toast, setToast] = useState<string | null>(null);

  const rfNodes: Node<StudioNodeData>[] = useMemo(
    () =>
      nodes.map((n) => ({
        id: n.id,
        type: "studio",
        position: n.position ?? { x: 80, y: 80 },
        data: { name: n.name, label: n.label, opaque: n.opaque },
      })),
    [nodes],
  );

  const rfEdges: Edge[] = useMemo(
    () =>
      edges.map((e) => ({
        id: e.id,
        source: e.from,
        target: e.to,
        label: e.toAttrPath,
        animated: true,
        style: { stroke: "#8ab4f8" },
        labelStyle: { fill: "#9aa0a6", fontSize: 10 },
        labelBgStyle: { fill: "#1b1e24" },
      })),
    [edges],
  );

  const onConnect = useCallback(
    async (c: Connection) => {
      if (!c.source || !c.target) return;
      const err = await connect(c.source, c.target);
      if (err) {
        setToast(`Can't connect: ${err}`);
        setTimeout(() => setToast(null), 4000);
      }
    },
    [connect],
  );

  const onDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      const name = e.dataTransfer.getData("application/x-alloy-component");
      if (!name) return;
      const bounds = (e.target as HTMLElement).closest(".react-flow")?.getBoundingClientRect();
      const position = bounds
        ? { x: e.clientX - bounds.left - 90, y: e.clientY - bounds.top - 20 }
        : { x: 100, y: 100 };
      void addComponent(name, position);
    },
    [addComponent],
  );

  return (
    <div className="canvas-wrap" onDrop={onDrop} onDragOver={(e) => e.preventDefault()}>
      <ReactFlow
        nodes={rfNodes}
        edges={rfEdges}
        nodeTypes={nodeTypes}
        onNodeDragStop={(_, n) => moveComponent(n.id, n.position)}
        onNodeClick={(_, n) => select(n.id)}
        onPaneClick={() => select(null)}
        onConnect={onConnect}
        onEdgeDoubleClick={(_, e) => disconnect(e.id)}
        fitView
        colorMode="dark"
        deleteKeyCode={null}
        proOptions={{ hideAttribution: true }}
      >
        <Background gap={24} />
        <Controls />
      </ReactFlow>
      {toast && <div className="toast">{toast}</div>}
      {nodes.length === 0 && (
        <div className="canvas-empty">
          Drag components here from the palette,
          <br />
          or start from a template above.
        </div>
      )}
    </div>
  );
}
