import React, { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Check, Move, RotateCcw } from "lucide-react";
import { commands } from "@/bindings";
import { useSettings } from "@/hooks/useSettings";
import { useViewStore } from "./viewStore";

const EDGES = [
  { to: "North", at: "inset-x-4 top-0 h-3 cursor-ns-resize" },
  { to: "South", at: "inset-x-4 bottom-0 h-3 cursor-ns-resize" },
  { to: "West", at: "inset-y-4 left-0 w-3 cursor-ew-resize" },
  { to: "East", at: "inset-y-4 right-0 w-3 cursor-ew-resize" },
  { to: "NorthWest", at: "left-0 top-0 size-5 cursor-nwse-resize" },
  { to: "SouthEast", at: "bottom-0 right-0 size-5 cursor-nwse-resize" },
  { to: "NorthEast", at: "right-0 top-0 size-5 cursor-nesw-resize" },
  { to: "SouthWest", at: "bottom-0 left-0 size-5 cursor-nesw-resize" },
] as const;

const logFailure = (error: unknown) =>
  console.error("Failed to move or resize the panel:", error);

/**
 * Covers the panel or its toolbar while it's unlocked: drag anywhere to move
 * it, or an edge to resize it. Nothing underneath can be pressed by accident,
 * and outside this mode nothing moves.
 */
export const ArrangeCover: React.FC<{ toolbar?: boolean }> = ({
  toolbar = false,
}) => {
  const { t } = useTranslation();
  const { arranging, setArranging } = useViewStore();
  const { refreshSettings } = useSettings();

  useEffect(() => {
    if (!arranging) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" || event.key === "Enter") {
        event.preventDefault();
        void finish();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // The side it's on can have changed, which the settings show.
  const finish = () => setArranging(false).then(refreshSettings);
  const reset = async () => {
    const result = await commands.resetPanelPlace();
    if (result.status === "error") logFailure(result.error);
    // Already locked again. Finishing would save this as a spot the user chose.
    useViewStore.setState({ arranging: false });
    await refreshSettings();
  };

  if (!arranging) return null;

  const stop = (event: React.MouseEvent) => event.stopPropagation();
  return (
    <div
      className="fixed inset-0 z-[70] flex cursor-move flex-col items-center justify-center gap-4 rounded-[inherit] border-2 border-dashed border-logo-primary bg-side/95 p-5 text-center"
      onMouseDown={(event) => {
        if (event.button !== 0) return;
        getCurrentWindow().startDragging().catch(logFailure);
      }}
    >
      <Move size={toolbar ? 20 : 26} className="text-logo-primary" />
      {!toolbar && (
        <p className="text-sm text-ink-2">{t("workspace.arrange.hint")}</p>
      )}
      <div
        className="flex flex-wrap justify-center gap-2"
        onMouseDown={stop}
        role="presentation"
      >
        {toolbar ? (
          <>
            <button
              type="button"
              className="ws-btn ws-btn-primary size-9 !p-0"
              title={t("workspace.arrange.done")}
              aria-label={t("workspace.arrange.done")}
              onClick={() => void finish()}
            >
              <Check size={17} />
            </button>
            <button
              type="button"
              className="ws-btn size-9 !p-0"
              title={t("workspace.arrange.reset")}
              aria-label={t("workspace.arrange.reset")}
              onClick={() => void reset()}
            >
              <RotateCcw size={15} />
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className="ws-btn"
              onClick={() => void reset()}
            >
              {t("workspace.arrange.reset")}
            </button>
            <button
              type="button"
              className="ws-btn ws-btn-primary"
              onClick={() => void finish()}
            >
              {t("workspace.arrange.done")}
            </button>
          </>
        )}
      </div>
      {!toolbar &&
        EDGES.map(({ to, at }) => (
          <div
            key={to}
            className={`absolute ${at}`}
            onMouseDown={(event) => {
              stop(event);
              if (event.button !== 0) return;
              getCurrentWindow().startResizeDragging(to).catch(logFailure);
            }}
          />
        ))}
    </div>
  );
};
