import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { getVersion } from "@tauri-apps/api/app";
import { openUrl } from "@tauri-apps/plugin-opener";
import { commands } from "@/bindings";
import {
  AppDataDirectory,
  AudioFeedback,
  AutostartToggle,
  ChannelSelector,
  ChineseScriptSetting,
  CustomWords,
  DebugSettings,
  FillerWordRemoval,
  HistoryLimit,
  MicrophoneSelector,
  ModelsSettings,
  ModelUnloadTimeoutSetting,
  OutputDeviceSelector,
  PostProcessingSettings,
  PostProcessingToggle,
  PreferredLanguages,
  RecordingRetentionPeriodSelector,
  ShortcutActivationSetting,
  ShortcutInput,
  ShowOverlay,
  StartHidden,
} from "@/components/settings";
import { AccelerationSelector } from "@/components/settings/AccelerationSelector";
import { AirPodsMode } from "@/components/settings/AirPodsMode";
import { AppendTrailingSpace } from "@/components/settings/AppendTrailingSpace";
import { AppLanguageSelector } from "@/components/settings/AppLanguageSelector";
import { AutoSubmit } from "@/components/settings/AutoSubmit";
import { ClipboardHandlingSetting } from "@/components/settings/ClipboardHandling";
import { KeyboardImplementationSelector } from "@/components/settings/debug/KeyboardImplementationSelector";
import { LogDirectory } from "@/components/settings/debug";
import { ExperimentalToggle } from "@/components/settings/ExperimentalToggle";
import { ModelSettingsCard } from "@/components/settings/general/ModelSettingsCard";
import { LanguageDetection } from "@/components/settings/LanguageDetection";
import { LazyStreamClose } from "@/components/settings/LazyStreamClose";
import { LongFormChunking } from "@/components/settings/LongFormChunking";
import { MuteWhileRecording } from "@/components/settings/MuteWhileRecording";
import { PasteMethodSetting } from "@/components/settings/PasteMethod";
import { ShowTrayIcon } from "@/components/settings/ShowTrayIcon";
import { ThemeSelector } from "@/components/settings/ThemeSelector";
import { TypingToolSetting } from "@/components/settings/TypingTool";
import { VadBackendSelector } from "@/components/settings/VadBackendSelector";
import { VoiceActivityDetection } from "@/components/settings/VoiceActivityDetection";
import { VolumeSlider } from "@/components/settings/VolumeSlider";
import { SettingContainer, SettingsGroup, ToggleSwitch } from "@/components/ui";
import { useOsType } from "@/hooks/useOsType";
import { useSettings } from "@/hooks/useSettings";
import { isChinese } from "@/lib/utils/languageSuggestions";
import type { OnboardingStep } from "@/components/onboarding/onboardingStore";
import {
  AccentSetting,
  AppNameSetting,
  PanelOnTopSetting,
  PanelSideSetting,
} from "./ShellSettings";
import { useViewStore, type SettingsSection } from "./viewStore";

const SECTIONS: SettingsSection[] = [
  "dictation",
  "audio",
  "models",
  "language",
  "cleanup",
  "history",
  "app",
  "troubleshooting",
];

export interface DebugActions {
  onPreviewOnboarding: (step: OnboardingStep) => void;
  onRunOnboarding: () => void;
  onRunModelMigration: () => void;
}

const Dictation: React.FC = () => {
  const { t } = useTranslation();
  // Hidden on Linux, where the changing cancel shortcut is unreliable.
  const isLinux = useOsType() === "linux";
  return (
    <>
      <SettingsGroup title={t("workspace.settings.shortcuts")}>
        <ShortcutInput shortcutId="transcribe" grouped />
        <ShortcutActivationSetting grouped />
        {!isLinux && <ShortcutInput shortcutId="cancel" grouped />}
      </SettingsGroup>
      <SettingsGroup title={t("workspace.settings.output")}>
        <PasteMethodSetting grouped />
        <TypingToolSetting grouped />
        <ClipboardHandlingSetting grouped />
        <AutoSubmit grouped />
        <AppendTrailingSpace grouped />
      </SettingsGroup>
      <SettingsGroup title={t("workspace.settings.talkBar")}>
        <ShowOverlay grouped />
      </SettingsGroup>
    </>
  );
};

const Audio: React.FC = () => {
  const { t } = useTranslation();
  const { audioFeedbackEnabled } = useSettings();
  return (
    <>
      <SettingsGroup title={t("workspace.settings.microphone")}>
        <MicrophoneSelector grouped />
        <ChannelSelector grouped />
        <MuteWhileRecording grouped />
      </SettingsGroup>
      <SettingsGroup title={t("workspace.settings.sounds")}>
        <AudioFeedback grouped />
        <OutputDeviceSelector grouped disabled={!audioFeedbackEnabled} />
        <VolumeSlider disabled={!audioFeedbackEnabled} />
      </SettingsGroup>
    </>
  );
};

const Language: React.FC = () => {
  const { t } = useTranslation();
  const { getSetting } = useSettings();
  // Only for Chinese speakers, or anyone who already picked a script.
  const speaksChinese =
    (getSetting("spoken_languages") ?? []).some(isChinese) ||
    (getSetting("chinese_script") ?? "as_transcribed") !== "as_transcribed";
  return (
    <>
      <SettingsGroup title={t("settings.languages.title")}>
        <PreferredLanguages grouped />
        {speaksChinese && <ChineseScriptSetting grouped />}
      </SettingsGroup>
      <ModelSettingsCard />
      <SettingsGroup title={t("workspace.settings.accuracy")}>
        <CustomWords grouped />
        <FillerWordRemoval grouped />
        <VoiceActivityDetection grouped />
        <LongFormChunking grouped />
      </SettingsGroup>
    </>
  );
};

