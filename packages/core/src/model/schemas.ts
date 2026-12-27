// Zod schemas for all 13 arc42 DSL block types.
// These are the single source of truth for field definitions, required/optional,
// enum values, AND all guidance metadata (description, arc42Chapter, idPrefixes,
// crossRefs, authoringTips). Nothing is duplicated. `idPrefixes` is the id scheme
// of a kind (canonical prefix first; see WG08 in @cli42/lib/rules).
//
// Schema-level metadata is stored via .meta() in Zod's globalRegistry:
//   z.globalRegistry.get(schema) → { description, arc42Chapter, crossRefs, authoringTips }
//
// Field-level metadata is also stored via .meta():
//   z.globalRegistry.get(field) → { description }
//
// required/optional status and enumValues are derived structurally from the
// Zod def tree — see deriveFields().
//
// IMPORTANT: `kind` and `loc` are NOT part of the schemas — they come from the
// AST node and are injected by the builder after a successful parse.

import { splitListRequiredSchema, splitListSchema, z } from "@cli42/lib/schema";
import type { CrossRefMeta } from "@cli42/lib/schema";
import type { BlockType } from "../ast.ts";

export type { CrossRefMeta } from "@cli42/lib/schema";
export { splitListRequiredSchema, splitListSchema } from "@cli42/lib/schema";

// ---------------------------------------------------------------------------
// Per-element schemas — all metadata lives in .meta()
// ---------------------------------------------------------------------------

export const QualityGoalSchema = z
  .object({
    id: z.string().min(1).meta({ description: "Unique identifier (used in cross-references)" }),
    title: z.string().min(1).meta({ description: "Human-readable name of the quality goal" }),
    priority: z
      .enum(["high", "medium", "low"])
      .meta({ description: "How architecture-driving this goal is" }),
  })
  .meta({
    description: "An architecturally significant quality attribute goal with a priority.",
    idPrefixes: ["qg"],
    arc42Chapter: 10,
    authoringTips: [
      "Limit yourself to the top 3–5 quality goals whose fulfillment matters most to your key stakeholders.",
      "Avoid buzzwords like 'high performance' — make goals concrete and measurable via quality-scenarios, which reference the goal they elaborate (quality-scenario.quality).",
      "These are quality goals *for the architecture*, not project goals or business goals.",
      "Use the ISO 25010 quality model or Q42 checklist to ensure you haven't missed important categories.",
    ],
  });

export const QualityScenarioSchema = z
  .object({
    id: z.string().min(1).meta({ description: "Unique identifier" }),
    title: z.string().min(1).meta({ description: "Short name for the scenario" }),
    quality: z
      .string()
      .min(1)
      .meta({ description: "ID of the quality-goal this scenario elaborates" }),
    stimulus: z
      .string()
      .optional()
      .meta({ freeText: true, description: "What triggers this scenario" }),
    response: z
      .string()
      .optional()
      .meta({ freeText: true, description: "Expected system response" }),
    metric: z
      .string()
      .optional()
      .meta({ description: "Measurable success criterion (e.g. p95 < 500ms)" }),
  })
  .meta({
    description: "A concrete scenario that makes a quality goal measurable.",
    idPrefixes: ["qs"],
    arc42Chapter: 10,
    crossRefs: [
      { field: "quality", targetKind: "quality-goal", cardinality: "one", relation: "elaborates" },
    ] satisfies CrossRefMeta[],
    authoringTips: [
      "Use the Q42 short form: stimulus (what happens), response (how the system reacts), metric (measurable acceptance criterion).",
      "Include both usage scenarios (runtime reactions) and change scenarios (effect of modifications).",
      "A scenario without a metric is not testable — always provide a concrete acceptance criterion.",
      "Scenarios are the primary input for architecture evaluation (e.g. ATAM) — keep them specific.",
    ],
  });

export const ConstraintSchema = z
  .object({
    id: z.string().min(1).meta({ description: "Unique identifier" }),
    title: z.string().min(1).meta({ description: "Short name for the constraint" }),
    category: z
      .enum(["technical", "organizational", "convention"])
      .meta({ description: "Nature of the constraint" }),
    source: z
      .string()
      .optional()
      .meta({ description: "Where this constraint comes from (team, regulation, etc.)" }),
  })
  .meta({
    description: "A non-negotiable boundary on the architecture.",
    idPrefixes: ["con"],
    arc42Chapter: 2,
    crossRefs: [] satisfies CrossRefMeta[],
    authoringTips: [
      "Constraints limit your freedom of design — document them early so they inform every architectural decision.",
      "Differentiate technical, organizational, and political constraints; each has different revision paths.",
      "Document the origin (team agreement, regulation, vendor contract) so future architects know whether a constraint can be revisited.",
      "Constraints sometimes apply across the whole organisation, not just the system — note that explicitly.",
    ],
  });

