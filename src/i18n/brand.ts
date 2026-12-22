import type { PostProcessorModule } from "i18next";

export const DEFAULT_APP_NAME = "T Speech";

// Upstream's texts say "Handy". Swapping the name as texts are read keeps
// every locale file as upstream has it, so updates still merge.
let appName = DEFAULT_APP_NAME;
export const setBrandName = (name: string) => {
  appName = name || DEFAULT_APP_NAME;
};

// Credits name the real project.
const KEEPS_NAME = /(^|\.)(acknowledgments|credit)\b/;

export const brandPostProcessor: PostProcessorModule = {
  type: "postProcessor",
  name: "brand",
  process: (value: string, key: string | string[]) => {
    if (typeof value !== "string" || !value.includes("Handy")) return value;
    if ([key].flat().some((k) => KEEPS_NAME.test(k))) return value;
    return value.replace(/\bHandy\b/g, () => appName);
  },
};
