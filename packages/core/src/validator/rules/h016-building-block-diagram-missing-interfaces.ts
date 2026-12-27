import type { Rule, Diagnostic } from "../types.ts";
import type { BuildingBlockDiagram, Workspace } from "../../model/types.ts";
import type { ReferenceIndex } from "../../resolver/types.ts";
import { basename } from "../../path-utils.ts";
import {
  extractMermaidEdges,
  isFlowchart,
  modelSource,
  sourceContainsId,
} from "../mermaid-utils.ts";
import { BlockHierarchy } from "./building-block-hierarchy.ts";

function relationshipKey(from: string, provider: string, interfaceId: string): string {
  return `${from}→${provider}|${interfaceId}`;
}

/**
 * H016 — A relationship between visualized building blocks is missing from the
 * building-block diagrams in chapter 5.
 *
 * Union coverage: a relationship (consumer requires an interface of a provider) is
 * visualized if at least one building-block diagram in the file draws an edge from
 * the consumer to the provider with the interface id as its label. A hint fires for
 * each relationship whose endpoints are both visualized but that no diagram draws.
 * It is not enough that the interface id appears on the edge of another consumer.
 *
 * A realization (a block realizes an interface of a provider) is drawn the same way.
 * None is needed if the realizing block lies inside the provider: the nesting
 * already shows that the part belongs to the block whose interface it realizes.
 *
 * Edges are only extracted from flowcharts. In other notations, such as class
 * diagrams, the interface id in the source is enough.
 */
export const h016BuildingBlockDiagramMissingInterfaces: Rule = {
  meta: {
    code: "H016",
    severity: "hint",
    type: "suggestion",
    docs: {
      description:
        "A relationship between visualized building blocks is not drawn in any building-block diagram",
      rationale:
        "When both the consumer and the provider of an interface are visualized, an edge between them must appear in at least one diagram. Otherwise the diagrams silently hide a relationship, for example one that crosses the boundary of a parent. The same holds for a block that realizes an interface of another block, unless it is nested inside that block.",
      arc42Chapter: 5,
      recommended: true,
    },
  },
  check(workspace: Workspace, index: ReferenceIndex): Diagnostic[] {
    const diagnostics: Diagnostic[] = [];
    const hierarchy = new BlockHierarchy(workspace);

    for (const doc of workspace.documents) {
      const base = basename(doc.filePath);
      if (!/^05-.*\.arc42\.md$/.test(base)) continue;

      const fileDiagrams = workspace.diagrams.filter(
        (d): d is BuildingBlockDiagram =>
          d.diagramType === "building-block" && d.loc.file === doc.filePath,
      );
      if (fileDiagrams.length === 0) continue;

      const firstDiagram = fileDiagrams[0]!;
      const sources = fileDiagrams.map((diagram) => modelSource(diagram));
      const shown = hierarchy.shownIn(sources.join("\n"));
      const drawn = new Set(
        sources
          .filter(isFlowchart)
          .flatMap(extractMermaidEdges)
          .map((edge) => relationshipKey(edge.from, edge.to, edge.label ?? "")),
      );
      const otherSources = sources.filter((source) => !isFlowchart(source)).join("\n");

      const report = (
        from: string,
        verb: "requires" | "realizes",
        provider: string,
        ifaceId: string,
      ) => {
        if (!shown.has(from) || !shown.has(provider)) return;
        const key = relationshipKey(from, provider, ifaceId);
        if (drawn.has(key) || sourceContainsId(otherSources, ifaceId)) return;
        drawn.add(key); // one edge covers a block that both requires and realizes the interface

        const link = verb === "requires" ? "-->" : "-.->";
        diagnostics.push({
          code: "H016",
          severity: "hint",
          message: `Building block ${hierarchy.label(from)} ${verb} interface '${ifaceId}' of ${hierarchy.label(provider)}, but no building-block diagram draws this relationship — add ${from} ${link}|"${ifaceId}"| ${provider}`,
          file: firstDiagram.loc.file,
          line: firstDiagram.loc.line,
        });
      };

      for (const { consumer, provider, interface: ifaceId } of index.interfaceEdges) {
        report(consumer, "requires", provider, ifaceId);
      }
      for (const { realizer, provider, interface: ifaceId } of index.realizationEdges) {
        if (realizer === provider || hierarchy.isInside(realizer, provider)) continue;
        report(realizer, "realizes", provider, ifaceId);
      }
    }

    return diagnostics;
  },
};