export const ActorSchema = z
  .object({
    id: z.string().min(1).meta({ description: "Unique identifier" }),
    title: z.string().min(1).meta({ description: "Name of the actor" }),
    type: z
      .enum(["person", "system"])
      .meta({ description: "Whether this is a human or an external system" }),
    requires: splitListRequiredSchema.meta({
      description: "Comma-separated IDs of interfaces this actor requires",
    }),
    description: z
      .string()
      .optional()
      .meta({ freeText: true, description: "What this actor does or needs" }),
  })
  .superRefine((data, ctx) => {
    if (data.requires.length === 0) {
      ctx.addIssue({
        code: "custom",
        path: ["requires"],
        message: "list at least one interface ID",
      });
    }
  })
  .meta({
    description: "A human role or external system that interacts with the architecture.",
    idPrefixes: ["actor"],
    arc42Chapter: 3,
    crossRefs: [
      { field: "requires", targetKind: "interface", cardinality: "many", relation: "requires" },
    ] satisfies CrossRefMeta[],
    authoringTips: [
      "Actors are *external* — they live outside the system boundary. Internal components are building-blocks.",
      "In the business context show *what* data flows (domain inputs/outputs), not technical protocols — those belong in interfaces.",
      "Keep the context overview lean; a diagram plus a table of actors is usually enough (arc42 Tips 3-2, 3-3).",
      "Every actor must declare at least one required interface.",
      "H022: every root building-block must be reachable from at least one actor via the interface graph. For infrastructure-only blocks (CI pipelines, operators, monitoring agents) that no end-user touches, add an explicit actor here — e.g. actor-operator or actor-ci — with a `requires` field pointing to an interface that block provides.",
    ],
  });

export const SolutionStrategySchema = z
  .object({
    id: z.string().min(1).meta({ description: "Unique identifier" }),
    title: z.string().min(1).meta({ description: "Short name for the strategy" }),
    addresses: splitListSchema.meta({
      description: "Comma-separated IDs of quality-goals this strategy addresses",
    }),
  })
  .meta({
    description: "A high-level architectural strategy that addresses one or more quality goals.",
    idPrefixes: ["strategy"],
    arc42Chapter: 4,
    crossRefs: [
      {
        field: "addresses",
        targetKind: "quality-goal",
        cardinality: "many",
        relation: "addresses",
      },
    ] satisfies CrossRefMeta[],
    authoringTips: [
      "Keep it compact — a short list of keywords or a table mapping quality goals → solution approaches is ideal (arc42 Tip 4-1, 4-2).",
      "Justify *why* this approach was chosen, referencing the quality goals and constraints it satisfies.",
      "This section summarises the most fundamental decisions; details live in building-blocks, concepts, and ADRs.",
      "Link to the quality-goals you address via the addresses field to make the reasoning explicit.",
    ],
  });

