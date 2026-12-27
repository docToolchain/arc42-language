import type { Rule, Diagnostic } from "../types.ts";
import type { Workspace } from "../../model/types.ts";
import type { ReferenceIndex } from "../../resolver/types.ts";
import { extractMermaidEdges, modelSource } from "../mermaid-utils.ts";
import type { MermaidEdge } from "../mermaid-utils.ts";
import { BlockHierarchy } from "./building-block-hierarchy.ts";

/** Whether every opened parent but `focus` is needed by a relationship or as a frame. */
function explains(
  focus: string,
  opened: Map<string, string[]>,
  edges: MermaidEdge[],
  hierarchy: BlockHierarchy,
): boolean {
  const within = (id: string, outer: string) => id === outer || hierarchy.isInside(id, outer);

  return [...opened].every(([parent, children]) => {
    if (parent === focus) return true;
    const belowFocus = hierarchy.isInside(parent, focus);
    return children.every((child) => {
      if (opened.has(child)) return true; // a frame; the child is judged on its own
      return edges.some((edge) => {
        if (edge.to === child && !within(edge.from, parent)) return true;
        if (belowFocus) return false;
        return (
          (edge.from === child && within(edge.to, focus)) ||
          (edge.to === child && within(edge.from, focus))
        );
      });
    });
  });
}

/**
 * H018 — A building-block diagram mixes abstraction levels.
 *
 * A diagram opens one building block: it shows that parent with its children.
 * The opened block is taken from `roots`, or else any shown parent that explains
 * the diagram. A further parent may only be open where a relationship needs it:
 *
 * - inside the opened block, for children that are used from outside their parent.
 *   Seeing such a frame open in an overview signals access to internals;
 * - elsewhere, for children that have a relationship with the inside of the
 *   opened block, or that are used from outside their parent;
 * - around the opened block or another justified parent, as their frame.
 *
 * Children of a further parent that merely use something outside of it do not
 * justify opening it: the parent stands for them, and its own diagram shows them.
 *
 * H017 is the complementary rule: it fires when a child is shown WITHOUT its parent.
 */
export const h018BuildingBlockDiagramMixedAbstractionLevels: Rule = {
  meta: {
    code: "H018",
    severity: "hint",
    type: "suggestion",
    docs: {
      description:
        "A building-block diagram mixes abstraction levels — it opens more than one parent without a relationship that needs it",
      rationale:
        "arc42 building-block diagrams are most readable at a single decomposition level: one opened parent with its direct children. Opening further parents buries the structure in detail. Split into an overview and one drill-down diagram per parent. A further parent may be open only for children that are used from outside, so that access to internals stays visible.",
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
      const opened = hierarchy.openedIn(hierarchy.shownIn(source));
      if (opened.size <= 1) continue; // overview without children, or one drill-down

      const edges = extractMermaidEdges(source);
      const roots = diagram.roots.filter((root) => opened.has(root));
      const candidates = roots.length > 0 ? roots : [...opened.keys()];
      if (candidates.some((focus) => explains(focus, opened, edges, hierarchy))) continue;

      const parentLabels = [...opened.keys()].map((id) => hierarchy.label(id)).join(", ");
      diagnostics.push({
        code: "H018",
        severity: "hint",
        message: `Diagram '${diagram.id}' mixes abstraction levels — blocks from multiple parents appear alongside their children (${parentLabels}). Consider separate drill-down diagrams per parent.`,
        file: diagram.loc.file,
        line: diagram.loc.line,
      });
    }

    return diagnostics;
  },
};
