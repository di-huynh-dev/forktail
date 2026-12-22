import {
  exportDiagnosticsLog,
  openDiagnosticsLog,
  revealDiagnosticsLog,
  saveExtendedLogging,
  useExtendedLogging,
} from "@/libs/tauri/diagnostics";
import { showToast } from "@/core/components/feedback/Toasts";
import type { Command } from "@/core/components/command-palette/CommandPalette";
import { useI18n } from "@/core/i18n/i18n";

export function useDiagnosticsCommands({ desktop }: { desktop: boolean }) {
  const { t, message, language } = useI18n();
  const extendedLogging = useExtendedLogging();
  const diagnosticsGroup = t("diagnostics.group");
  const diagnosticsFailed = (cause: unknown) => showToast({ text: message(String(cause)), error: true });
  const diagnosticsCommands: Command[] = [
    {
      id: "diagnostics-open",
      label: t("diagnostics.open"),
      group: diagnosticsGroup,
      icon: "file",
      disabled: !desktop,
      disabledReason: t("repository.openDesktopAppHint"),
      run: () => void openDiagnosticsLog().catch(diagnosticsFailed),
    },
    {
      id: "diagnostics-reveal",
      label: t("diagnostics.reveal"),
      group: diagnosticsGroup,
      icon: "folder-open",
      disabled: !desktop,
      disabledReason: t("repository.openDesktopAppHint"),
      run: () => void revealDiagnosticsLog().catch(diagnosticsFailed),
    },
    {
      id: "diagnostics-export",
      label: t("diagnostics.exportEllipsis"),
      group: diagnosticsGroup,
      icon: "arrow-down-to-line",
      disabled: !desktop,
      disabledReason: t("repository.openDesktopAppHint"),
      run: () =>
        void exportDiagnosticsLog(language).then((path) => {
          if (path) showToast({ text: t("diagnostics.exported", { path }) });
        }, diagnosticsFailed),
    },
    {
      id: "diagnostics-extended",
      label: t(extendedLogging ? "diagnostics.disableExtended" : "diagnostics.enableExtended"),
      group: diagnosticsGroup,
      icon: "settings-2",
      disabled: !desktop,
      disabledReason: t("repository.openDesktopAppHint"),
      run: () =>
        void saveExtendedLogging(!extendedLogging).then(
          () =>
            showToast({ text: t(extendedLogging ? "diagnostics.extendedDisabled" : "diagnostics.extendedEnabled") }),
          diagnosticsFailed,
        ),
    },
  ];
  return { diagnosticsCommands };
}