export const BuildingBlockSchema = z
  .object({
    id: z.string().min(1).meta({ description: "Unique identifier (used in cross-references)" }),
    title: z.string().min(1).meta({ description: "Human-readable name" }),
    technology: z
      .string()
      .optional()
      .meta({ description: "Implementation technology (e.g. Node.js / PostgreSQL)" }),
    parent: z
      .string()
      .optional()
      .meta({ description: "ID of the parent building-block (for decomposition hierarchy)" }),
    path: z
      .string()
      .optional()
      .meta({ description: "Path to the implementation file or directory" }),
    implements: splitListSchema.meta({
      description: "Comma-separated concept IDs this block implements",
    }),
    requires: splitListSchema.meta({
      description: "Comma-separated IDs of interfaces this building block requires",
    }),
    realizes: splitListSchema.meta({
      description:
        "Comma-separated IDs of interfaces another building block provides and this one implements, e.g. a part of the provider or an adapter; several blocks may realize the same interface",
    }),
  })
  .meta({
    description: "An independently deployable software component or group of components.",
    idPrefixes: ["bb"],
    arc42Chapter: 5,
    crossRefs: [
      { field: "parent", targetKind: "building-block", cardinality: "one", relation: "parent" },
      { field: "implements", targetKind: "concept", cardinality: "many", relation: "implements" },
      { field: "requires", targetKind: "interface", cardinality: "many", relation: "requires" },
      { field: "realizes", targetKind: "interface", cardinality: "many", relation: "realizes" },
    ] satisfies CrossRefMeta[],
    authoringTips: [
      "The building block view is mandatory — always document at least level 1 (the top-level decomposition) as your starting point (arc42 Tip 5-3).",
      "Document the *responsibility* of every important black box — what it does, not how it does it (arc42 Tip 5-5).",
      "Organise building blocks hierarchically using parent to model decomposition across levels (arc42 Tip 5-2).",
      "Link to concepts via implements to make cross-cutting concerns traceable across the codebase (arc42 Tip 8-11).",
      "Use requires for interfaces the block uses, and realizes for interfaces it implements on behalf of their provider: the provider owns the contract, a part or an adapter realizes it. In a building-block diagram, draw a realization as a dotted edge from the realizing block to the provider (`bb-part -.->|if-x| bb-whole`); inside the provider's own subgraph the edge may be left out.",
      "H004: a building-block not referenced by any interface triggers this hint — either add an interface with this block as `provider`, or verify the block is not dead code.",
      "H022: root blocks (no `parent`) must be reachable from at least one actor via the interface graph. If no actor uses this block's interfaces, add an actor in chapter 3 that requires one of its interfaces.",
    ],
  });

export const InterfaceSchema = z
  .object({
    id: z.string().min(1).meta({ description: "Unique identifier" }),
    title: z.string().min(1).meta({ description: "Short name for the interface" }),
    provider: z.string().min(1).meta({
      description: "ID of the building block that provides this interface",
    }),
    protocol: z
      .string()
      .optional()
      .meta({ description: "Communication protocol (e.g. REST, gRPC, AMQP)" }),
    path: z
      .string()
      .optional()
      .meta({ description: "Path to the implementation file or directory" }),
  })
  .meta({
    description: "A defined interface provided by one building block and required by consumers.",
    idPrefixes: ["if"],
    arc42Chapter: 5,
    crossRefs: [
      {
        field: "provider",
        targetKind: "building-block",
        cardinality: "one",
        // The provider provides the interface: provider → interface.
        relation: "provides",
        direction: "reverse",
      },
    ] satisfies CrossRefMeta[],
    authoringTips: [
      "provider must reference the building block that owns and provides this interface.",
      "Document the protocol to describe the technical contract; unit tests and runtime scenarios are also valid interface specifications (arc42 Tips 5-21, 5-22, 5-23).",
      "Keep interface descriptions focused on the external contract — implementation details belong inside the building block.",
      "Business context shows data flows; the technical interface documents the protocol/channel.",
      "H011: every interface should appear in at least one runtime-scenario's `involves` list (chapter 6). Interfaces with no scenario coverage trigger this hint — add a scenario in ch.6, or suppress with `:::ignore H011 <reason> :::` inside the interface's fenced block.",
      "H020: if two interfaces share the same implementation path, that triggers this hint — verify each represents a genuinely distinct contract, or suppress with `:::ignore H020 <reason> :::` inside the second interface's fenced block.",
    ],
  });

export const RuntimeScenarioSchema = z
  .object({
    id: z.string().min(1).meta({ description: "Unique identifier" }),
    title: z.string().min(1).meta({ description: "Short name for the scenario" }),
    involves: splitListSchema.meta({
      description: "Comma-separated building-block IDs participating in this scenario",
    }),
    trigger: z
      .string()
      .optional()
      .meta({ freeText: true, description: "What initiates this scenario" }),
  })
  .meta({
    description:
      "A concrete sequence of interactions that demonstrates a quality goal or use case at runtime.",
    idPrefixes: ["rs", "scenario"],
    arc42Chapter: 6,
    crossRefs: [
      {
        field: "involves",
        targetKind: "building-block",
        cardinality: "many",
        relation: "involves",
      },
    ] satisfies CrossRefMeta[],
    authoringTips: [
      "Document only a few representative scenarios — focus on architecturally significant interactions, error paths, and critical external interfaces (arc42 Tip 6-2).",
      "Map every activity in the scenario to a concrete building-block via involves (arc42 Tip 6-1).",
      "Schematic scenarios are preferred over exhaustive step-by-step traces — show the key interactions, not every message (arc42 Tip 6-3).",
      "Pair with a sequence diagram (:::diagram) to make the flow visual.",
      "W011: always set `involves` — list every building-block that participates. Omitting it triggers this warning.",
      "H011: an interface is 'covered' when its provider building-block ID — and its consumer's ID, unless the consumer is an actor — both appear in this scenario's `involves` list. Add both endpoints to `involves` to resolve H011 for building-block-to-building-block interfaces; for actor-consumed interfaces the provider alone suffices.",
    ],
  });

