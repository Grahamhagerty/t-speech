import React, { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { create } from "zustand";

// Short confirmations ("Copied") and undo. Failures still go through `notify`.
interface Flash {
  id: number;
  text: string;
  undo?: () => void;
}

const useFlash = create<{ flash: Flash | null }>()(() => ({ flash: null }));
let nextId = 0;

export const UNDO_MS = 6000;

export const flash = (text: string, undo?: () => void) =>
  useFlash.setState({ flash: { id: nextId++, text, undo } });

export const FlashToast: React.FC = () => {
  const { t } = useTranslation();
  const current = useFlash((s) => s.flash);

  useEffect(() => {
    if (!current) return;
    const timer = setTimeout(
      () => useFlash.setState({ flash: null }),
      current.undo ? UNDO_MS : 1800,
    );
    return () => clearTimeout(timer);
  }, [current]);

  return (
    <div
      role="status"
      className="pointer-events-none fixed inset-x-0 bottom-20 z-50 flex justify-center px-3"
    >
      {current && (
        <div
          key={current.id}
          className="pointer-events-auto flex items-center gap-4 rounded-control bg-text px-4 py-2 text-sm font-medium text-background shadow-lg motion-safe:animate-rise"
        >
          <span>{current.text}</span>
          {current.undo && (
            <button
              type="button"
              className="cursor-pointer font-semibold underline underline-offset-2"
              onClick={() => {
                current.undo?.();
                useFlash.setState({ flash: null });
              }}
            >
              {t("workspace.undo")}
            </button>
          )}
        </div>
      )}
    </div>
  );
};
