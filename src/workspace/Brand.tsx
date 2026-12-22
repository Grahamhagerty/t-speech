import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { commands } from "@/bindings";
import HandyHand from "@/components/icons/HandyHand";
import { Dialog } from "@/components/ui";
import { useSettings } from "@/hooks/useSettings";
import { useAppearance } from "./appearance";
import { useViewStore } from "./viewStore";

const NAMES = ["T Speech", "Aside", "Offhand", "Saywell"];
export const MAX_NAME = 22;

/** The app's name; click it to change it. */
export const Brand: React.FC<{ className?: string }> = ({ className = "" }) => {
  const { t } = useTranslation();
  const appName = useAppearance((s) => s.appName);
  const setRenaming = useViewStore((s) => s.setRenaming);
  return (
    <button
      type="button"
      onClick={() => setRenaming(true)}
      title={t("workspace.name.change")}
      className={`flex min-w-0 cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-[17px] font-semibold tracking-tight hover:bg-raised ${className}`}
    >
      <HandyHand width={44} height={17} className="shrink-0" />
      <span className="truncate">{appName}</span>
    </button>
  );
};

export const useRename = () => {
  const { refreshSettings } = useSettings();
  return async (name: string) => {
    const result = await commands.changeAppNameSetting(name);
    if (result.status === "error") {
      console.error("Failed to rename the app:", result.error);
    }
    await refreshSettings();
  };
};

export const RenameDialog: React.FC = () => {
  const { t } = useTranslation();
  const appName = useAppearance((s) => s.appName);
  const open = useViewStore((s) => s.renaming);
  const setOpen = useViewStore((s) => s.setRenaming);
  const rename = useRename();
  const [name, setName] = useState(appName);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) setName(appName);
  }, [open, appName]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    await rename(name);
    setOpen(false);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      title={t("workspace.name.title")}
      closeLabel={t("common.close")}
      initialFocusRef={inputRef}
    >
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-ink-2">{t("workspace.name.description")}</p>
        <input
          ref={inputRef}
          value={name}
          maxLength={MAX_NAME}
          aria-label={t("workspace.name.label")}
          onChange={(event) => setName(event.target.value)}
          className="ws-field"
        />
        <div className="flex flex-wrap gap-2">
          {NAMES.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              onClick={() => setName(suggestion)}
              className="ws-btn"
            >
              {suggestion}
            </button>
          ))}
        </div>
        <button type="submit" className="ws-btn ws-btn-primary w-full">
          {t("workspace.name.save")}
        </button>
      </form>
    </Dialog>
  );
};
