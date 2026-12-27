import type { Rule, Diagnostic } from "../types.ts";
import type { Workspace } from "../../model/types.ts";
import type { ReferenceIndex } from "../../resolver/types.ts";
import { extractMermaidSubgraphIds, modelSource } from "../mermaid-utils.ts";
import { BlockHierarchy } from "./building-block-hierarchy.ts";

/**
 * H019 — A parent block in a building-block diagram is not a subgraph.
 *
 * When a building-block diagram shows a parent block alongside at least one of
 * its children, the parent should be declared as a Mermaid `subgraph` so that
 * the visual containment reflects the architectural containment.
 *
 * A plain node like `bb-core["Core Library"]` gives no visual indication that
 * it contains the child blocks shown next to it. A subgraph declaration groups
 * the children visually inside the parent box, making the hierarchy self-evident.
 *
 * Only fires when the parent AND at least one of its children are both present
 * in the same diagram. A top-level diagram that shows only parent blocks (no
 * children in scope) is unaffected.
 */
export const h019BuildingBlockDiagramParentNotSubgraph: Rule = {
  meta: {
    code: "H019",
    severity: "hint",
    type: "suggestion",
    docs: {
      description:
        "A parent block is shown in a diagram alongside its children but is not declared as a subgraph — use `subgraph` to make containment visible",
      rationale:
        "When a diagram shows both a parent block and its children, the parent should be a Mermaid subgraph. Plain nodes give no visual indication of containment; subgraphs group the children inside the parent box, making the decomposition hierarchy immediately clear to readers.",
      arc42Chapter: 5,
      recommended: true,
    },
  },
  check(workspace: Workspace, _index: ReferenceIndex): Diagnostic[] {
    const diagnostics: Diagnostic[] = [];
    const hierarchy = new BlockHierarchy(workspace);

    for (const diagram of workspace.diagrams) {
      if (diagram.diagramType !== "building-block" || !diagram.source?.trim()) continue;

      const source = modelSource(diagram);
      const subgraphIds = extractMermaidSubgraphIds(source);

      for (const parentId of hierarchy.openedIn(hierarchy.shownIn(source)).keys()) {
        if (subgraphIds.has(parentId)) continue; // correctly declared as subgraph — OK

        const title = hierarchy.blocks.get(parentId)?.title ?? parentId;
        diagnostics.push({
          code: "H019",
          severity: "hint",
          message: `Diagram '${diagram.id}': parent block ${hierarchy.label(parentId)} has children in this diagram but is not declared as a subgraph — use \`subgraph ${parentId}["${title}"]\` to show containment`,
          file: diagram.loc.file,
          line: diagram.loc.line,
        });
      }
    }

    return diagnostics;
  },
};
