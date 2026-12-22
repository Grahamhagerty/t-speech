import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import type { PanelSide } from "@/bindings";
import { Dropdown, SettingContainer, ToggleSwitch } from "@/components/ui";
import { useSettings } from "@/hooks/useSettings";
import { ACCENTS, useAppearance } from "./appearance";
import { MAX_NAME, useRename } from "./Brand";

export const AppNameSetting: React.FC = () => {
  const { t } = useTranslation();
  const appName = useAppearance((s) => s.appName);
  const rename = useRename();
  // Null until edited, so a change made elsewhere shows up here.
  const [draft, setDraft] = useState<string | null>(null);

  const commit = async () => {
    if (draft === null) return;
    if (draft !== appName) await rename(draft);
    setDraft(null);
  };

  return (
    <SettingContainer
      title={t("workspace.name.label")}
      description={t("workspace.name.description")}
      grouped
    >
      <input
        value={draft ?? appName}
        maxLength={MAX_NAME}
        aria-label={t("workspace.name.label")}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => void commit()}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
        }}
        className="ws-field !w-[200px]"
      />
    </SettingContainer>
  );
};

export const AccentSetting: React.FC = () => {
  const { t } = useTranslation();
  const accent = useAppearance((s) => s.accent);
  const { updateSetting } = useSettings();
  return (
    <SettingContainer
      title={t("workspace.accent.title")}
      description={t("workspace.accent.description")}
      grouped
    >
      <div className="flex gap-1">
        {ACCENTS.map(({ id, color }) => (
          <button
            key={id}
            type="button"
            title={t(`workspace.accent.${id}`)}
            aria-label={t(`workspace.accent.${id}`)}
            aria-pressed={accent === color}
            onClick={() => void updateSetting("accent_color", color)}
            className="ws-icon border-2 border-transparent p-1 aria-pressed:border-text !rounded-full"
          >
            <span
              className="block size-full rounded-full"
              style={{ background: color }}
            />
          </button>
        ))}
      </div>
    </SettingContainer>
  );
};

export const PanelSideSetting: React.FC = () => {
  const { t } = useTranslation();
  const { getSetting, updateSetting } = useSettings();
  return (
    <SettingContainer
      title={t("workspace.panelSide.title")}
      description={t("workspace.panelSide.description")}
      grouped
    >
      <Dropdown
        selectedValue={getSetting("panel_side") ?? "right"}
        options={[
          { value: "right", label: t("workspace.panelSide.right") },
          { value: "left", label: t("workspace.panelSide.left") },
        ]}
        onSelect={(side) => void updateSetting("panel_side", side as PanelSide)}
      />
    </SettingContainer>
  );
};

export const PanelOnTopSetting: React.FC = () => {
  const { t } = useTranslation();
  const { getSetting, updateSetting } = useSettings();
  return (
    <ToggleSwitch
      label={t("workspace.panelOnTop.title")}
      description={t("workspace.panelOnTop.description")}
      checked={getSetting("panel_on_top") ?? true}
      onChange={(enabled) => void updateSetting("panel_on_top", enabled)}
      grouped
    />
  );
};