export const DeploymentNodeSchema = z
  .object({
    id: z.string().min(1).meta({ description: "Unique identifier" }),
    title: z.string().min(1).meta({ description: "Name of the deployment node" }),
    type: z
      .enum(["server", "container", "device", "cloud-region", "environment"])
      .optional()
      .meta({ description: "Infrastructure category" }),
    hosts: splitListSchema.meta({
      description: "Comma-separated building-block IDs deployed on this node",
    }),
    parent: z
      .string()
      .optional()
      .meta({ description: "ID of the parent deployment-node (for nesting)" }),
  })
  .meta({
    description:
      "An infrastructure node in the deployment view (server, container, cloud region, etc.).",
    idPrefixes: ["dn", "node", "env"],
    arc42Chapter: 7,
    crossRefs: [
      { field: "parent", targetKind: "deployment-node", cardinality: "one", relation: "parent" },
      { field: "hosts", targetKind: "building-block", cardinality: "many", relation: "hosts" },
    ] satisfies CrossRefMeta[],
    authoringTips: [
      "Document the mapping of software building-blocks to infrastructure explicitly via hosts — this is the primary purpose of the deployment view (arc42 Tips 7-5, 7-6).",
      "Organise deployment nodes hierarchically using parent (e.g. container inside cloud-region inside environment) (arc42 Tip 7-4).",
      "Document all relevant environments — at minimum development, test, and production (arc42 Tip 7-3).",
      "Focus on the software–infrastructure mapping; leave hardware-level details to infrastructure specialists.",
    ],
  });

export const ConceptSchema = z
  .object({
    id: z
      .string()
      .min(1)
      .meta({ description: "Unique identifier (used in building-block.implements)" }),
    title: z.string().min(1).meta({ description: "Name of the concept" }),
    category: z
      .string()
      .optional()
      .meta({ description: "Free-text grouping (e.g. security, observability)" }),
  })
  .meta({
    description:
      "A cross-cutting architectural concept or pattern applied across multiple building blocks.",
    idPrefixes: ["concept"],
    arc42Chapter: 8,
    crossRefs: [] satisfies CrossRefMeta[],
    authoringTips: [
      "Focus on the concepts that establish *conceptual integrity* — recurring patterns, standards, or rules that must be applied consistently across building blocks (arc42 Tip 8-1).",
      "Explain *how* the concept works, not just that it exists — include enough detail for implementors to apply it correctly (arc42 Tip 8-4).",
      "Restrict to the most important topics; attempting to cover everything leads to bloated, unread documentation (arc42 Tip 8-3).",
      "Hyperlink between building-blocks and the concepts they implement to keep the model navigable (arc42 Tip 8-11).",
    ],
  });

export const DecisionSchema = z
  .object({
    id: z.string().min(1).meta({ description: "Unique identifier" }),
    title: z.string().min(1).meta({ description: "Short name for the decision" }),
    status: z
      .enum(["proposed", "accepted", "deprecated", "superseded"])
      .meta({ description: "Lifecycle state of the decision" }),
    date: z
      .string()
      .optional()
      .meta({ description: "Date the decision was made (ISO 8601 recommended)" }),
    addresses: splitListSchema.meta({
      description:
        "Comma-separated IDs of quality-goals, constraints, or risks this decision addresses",
    }),
    supersedes: z
      .string()
      .optional()
      .meta({ description: "ID of the decision this one replaces (put on the new decision)" }),
  })
  .meta({
    description:
      "An Architecture Decision Record (ADR) documenting a significant architectural choice.",
    idPrefixes: ["dec"],
    arc42Chapter: 9,
    crossRefs: [
      {
        field: "addresses",
        targetKind: "quality-goal, constraint, or risk",
        cardinality: "many",
        relation: "addresses",
      },
      { field: "supersedes", targetKind: "decision", cardinality: "one", relation: "supersedes" },
    ] satisfies CrossRefMeta[],
    authoringTips: [
      "Document only architecturally significant decisions — ones that affect structure, quality, dependencies, interfaces, or construction techniques (arc42 Tip 9-1).",
      "Always include the rationale: *why* was this chosen? Document the criteria and any rejected alternatives (arc42 Tips 9-2, 9-3, 9-6).",
      "Use the Nygard ADR format: title, status, context, decision, consequences (arc42 Tip 9-5).",
      "When superseding a decision, set status: superseded on the old one and add supersedes: <old-id> on the new one.",
    ],
  });

