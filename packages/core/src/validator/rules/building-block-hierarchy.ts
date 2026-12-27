import type { BuildingBlock, Workspace } from "../../model/types.ts";
import { sourceContainsId } from "../mermaid-utils.ts";

/** The `parent` hierarchy of all building blocks. */
export class BlockHierarchy {
  readonly blocks: Map<string, BuildingBlock>;

  constructor(workspace: Workspace) {
    this.blocks = new Map(
      workspace.elements
        .filter((e): e is BuildingBlock => e.kind === "building-block")
        .map((block) => [block.id, block]),
    );
  }

  /** `'bb-x' (Title)`, or only the id for an unknown block. */
  label(id: string): string {
    const block = this.blocks.get(id);
    return block ? `'${id}' (${block.title})` : `'${id}'`;
  }

  /** Whether `inner` lies below `outer`, at any depth. A block is not inside itself. */
  isInside(inner: string, outer: string): boolean {
    const seen = new Set<string>(); // E003 reports cycles; do not loop on them here
    let current = this.blocks.get(inner)?.parent;
    while (current && !seen.has(current)) {
      if (current === outer) return true;
      seen.add(current);
      current = this.blocks.get(current)?.parent;
    }
    return false;
  }

  /** The building blocks that a diagram source (with model ids) shows. */
  shownIn(source: string): Set<string> {
    return new Set([...this.blocks.keys()].filter((id) => sourceContainsId(source, id)));
  }

  /** The opened blocks of a diagram: shown parents, each with its shown children. */
  openedIn(shown: Set<string>): Map<string, string[]> {
    const opened = new Map<string, string[]>();
    for (const id of shown) {
      const parent = this.blocks.get(id)?.parent;
      if (!parent || !shown.has(parent)) continue;
      opened.set(parent, [...(opened.get(parent) ?? []), id]);
    }
    return opened;
  }
}
