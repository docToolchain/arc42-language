import type { Rule, Diagnostic } from "../types.ts";
import type { Workspace } from "../../model/types.ts";
import type { ReferenceIndex } from "../../resolver/types.ts";
import { modelSource } from "../mermaid-utils.ts";
import { BlockHierarchy } from "./building-block-hierarchy.ts";

/**
 * H017 — A building block is visualized without its parent.
 *
 * A child shown without its parent hides that an arrow to or from it crosses the
 * parent's boundary. The parent must therefore appear in the same diagram.
 *
 * One parent may stay out: the one that encloses everything in a diagram that
 * already opens a block below it. No arrow in that diagram can cross its
 * boundary, so drawing it adds a frame but no information. This is the normal
 * drill-down: `bb-tts` with its children and its siblings, without `bb-app`.
 *
 * Checked per diagram, because each diagram is an independent view.
 */
export const h017BuildingBlockDiagramMissingParent: Rule = {
  meta: {
    code: "H017",
    severity: "hint",
    type: "suggestion",
    docs: {
      description:
        "A building block is shown in a diagram without its parent, although the parent does not enclose the whole diagram",
      rationale:
        "arc42 building-block diagrams show system decomposition. A child without its parent hides that a relationship crosses the boundary of that parent. Show the parent as a subgraph, unless it encloses everything in a drill-down diagram.",
      arc42Chapter: 5,
      recommended: true,
    },
  },
  check(workspace: Workspace, _index: ReferenceIndex): Diagnostic[] {
    const diagnostics: Diagnostic[] = [];
    const hierarchy = new BlockHierarchy(workspace);

    for (const diagram of workspace.diagrams) {
      if (diagram.diagramType !== "building-block" || !diagram.source?.trim()) continue;

      const shown = hierarchy.shownIn(modelSource(diagram));
      const isDrillDown = hierarchy.openedIn(shown).size > 0;

      for (const id of shown) {
        const parent = hierarchy.blocks.get(id)?.parent;
        if (!parent || shown.has(parent)) continue;
        if (isDrillDown && [...shown].every((other) => hierarchy.isInside(other, parent))) continue;

        diagnostics.push({
          code: "H017",
          severity: "hint",
          message: `Building block ${hierarchy.label(id)} is shown without its parent ${hierarchy.label(parent)} — add the parent to preserve hierarchy context`,
          file: diagram.loc.file,
          line: diagram.loc.line,
        });
      }
    }

    return diagnostics;
  },
};