export const RiskSchema = z
  .object({
    id: z.string().min(1).meta({ description: "Unique identifier" }),
    title: z.string().min(1).meta({ description: "Short name for the risk" }),
    severity: z.enum(["high", "medium", "low"]).meta({ description: "How critical this risk is" }),
    mitigation: z.string().optional().meta({
      freeText: true,
      description: "What is being done or could be done to reduce this risk",
    }),
  })
  .meta({
    description: "An architectural risk or item of technical debt with a severity assessment.",
    idPrefixes: ["risk"],
    arc42Chapter: 11,
    crossRefs: [] satisfies CrossRefMeta[],
    authoringTips: [
      "Order risks by priority — management stakeholders use this section for risk analysis and mitigation planning (arc42 section 11).",
      "Always include a mitigation plan or at least a suggested measure; an unmitigated high-severity risk needs immediate attention.",
      "Search for risks with different stakeholders — technical and organizational risks are equally important (arc42 Tips 11-1, 11-4).",
      "Analyse external interfaces specifically for risks — they are a common source of technical debt (arc42 Tip 11-2).",
    ],
  });

export const GlossaryTermSchema = z
  .object({
    id: z.string().min(1).meta({ description: "Unique identifier" }),
    title: z.string().min(1).meta({ description: "The term being defined" }),
    definition: z
      .string()
      .min(1)
      .meta({ freeText: true, description: "Clear, unambiguous definition of the term" }),
  })
  .meta({
    description: "A defined term in the architecture glossary.",
    idPrefixes: ["term"],
    arc42Chapter: 12,
    crossRefs: [] satisfies CrossRefMeta[],
    authoringTips: [
      "Define every domain or technical term whose meaning is specific to this system — the goal is identical understanding across all stakeholders (arc42 section 12).",
      "Keep definitions compact and unambiguous; avoid circular definitions.",
      "Avoid trivia — only terms that could be misunderstood or that carry a project-specific meaning belong here (arc42 Tip 12-5).",
      "If you work in a multi-language environment, include translations (arc42 Tip 12-4).",
    ],
  });

// ---------------------------------------------------------------------------
// Schema map — keyed by BlockType for use in builder and explain
// ---------------------------------------------------------------------------

export const ELEMENT_SCHEMAS = {
  "quality-goal": QualityGoalSchema,
  "quality-scenario": QualityScenarioSchema,
  actor: ActorSchema,
  "solution-strategy": SolutionStrategySchema,
  "building-block": BuildingBlockSchema,
  interface: InterfaceSchema,
  "runtime-scenario": RuntimeScenarioSchema,
  "deployment-node": DeploymentNodeSchema,
  concept: ConceptSchema,
  decision: DecisionSchema,
  constraint: ConstraintSchema,
  risk: RiskSchema,
  "glossary-term": GlossaryTermSchema,
} as const satisfies Record<BlockType, z.ZodType>;

// ---------------------------------------------------------------------------
// Diagram metadata schemas
// ---------------------------------------------------------------------------

/** Shared required fields for all :::diagram blocks. */
const diagramBaseSchema = {
  id: z.string().min(1).meta({ description: "Unique diagram identifier" }),
  notation: z.string().optional().meta({
    description:
      "Notation variant. Allowed values: mermaid, mermaid-class, mermaid-architecture, mermaid-sequence",
  }),
  aliases: z.string().optional().meta({
    description:
      "Comma-separated safe-id=model-id pairs. Use when a Mermaid participant id cannot match the model id directly (e.g. hyphens are invalid in some Mermaid contexts). Example: aliases: bb_api=bb-api, ext_user=actor-user",
  }),
};

/** Shared roots field — optional comma-separated list of scoping ids. */
const diagramRootsField = splitListSchema.meta({
  description:
    "Optional comma-separated list of model ids to scope the view to a subset of elements",
});

