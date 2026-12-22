import { create } from "zustand";
import { commands, events } from "@/bindings";
import i18n from "@/i18n";
import { DEFAULT_APP_NAME, setBrandName } from "@/i18n/brand";

export const DEFAULT_ACCENT = "#659eff";
export const ACCENTS = [
  { id: "blue", color: DEFAULT_ACCENT },
  { id: "ice", color: "#86c5f5" },
  { id: "teal", color: "#3fbfae" },
  { id: "amber", color: "#eda63f" },
  { id: "silver", color: "#cfd2d9" },
] as const;

const STORAGE_KEY = "workspace.appearance";

interface Appearance {
  appName: string;
  accent: string;
}

export const useAppearance = create<Appearance>()(() => ({
  appName: DEFAULT_APP_NAME,
  accent: DEFAULT_ACCENT,
}));

const apply = ({ appName, accent }: Appearance) => {
  const root = document.documentElement.style;
  root.setProperty("--color-logo-primary", accent);
  root.setProperty("--color-background-ui", accent);
  document.title = appName;
  const renamed = useAppearance.getState().appName !== appName;
  setBrandName(appName);
  useAppearance.setState({ appName, accent });
  // Texts that name the app were already read under the old name.
  if (renamed) void i18n.changeLanguage(i18n.language);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ appName, accent }));
  } catch {
    // Only costs a flash of the defaults at the next launch.
  }
};

/** Applies the name and color: last known ones at once, then the saved ones. */
export const initAppearance = () => {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    if (stored?.appName && stored?.accent) apply(stored);
  } catch {
    // The settings below decide anyway.
  }
  void events.appearanceChanged.listen(({ payload }) =>
    apply({ appName: payload.app_name, accent: payload.accent_color }),
  );
  void commands.getAppSettings().then((result) => {
    if (result.status !== "ok") return;
    apply({
      appName: result.data.app_name ?? DEFAULT_APP_NAME,
      accent: result.data.accent_color ?? DEFAULT_ACCENT,
    });
  });
};