const Cleanup: React.FC = () => {
  const { t } = useTranslation();
  const { getSetting } = useSettings();
  return (
    <>
      <SettingsGroup title={t("workspace.settings.sections.cleanup")}>
        <PostProcessingToggle grouped />
      </SettingsGroup>
      {getSetting("post_process_enabled") && <PostProcessingSettings />}
    </>
  );
};

const History: React.FC = () => {
  const { t } = useTranslation();
  const openFolder = async () => {
    const result = await commands.openRecordingsFolder();
    if (result.status === "error") {
      console.error("Failed to open the recordings folder:", result.error);
    }
  };
  return (
    <SettingsGroup title={t("workspace.settings.saved")}>
      <RecordingRetentionPeriodSelector grouped />
      <HistoryLimit descriptionMode="tooltip" grouped />
      <SettingContainer
        title={t("workspace.settings.recordings")}
        description={t("workspace.settings.recordingsHint")}
        grouped
      >
        <button type="button" className="ws-btn" onClick={openFolder}>
          {t("workspace.settings.openFolder")}
        </button>
      </SettingContainer>
    </SettingsGroup>
  );
};

const AppSection: React.FC = () => {
  const { t } = useTranslation();
  const [version, setVersion] = useState("");
  useEffect(() => {
    void getVersion().then(setVersion);
  }, []);
  return (
    <>
      <SettingsGroup title={t("workspace.settings.look")}>
        <AppNameSetting />
        <AccentSetting />
        <ThemeSelector grouped />
        <PanelSideSetting />
        <PanelOnTopSetting />
      </SettingsGroup>
      <SettingsGroup title={t("workspace.settings.startup")}>
        <AutostartToggle grouped />
        <StartHidden grouped />
        <ShowTrayIcon grouped />
        <AppLanguageSelector grouped />
      </SettingsGroup>
      <SettingsGroup title={t("workspace.settings.about")}>
        <SettingContainer
          title={t("workspace.credit.title")}
          description={t("workspace.credit.license")}
          descriptionMode="inline"
          grouped
        >
          <button
            type="button"
            className="ws-btn"
            onClick={() => void openUrl("https://github.com/cjpais/Handy")}
          >
            {t("workspace.credit.source")}
          </button>
        </SettingContainer>
        <SettingContainer
          title={t("settings.about.version.title")}
          description={t("settings.about.version.description")}
          grouped
        >
          {/* eslint-disable-next-line i18next/no-literal-string */}
          <span className="text-sm tabular-nums text-ink-2">v{version}</span>
        </SettingContainer>
        <AppDataDirectory grouped />
        <LogDirectory grouped />
      </SettingsGroup>
    </>
  );
};

const Troubleshooting: React.FC<DebugActions> = (debugActions) => {
  const { t } = useTranslation();
  const { getSetting, updateSetting } = useSettings();
  const debugMode = getSetting("debug_mode") ?? false;
  return (
    <>
      <SettingsGroup title={t("workspace.settings.sections.troubleshooting")}>
        <ModelUnloadTimeoutSetting grouped />
        <ExperimentalToggle grouped />
        <ToggleSwitch
          label={t("workspace.settings.debug")}
          description={t("workspace.settings.debugHint")}
          checked={debugMode}
          onChange={(enabled) => void updateSetting("debug_mode", enabled)}
          grouped
        />
      </SettingsGroup>
      {getSetting("experimental_enabled") && (
        <SettingsGroup title={t("settings.advanced.groups.experimental")}>
          <KeyboardImplementationSelector grouped />
          <AccelerationSelector grouped />
          <LazyStreamClose grouped />
          <AirPodsMode grouped />
          <VadBackendSelector grouped />
          <LanguageDetection grouped />
        </SettingsGroup>
      )}
      {debugMode && <DebugSettings {...debugActions} />}
    </>
  );
};

export const SettingsPage: React.FC<DebugActions> = (debugActions) => {
  const { t } = useTranslation();
  const section = useViewStore((s) => s.section);
  const openSettings = useViewStore((s) => s.openSettings);
  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [section]);

  const content: Record<SettingsSection, React.ReactNode> = {
    dictation: <Dictation />,
    audio: <Audio />,
    models: (
      <ModelsSettings onChangeLanguages={() => openSettings("language")} />
    ),
    language: <Language />,
    cleanup: <Cleanup />,
    history: <History />,
    app: <AppSection />,
    troubleshooting: <Troubleshooting {...debugActions} />,
  };

  return (
    <div className="grid h-full grid-cols-[176px_minmax(0,1fr)]">
      <nav
        aria-label={t("workspace.nav.settings")}
        className="space-y-0.5 border-e border-line px-2 pt-6"
      >
        <h1 className="mb-3 px-2.5 text-title font-semibold tracking-tight">
          {t("workspace.nav.settings")}
        </h1>
        {SECTIONS.map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={id === section}
            onClick={() => openSettings(id)}
            className="ws-nav h-9 w-full px-2.5 text-start text-sm"
          >
            {t(`workspace.settings.sections.${id}`)}
          </button>
        ))}
      </nav>
      {/* Models scrolls its own table, so it gets the height, not a scroll. */}
      <div
        ref={scrollRef}
        className={`min-w-0 px-5 py-6 ${section === "models" ? "flex h-full min-h-0 flex-col" : "overflow-y-auto"}`}
      >
        {section === "models" ? (
          content.models
        ) : (
          <div className="mx-auto max-w-3xl space-y-6">{content[section]}</div>
        )}
      </div>
    </div>
  );
};
