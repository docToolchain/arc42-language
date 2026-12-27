/**
 * Shared Mermaid source utilities for diagram validation rules.
 */

import type { DiagramArtifact } from "../model/types.ts";

/**
 * Parse the `aliases` field of a diagram into a safe-id → model-id map.
 * Format: `bb_api=bb-api, bb_db=bb-db`. Malformed entries are skipped.
 */
function parseAliases(aliases: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const pair of aliases.split(",")) {
    const [safeId, modelId] = pair.split("=").map((part) => part.trim());
    if (safeId && modelId) map.set(safeId, modelId);
  }
  return map;
}

/**
 * The Mermaid source of a diagram with every alias replaced by its model id,
 * so that rules compare model ids only. Node labels (text in brackets) are
 * display text and stay as written.
 */
export function modelSource(diagram: Pick<DiagramArtifact, "source" | "aliases">): string {
  const aliases = parseAliases(diagram.aliases ?? "");
  if (aliases.size === 0) return diagram.source;
  return diagram.source.replace(
    /"[^"\n]*"|\[[^\]\n]*\]|\([^)\n]*\)|[a-zA-Z_](?:\w|-(?=\w))*/g,
    (token) => aliases.get(token) ?? token,
  );
}

/** Whether the source is a Mermaid flowchart, the only notation whose edges are extracted. */
export function isFlowchart(source: string): boolean {
  return /^\s*(?:graph|flowchart)\b/m.test(source);
}

const MERMAID_KEYWORDS = new Set([
  "graph",
  "TD",
  "TB",
  "LR",
  "RL",
  "BT",
  "subgraph",
  "end",
  "click",
  "style",
  "classDef",
  "class",
  "direction",
  "flowchart",
  "linkStyle",
  "fill",
  "stroke",
  "color",
]);

/**
 * Extract node ids from a Mermaid source string.
 * Returns ids that appear as node definitions (before `[` or `(`).
 * Skips edge lines (`-->`) and known Mermaid keywords.
 */
export function extractMermaidIds(source: string): Set<string> {
  const ids = new Set<string>();
  const nodeDefPattern = /^\s*([a-zA-Z][a-zA-Z0-9_-]*)\s*[[("(]/m;
  const lines = source.split("\n");
  for (const line of lines) {
    if (line.includes("-->")) continue;
    const nodeMatch = line.match(nodeDefPattern);
    if (nodeMatch) {
      const token = nodeMatch[1];
      if (token && !MERMAID_KEYWORDS.has(token)) {
        ids.add(token);
      }
    }
  }
  return ids;
}

/**
 * Check whether a model element id appears in a Mermaid source string.
 * Uses word-boundary matching to avoid false positives from id prefix collisions
 * (e.g. `bb-api` matching inside `bb-api-gateway`).
 */
export function sourceContainsId(source: string, id: string): boolean {
  const escaped = id.replace(/[-]/g, "\\-");
  return new RegExp(`(?<![a-zA-Z0-9_-])${escaped}(?![a-zA-Z0-9_-])`).test(source);
}

/** An edge extracted from Mermaid source, including its label. */
export interface MermaidEdge {
  from: string;
  to: string;
  /** The label content between `|"..."| ` delimiters, or undefined if no label. */
  label: string | undefined;
  /** Whether the line is dotted (`-.->`). */
  dotted: boolean;
}

/** A node id, stopping before a link such as `-->` that follows without a space. */
const NODE_ID = /[a-zA-Z](?:\w|-(?=\w))*/y;
/** An inline node shape such as `["Label"]` or `(["Label"])`, and a `:::class` suffix. */
const NODE_SHAPE = /(?:\s*[[({]+(?:"[^"]*"|[^\])}"])*[\])}]+)?(?::::[\w-]+)?/y;
/** A directed link: `-->`, `-.->`, `==>`, with the label in it (`-- text -->`) or after it. */
const LINK =
  /\s*(?:(?:-{2,}|={2,}|-\.+-)>|(?:--|==|-\.)\s+("[^"]*"|[^">|]+?)\s*(?:-{2,}|={2,}|\.+-)>)(?:\s*\|([^|]*)\|)?\s*/y;
/** An undirected link: carries no consumer or provider, but may continue a chain. */
const OPEN_LINK = /\s*(?:-{3,}|={3,}|-\.+-)(?!>)(?:\s*\|[^|]*\|)?\s*/y;
const AMPERSAND = /\s*&\s*/y;

function unquote(label: string): string {
  return label.trim().replace(/^"(.*)"$/, "$1");
}

/**
 * Extract all directed edges from a Mermaid flowchart source string.
 *
 * Handles labels with and without quotes, inside or after the link
 * (`a -->|"if-x"| b`, `a -->|if-x| b`, `a -- if-x --> b`), dotted and thick
 * links, inline node shapes on either side, chains (`a --> b --> c`) and
 * node lists (`a & b --> c`).
 *
 * Returns `{ from, to, label, dotted }`; `label` is `undefined` if there is none.
 */
export function extractMermaidEdges(source: string): MermaidEdge[] {
  const edges: MermaidEdge[] = [];

  for (const rawLine of source.split("\n")) {
    const line = rawLine.trim();
    let position = 0;
    const take = (pattern: RegExp): RegExpExecArray | null => {
      pattern.lastIndex = position;
      const match = pattern.exec(line);
      if (match) position = pattern.lastIndex;
      return match;
    };
    const takeNodes = (): string[] => {
      const ids: string[] = [];
      do {
        const id = take(NODE_ID)?.[0];
        if (!id || MERMAID_KEYWORDS.has(id)) return [];
        take(NODE_SHAPE);
        ids.push(id);
      } while (take(AMPERSAND));
      return ids;
    };

    let sources = takeNodes();
    while (sources.length > 0) {
      const link = take(LINK);
      if (!link && !take(OPEN_LINK)) break;
      const targets = takeNodes();
      if (link) {
        const written = link[2] ?? link[1];
        const label = written === undefined ? undefined : unquote(written);
        const dotted = link[0].trimStart().startsWith("-.");
        for (const from of sources) {
          for (const to of targets) {
            edges.push({ from, to, label, dotted });
          }
        }
      }
      sources = targets;
    }
  }

  return edges;
}

/**
 * Extract subgraph ids from a Mermaid source string.
 *
 * Handles both forms:
 *   subgraph bb-core["Core Library"]
 *   subgraph bb-core
 *
 * Returns the set of ids declared as subgraphs (the token immediately after `subgraph`).
 */
export function extractMermaidSubgraphIds(source: string): Set<string> {
  const ids = new Set<string>();
  const lines = source.split("\n");
  for (const line of lines) {
    const m = /^\s*subgraph\s+([a-zA-Z][a-zA-Z0-9_-]*)/.exec(line.trim());
    if (m && m[1]) {
      ids.add(m[1]);
    }
  }
  return ids;
}
