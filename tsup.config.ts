import { defineConfig } from "tsup";

export default defineConfig([
  {
    entry: {
      index: "src/index.ts",
      shaders: "src/shaders.ts",
      web: "src/web.ts",
    },
    format: ["esm", "cjs"],
    dts: true,
    clean: true,
    minify: true,
    treeshake: true,
    target: "es2022",
  },
  {
    entry: { cli: "src/cli.ts" },
    format: ["esm"],
    dts: false,
    clean: false,
    minify: true,
    treeshake: true,
    target: "es2022",
    banner: { js: "#!/usr/bin/env node" },
  },
]);
