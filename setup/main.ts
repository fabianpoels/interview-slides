import { defineAppSetup } from "@slidev/types";
// @ts-expect-error - no types for internal mermaid ESM path, required for Slidev icon pack registration
import mermaid from "mermaid/dist/mermaid.esm.mjs";
import { icons } from "@iconify-json/mdi";

mermaid.registerIconPacks([
  {
    name: icons.prefix,
    icons,
  },
]);

export default defineAppSetup(() => {});
