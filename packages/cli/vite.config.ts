import { defineConfig } from "vite-plus";

export default defineConfig({
  pack: {
    entry: "src/cli.ts",
    dts: false,
    // Only clean the CLI bundle and its chunks; dist/web/ is populated by
    // build:web and must survive the clean step so serve can find the SPA assets.
    clean: ["dist/*.mjs"],
    deps: {
      // Bundle everything, Mermaid included: it comes with @cli42/lib and is
      // loaded from its own chunks only when there are diagrams to check.
      onlyBundle: false,
      alwaysBundle: ["@arc42/core", "@arc42/web", "@arc42/workspace-fs", "@cli42/lib"],
    },
    inputOptions: {
      // An import the bundler cannot resolve stays external and breaks the published CLI at
      // runtime (e.g. a core subpath export without a built file). Fail the build instead.
      onLog(level, log, handler) {
        if (log.code === "UNRESOLVED_IMPORT") handler("error", log);
        else handler(level, log);
      },
    },
    copy: [
      // Copy SPA assets from packages/web/dist/ into dist/web/.
      // The glob matches individual files; flatten: false preserves the
      // assets/ subdirectory alongside index.html.
      {
        from: "../../packages/web/dist/index.html",
        to: "dist/web",
        flatten: true,
      },
      {
        from: "../../packages/web/dist/assets/*",
        to: "dist/web/assets",
        flatten: true,
      },
      {
        from: "../../packages/web/dist-single/index.html",
        to: "dist/web-single",
        flatten: true,
      },
    ],
  },
  lint: {
    options: {
      typeAware: false,
      typeCheck: false,
    },
  },
  fmt: {},
});
