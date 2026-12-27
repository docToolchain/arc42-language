import { expect, test, describe } from "vite-plus/test";
import { parseMarkdown } from "../src/parser/markdown-parser.ts";
import { buildWorkspace } from "../src/model/builder.ts";
import { buildIndex } from "../src/resolver/index.ts";
import { validate } from "../src/validator/index.ts";
import { extractMermaidEdges, modelSource } from "../src/validator/mermaid-utils.ts";

/**
 * app
 * ├── session   requires if-voice, if-tts-admin
 * ├── voice     provides if-voice, if-tts
 * ├── store
 * └── tts       requires if-tts
 *     ├── piper    requires if-tts
 *     └── remote   requires if-tts, provides if-tts-admin
 */
const block = (id: string, parent: string, requires = "") =>
  `:::building-block\nid: ${id}\ntitle: ${id}\n${parent && `parent: ${parent}\n`}${requires && `requires: ${requires}\n`}:::`;
const iface = (id: string, provider: string) =>
  `:::interface\nid: ${id}\ntitle: ${id}\nprovider: ${provider}\n:::`;

const MODEL = [
  block("bb-app", ""),
  block("bb-session", "bb-app", "if-voice, if-tts-admin"),
  block("bb-voice", "bb-app"),
  block("bb-store", "bb-app"),
  block("bb-tts", "bb-app", "if-tts"),
  block("bb-tts-piper", "bb-tts", "if-tts"),
  block("bb-tts-remote", "bb-tts", "if-tts"),
  iface("if-voice", "bb-voice"),
  iface("if-tts", "bb-voice"),
  iface("if-tts-admin", "bb-tts-remote"),
].join("\n");

function diagnose(sources: string[], fields = "") {
  const diagrams = sources.map(
    (source, i) =>
      `\`\`\`arc42\n:::diagram\nid: view-${i}\nview: building-block\nnotation: mermaid\n${fields}:::\n\`\`\`\n\n\`\`\`mermaid\n${source}\n\`\`\``,
  );
  const content = `\`\`\`arc42\n${MODEL}\n\`\`\`\n\n${diagrams.join("\n\n")}`;
  const ws = buildWorkspace([parseMarkdown("05-building-blocks.arc42.md", content)]);
  const found = validate(ws, buildIndex(ws));
  return (code: string) => found.filter((d) => d.code === code).map((d) => d.message);
}

const DRILL_DOWN = `flowchart LR
    subgraph bb-tts["TTS"]
        bb-tts-piper["Piper"]
        bb-tts-remote["Remote"]
    end
    bb-voice["Voice"]
    bb-tts-piper -->|"if-tts"| bb-voice
    bb-tts-remote -->|"if-tts"| bb-voice`;

const OVERVIEW = `flowchart LR
    subgraph bb-app["App"]
        bb-session["Session"]
        bb-voice["Voice"]
        bb-store["Store"]
        bb-tts["TTS"]
    end
    bb-session -->|"if-voice"| bb-voice
    bb-tts -->|"if-tts"| bb-voice`;

const NESTED = `flowchart LR
    subgraph bb-app["App"]
        bb-session["Session"]
        bb-voice["Voice"]
        bb-store["Store"]
        subgraph bb-tts["TTS"]
            bb-tts-piper["Piper"]
            bb-tts-remote["Remote"]
        end
    end
    bb-session -->|"if-voice"| bb-voice
    bb-tts-piper -->|"if-tts"| bb-voice
    bb-tts-remote -->|"if-tts"| bb-voice`;

const INTERNALS_USED = `flowchart LR
    subgraph bb-app["App"]
        bb-session["Session"]
        bb-voice["Voice"]
        bb-store["Store"]
        subgraph bb-tts["TTS"]
            bb-tts-remote["Remote"]
        end
    end
    bb-session -->|"if-voice"| bb-voice
    bb-session -->|"if-tts-admin"| bb-tts-remote`;

/** The same source with underscore ids, and the aliases that map them back. */
function aliased(source: string): [string, string] {
  const ids = [...MODEL.matchAll(/^id: (bb-.*)$/gm)].map((m) => m[1]!);
  const safe = source.replace(/bb-[\w-]+/g, (id) => id.replaceAll("-", "_"));
  return [safe, `aliases: ${ids.map((id) => `${id.replaceAll("-", "_")}=${id}`).join(", ")}\n`];
}

describe("H017 — child without its parent", () => {
  test("a drill-down needs no frame that encloses everything", () => {
    expect(diagnose([DRILL_DOWN])("H017")).toEqual([]);
  });

  test("a child used from another block needs its parent", () => {
    const messages = diagnose([
      `flowchart LR
    subgraph bb-app["App"]
        bb-session["Session"]
        bb-tts-remote["Remote"]
    end
    bb-session -->|"if-tts-admin"| bb-tts-remote`,
    ])("H017");
    expect(messages).toHaveLength(1);
    expect(messages[0]).toContain("'bb-tts-remote' (bb-tts-remote) is shown without its parent");
  });

  test("siblings without any opened block need their parent", () => {
    const messages = diagnose([
      `flowchart LR\n    bb-tts-piper["Piper"]\n    bb-tts-remote["Remote"]`,
    ])("H017");
    expect(messages).toHaveLength(2);
  });
});

