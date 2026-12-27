import { describe, expect, test } from "vite-plus/test";
import { parseMarkdown } from "../src/parser/markdown-parser.ts";
import { buildWorkspace } from "../src/model/builder.ts";
import { buildIndex } from "../src/resolver/index.ts";
import { validate } from "../src/validator/index.ts";

/**
 * voice    provides if-audio-in, realized by its part mic and the external fake
 * ├── mic  realizes if-audio-in
 * fake     realizes if-audio-in
 */
const block = (id: string, fields = "") =>
  `:::building-block\nid: ${id}\ntitle: ${id}\n${fields}:::`;
const iface = (id: string, provider: string) =>
  `:::interface\nid: ${id}\ntitle: ${id}\nprovider: ${provider}\n:::`;
const ACTOR = `:::actor\nid: actor-user\ntitle: User\ntype: person\nrequires: if-audio-in\n:::`;

const VOICE = block("bb-voice");
const MIC = block("bb-mic", "parent: bb-voice\nrealizes: if-audio-in\n");
const FAKE = block("bb-fake", "realizes: if-audio-in\n");
const AUDIO_IN = iface("if-audio-in", "bb-voice");

function analyse(blocks: string[], diagram?: string) {
  const view = diagram
    ? `\n\n\`\`\`arc42\n:::diagram\nid: view\nview: building-block\nnotation: mermaid\n:::\n\`\`\`\n\n\`\`\`mermaid\nflowchart TB\n${diagram}\n\`\`\``
    : "";
  const content = `\`\`\`arc42\n${blocks.join("\n")}\n\`\`\`${view}`;
  const workspace = buildWorkspace([parseMarkdown("05-building-blocks.arc42.md", content)]);
  const index = buildIndex(workspace);
  const found = validate(workspace, index);
  return {
    index,
    messages: (code: string) => found.filter((d) => d.code === code).map((d) => d.message),
  };
}

const FRAME = `subgraph bb-voice["Voice"]\n  bb-mic["Mic"]\nend`;

describe("realizes", () => {
  test("several blocks may realize the same interface", () => {
    const { index, messages } = analyse([VOICE, MIC, FAKE, AUDIO_IN]);
    expect(index.realizationEdges).toEqual([
      { realizer: "bb-mic", provider: "bb-voice", interface: "if-audio-in" },
      { realizer: "bb-fake", provider: "bb-voice", interface: "if-audio-in" },
    ]);
    expect(index.interfaceEdges).toEqual([]);
    expect(index.edges).toContainEqual({ from: "bb-mic", to: "if-audio-in", relation: "realizes" });
    expect(messages("WG01")).toEqual([]);
  });

  test("E002 reports an unknown interface", () => {
    const { messages } = analyse([block("bb-mic", "realizes: if-gone\n")]);
    expect(messages("E002")).toHaveLength(1);
    expect(messages("E002")[0]).toContain("if-gone");
  });

  test("E015 rejects realizing an interface the block provides itself", () => {
    const { messages } = analyse([block("bb-voice", "realizes: if-audio-in\n"), AUDIO_IN]);
    expect(messages("E015")).toHaveLength(1);
    expect(messages("E015")[0]).toContain("realizes interface 'if-audio-in'");
  });

  test("connects a block for W002 and H004", () => {
    const { messages } = analyse([VOICE, MIC, FAKE, AUDIO_IN]);
    expect(messages("W002")).toEqual([]);
    expect(messages("H004")).toEqual([]);
  });

  test("H022 reaches a realizing block through the provider, but not the other way round", () => {
    const adapter = block("bb-fake", "realizes: if-audio-in\nrequires: if-lib\n");
    const blocks = [VOICE, adapter, block("bb-lib"), AUDIO_IN, iface("if-lib", "bb-lib")];
    expect(analyse([ACTOR, ...blocks]).messages("H022")).toEqual([]);

    const usesAdapter = ACTOR.replace("if-audio-in", "if-fake");
    const { messages } = analyse([usesAdapter, iface("if-fake", "bb-fake"), ...blocks]);
    expect(messages("H022")).toHaveLength(1);
    expect(messages("H022")[0]).toContain("'bb-voice'");
  });

  test("H011 does not count a realization as use", () => {
    expect(analyse([VOICE, MIC, AUDIO_IN]).messages("H011")).toEqual([]);
  });
});

describe("H016 — realizations", () => {
  test("needs no edge from a part to the block it belongs to", () => {
    expect(analyse([VOICE, MIC, AUDIO_IN], FRAME).messages("H016")).toEqual([]);
  });

  test("asks for a dotted edge from a block outside the provider", () => {
    const blocks = [VOICE, FAKE, AUDIO_IN];
    const messages = analyse(blocks, `bb-voice\nbb-fake`).messages("H016");
    expect(messages).toHaveLength(1);
    expect(messages[0]).toContain(`realizes interface 'if-audio-in'`);
    expect(messages[0]).toContain(`bb-fake -.->|"if-audio-in"| bb-voice`);
    expect(analyse(blocks, `bb-fake -.->|"if-audio-in"| bb-voice`).messages("H016")).toEqual([]);
  });

  test("reports a block that requires and realizes the same interface once", () => {
    const both = block("bb-fake", "requires: if-audio-in\nrealizes: if-audio-in\n");
    const messages = analyse([VOICE, both, AUDIO_IN], `bb-voice\nbb-fake`).messages("H016");
    expect(messages).toHaveLength(1);
    expect(messages[0]).toContain("requires interface");
  });
});

describe("W022 — realizations", () => {
  const w022 = (edge: string, blocks = [VOICE, MIC, AUDIO_IN]) =>
    analyse(blocks, `${FRAME}\n${edge}`).messages("W022");

  test("accepts a dotted edge with the interface id", () => {
    expect(w022(`bb-mic -.->|"if-audio-in"| bb-voice`)).toEqual([]);
  });

  test.each([
    ["solid", `bb-mic -->|"if-audio-in"| bb-voice`, "draw it dotted"],
    ["without label", `bb-mic -.-> bb-voice`, "should use interface id 'if-audio-in'"],
    ["reversed", `bb-voice -.->|"if-audio-in"| bb-mic`, "wrong direction"],
  ])("reports an edge that is %s", (_case, edge, expected) => {
    const messages = w022(edge);
    expect(messages).toHaveLength(1);
    expect(messages[0]).toContain(expected);
  });

  test("still accepts any line style for a requirement", () => {
    const user = block("bb-mic", "parent: bb-voice\nrequires: if-audio-in\n");
    for (const link of ["-->", "-.->"]) {
      expect(w022(`bb-mic ${link}|"if-audio-in"| bb-voice`, [VOICE, user, AUDIO_IN])).toEqual([]);
    }
  });
});
