/**
 * Starter templates — wizard v0. Each produces a complete, working pipeline
 * IR that the user then refines on the canvas. (The multi-step wizard from
 * the plan builds on these; templates deliver its core value first.)
 */
import type { ComponentNode, Value } from "../ir/types";

const lit = (value: Value["kind"] extends never ? never : any): Value => ({
  kind: "literal",
  value,
});
const expr = (source: string): Value => ({ kind: "expression", source });

export interface Template {
  id: string;
  title: string;
  description: string;
  nodes: ComponentNode[];
}

export const TEMPLATES: Template[] = [
  {
    id: "metrics",
    title: "Metrics → Prometheus remote write",
    description: "Scrape Prometheus metrics and ship them to Mimir/Prometheus.",
    nodes: [
      {
        id: "prometheus.scrape.default",
        name: "prometheus.scrape",
        label: "default",
        position: { x: 60, y: 120 },
        attributes: [
          { name: "targets", value: lit([lit({ __address__: lit("localhost:9090") })]) },
          { name: "forward_to", value: lit([expr("prometheus.remote_write.default.receiver")]) },
        ],
        blocks: [],
      },
      {
        id: "prometheus.remote_write.default",
        name: "prometheus.remote_write",
        label: "default",
        position: { x: 420, y: 120 },
        attributes: [],
        blocks: [
          {
            name: "endpoint",
            attributes: [{ name: "url", value: lit("http://localhost:9009/api/v1/push") }],
            blocks: [],
          },
        ],
      },
    ],
  },
  {
    id: "logs",
    title: "Logs → Loki",
    description: "Tail local log files, process, and write to Loki.",
    nodes: [
      {
        id: "local.file_match.logs",
        name: "local.file_match",
        label: "logs",
        position: { x: 40, y: 120 },
        attributes: [
          { name: "path_targets", value: lit([lit({ __path__: lit("/var/log/*.log") })]) },
        ],
        blocks: [],
      },
      {
        id: "loki.source.file.logs",
        name: "loki.source.file",
        label: "logs",
        position: { x: 320, y: 120 },
        attributes: [
          { name: "targets", value: lit([expr("local.file_match.logs.targets")]) },
          { name: "forward_to", value: lit([expr("loki.write.default.receiver")]) },
        ],
        blocks: [],
      },
      {
        id: "loki.write.default",
        name: "loki.write",
        label: "default",
        position: { x: 620, y: 120 },
        attributes: [],
        blocks: [
          {
            name: "endpoint",
            attributes: [{ name: "url", value: lit("http://localhost:3100/loki/api/v1/push") }],
            blocks: [],
          },
        ],
      },
    ],
  },
  {
    id: "traces",
    title: "Traces → OTLP",
    description: "Receive OTLP traces, batch, and export to Tempo/any OTLP endpoint.",
    nodes: [
      {
        id: "otelcol.receiver.otlp.default",
        name: "otelcol.receiver.otlp",
        label: "default",
        position: { x: 40, y: 120 },
        attributes: [],
        blocks: [
          { name: "grpc", attributes: [], blocks: [] },
          {
            name: "output",
            attributes: [
              { name: "traces", value: lit([expr("otelcol.processor.batch.default.input")]) },
            ],
            blocks: [],
          },
        ],
      },
      {
        id: "otelcol.processor.batch.default",
        name: "otelcol.processor.batch",
        label: "default",
        position: { x: 340, y: 120 },
        attributes: [],
        blocks: [
          {
            name: "output",
            attributes: [
              { name: "traces", value: lit([expr("otelcol.exporter.otlp.default.input")]) },
            ],
            blocks: [],
          },
        ],
      },
      {
        id: "otelcol.exporter.otlp.default",
        name: "otelcol.exporter.otlp",
        label: "default",
        position: { x: 640, y: 120 },
        attributes: [],
        blocks: [
          {
            name: "client",
            attributes: [{ name: "endpoint", value: lit("localhost:4317") }],
            blocks: [],
          },
        ],
      },
    ],
  },
];