describe("H018 — more than one opened parent", () => {
  test("an overview with closed blocks and a drill-down with neighbours pass", () => {
    const found = diagnose([OVERVIEW, DRILL_DOWN]);
    expect(found("H018")).toEqual([]);
    expect(found("H017")).toEqual([]);
  });

  test("fires for a second parent whose children only use something outside", () => {
    expect(diagnose([NESTED])("H018")).toHaveLength(1);
    expect(diagnose([NESTED], "roots: bb-app\n")("H018")).toHaveLength(1);
  });

  test("a second parent may be open for a child that is used from outside", () => {
    expect(diagnose([INTERNALS_USED])("H018")).toEqual([]);
    expect(diagnose([INTERNALS_USED], "roots: bb-app\n")("H018")).toEqual([]);
  });

  test("a child that is not used from outside does not belong into that frame", () => {
    const source = INTERNALS_USED.replace(
      `bb-tts-remote["Remote"]`,
      `bb-tts-remote["Remote"]\n            bb-tts-piper["Piper"]`,
    );
    expect(diagnose([source], "roots: bb-app\n")("H018")).toHaveLength(1);
  });

  test("a drill-down may draw the enclosing parent, with connected neighbours only", () => {
    const framed = (extra: string) =>
      `flowchart LR\n    subgraph bb-app["App"]\n${extra}${DRILL_DOWN.replace("flowchart LR\n", "")}\n    end`;
    expect(diagnose([framed("")], "roots: bb-tts\n")("H018")).toEqual([]);
    expect(
      diagnose([framed(`        bb-store["Store"]\n`)], "roots: bb-tts\n")("H018"),
    ).toHaveLength(1);
  });
});

describe("H016 — relationship that no diagram draws", () => {
  test("fires per consumer, even if the interface id is on another edge", () => {
    const withoutRemote = DRILL_DOWN.replace(/\n.*bb-tts-remote -->.*$/m, "");
    const messages = diagnose([OVERVIEW, INTERNALS_USED, withoutRemote])("H016");
    expect(messages).toHaveLength(1);
    expect(messages[0]).toContain(`bb-tts-remote -->|"if-tts"| bb-voice`);
  });

  test("reports access to internals that the diagrams hide", () => {
    const messages = diagnose([OVERVIEW, DRILL_DOWN])("H016");
    expect(messages).toHaveLength(1);
    expect(messages[0]).toContain(`bb-session -->|"if-tts-admin"| bb-tts-remote`);
  });

  test("is satisfied by the union of all diagrams", () => {
    expect(diagnose([OVERVIEW, DRILL_DOWN, INTERNALS_USED])("H016")).toEqual([]);
  });

  test("accepts the interface id in a class diagram, whose edges are not extracted", () => {
    const source = `classDiagram\n    class bb-tts\n    class bb-voice\n    bb-tts --> bb-voice : if-tts`;
    expect(diagnose([source])("H016")).toEqual([]);
  });
});

describe("aliases", () => {
  test("every hierarchy rule sees through aliases", () => {
    const flat = NESTED.replace(`subgraph bb-tts["TTS"]`, `bb-tts["TTS"]`).replace(
      "        end\n",
      "",
    );
    const noParent = NESTED.replace(`subgraph bb-tts["TTS"]`, "subgraph other");
    for (const [source, codes] of [
      [NESTED, ["H018"]],
      [flat, ["H018", "H019"]],
      [noParent, ["H015", "H017"]],
    ] as const) {
      const [safe, fields] = aliased(source);
      const found = diagnose([safe], fields);
      const plain = diagnose([source]);
      for (const code of ["H015", "H016", "H017", "H018", "H019", "W022"]) {
        expect(found(code), code).toEqual(plain(code));
      }
      for (const code of codes) expect(found(code), code).not.toEqual([]);
    }
  });

  test("E013 reports an alias of an unknown block", () => {
    const messages = diagnose(
      [`flowchart LR\n    bb_gone["Gone"]`],
      "aliases: bb_gone=bb-gone\n",
    )("E013");
    expect(messages).toHaveLength(1);
    expect(messages[0]).toContain("'bb-gone'");
  });

  test("labels stay as written, ids are replaced as whole tokens", () => {
    const source = `api["api of api"] -->|if-x| api_db[api]`;
    expect(modelSource({ source, aliases: "api=bb-api" })).toBe(
      `bb-api["api of api"] -->|if-x| api_db[api]`,
    );
  });
});

describe("extractMermaidEdges", () => {
  const edge = (label?: string, dotted = false) => [{ from: "bb-a", to: "bb-b", label, dotted }];

  test.each([
    [`bb-a --> bb-b`, edge()],
    [`bb-a-->bb-b`, edge()],
    [`bb-a -->|"if-x"| bb-b`, edge("if-x")],
    [`bb-a -->|if-x| bb-b`, edge("if-x")],
    [`bb-a -- if-x --> bb-b`, edge("if-x")],
    [`bb-a -- "if-x" --> bb-b`, edge("if-x")],
    [`bb-a -.->|if-x| bb-b`, edge("if-x", true)],
    [`bb-a -. if-x .-> bb-b`, edge("if-x", true)],
    [`bb-a ==>|if-x| bb-b`, edge("if-x")],
    [`bb-a["A (1)"] -->|if-x| bb-b(["B"]):::cls;`, edge("if-x")],
    [`bb-a --- bb-b`, []],
    [`%% bb-a --> bb-b`, []],
    [`subgraph bb-a["A --> B"]`, []],
  ])("%s", (source, expected) => {
    expect(extractMermaidEdges(source)).toEqual(expected);
  });

  test("chains and node lists", () => {
    const pairs = (source: string) => extractMermaidEdges(source).map((e) => `${e.from}>${e.to}`);
    expect(pairs("a --> b --- c --> d")).toEqual(["a>b", "c>d"]);
    expect(pairs("a & b --> c & d")).toEqual(["a>c", "a>d", "b>c", "b>d"]);
  });
});