export const DeploymentDiagramMetaSchema = z
  .object({
    ...diagramBaseSchema,
    notation: z.string().min(1).meta({ description: "Must be mermaid-architecture" }),
    roots: diagramRootsField,
  })
  .meta({
    description: "Visualises the deployment topology: nodes, services, and their connections.",
    crossRefs: [] satisfies CrossRefMeta[],
    authoringTips: [
      "The diagram body must start with the architecture-beta keyword (Mermaid architecture diagram syntax).",
      "Every service and group id in the diagram must match a deployment-node or building-block id in the model.",
      "Use aliases when a Mermaid id cannot contain hyphens: aliases: safe_id=model-id",
      "Use roots to restrict the view to a subtree of your deployment model.",
    ],
  });

export const SequenceDiagramMetaSchema = z
  .object({
    ...diagramBaseSchema,
    notation: z.string().min(1).meta({ description: "Must be mermaid-sequence" }),
    scenario: z
      .string()
      .min(1)
      .meta({ description: "ID of the runtime-scenario this diagram belongs to" }),
  })
  .meta({
    description:
      "Illustrates a runtime flow as a Mermaid sequence diagram. Must be linked to a runtime-scenario.",
    crossRefs: [
      {
        field: "scenario",
        targetKind: "runtime-scenario",
        cardinality: "one",
        relation: "illustrates",
      },
    ] satisfies CrossRefMeta[],
    authoringTips: [
      "The diagram body must start with the sequenceDiagram keyword.",
      "Use the participant keyword (not actor) to declare model elements. The Mermaid actor keyword marks participants as external and skips model-id validation — only use it for parties that truly have no model element.",
      "Participant ids must match building-block or actor ids in the model. If the model id contains hyphens (which Mermaid rejects in some positions), use aliases: safe_id=model-id to map them.",
      "All participants must be declared before they appear in messages.",
      "The scenario field must reference a runtime-scenario whose involves list includes all building-block participants in this diagram.",
    ],
  });

export const BuildingBlockDiagramMetaSchema = z
  .object({
    ...diagramBaseSchema,
    roots: diagramRootsField,
  })
  .meta({
    description:
      "Shows the static decomposition of building blocks and their interfaces using a Mermaid flowchart.",
    crossRefs: [] satisfies CrossRefMeta[],
    authoringTips: [
      "Use notation: mermaid (default flowchart) or notation: mermaid-class.",
      "Every hyphen-separated node id extracted from the diagram source must match a building-block or interface id in the model.",
      "Group child building blocks inside their parent using Mermaid subgraph.",
      "Open one building block per diagram: an overview, plus one drill-down per parent whose children matter (H018). Set roots to the opened block, e.g. roots: bb-tts.",
      "Never show a child without its parent (H017). Only a parent that encloses everything in a drill-down may be left out.",
      "Open a second parent only for children that are used from outside of it, so that access to its internals stays visible.",
      "Draw every relationship between shown building blocks in at least one diagram (H016).",
      "Label every edge with its interface id — unlabelled edges produce a warning (W022).",
    ],
  });

export const ContextDiagramMetaSchema = z
  .object({
    ...diagramBaseSchema,
    roots: diagramRootsField,
  })
  .meta({
    description:
      "Shows the system in its environment: actors, external systems, and the interfaces crossing the system boundary.",
    crossRefs: [] satisfies CrossRefMeta[],
    authoringTips: [
      "Use notation: mermaid (default flowchart).",
      "Every node id in the diagram must match an actor or building-block id in the model.",
      "Wrap the internal system in a Mermaid subgraph to draw the system boundary (required by W021).",
      "Draw edges from actors to the system boundary, not directly to internal building blocks (W028).",
      "Label every edge with the interface or data flow it represents (W023).",
    ],
  });

export const GenericDiagramMetaSchema = z.object({
  ...diagramBaseSchema,
  notation: z.string().min(1).meta({ description: "Notation identifier for this diagram" }),
});

export const DIAGRAM_SCHEMAS = {
  deployment: DeploymentDiagramMetaSchema,
  sequence: SequenceDiagramMetaSchema,
  "building-block": BuildingBlockDiagramMetaSchema,
  context: ContextDiagramMetaSchema,
  generic: GenericDiagramMetaSchema,
} as const;

// ---------------------------------------------------------------------------
// Schema introspection — derive FieldMeta[] from Zod shape + globalRegistry
// ---------------------------------------------------------------------------

export { deriveFields } from "@cli42/lib/schema";
export type { FieldMeta } from "@cli42/lib/schema";
