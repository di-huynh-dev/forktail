import React from "react";
import ReactDOM from "react-dom/client";
import App from "@/app/App";
import { applyTheme, savedTheme } from "@/core/theme/themes";
import { I18nProvider } from "@/core/i18n/i18n";
import ErrorBoundary from "@/core/components/feedback/ErrorBoundary";
import GitCredentialsDialog from "@/pages/settings/components/GitCredentialsDialog";
import "@/core/components/dialog/dialog-backdrop";
import { installDiagnostics } from "@/libs/tauri/diagnostics";
import { playStartupAnimation } from "@/app/startup-animation";

function start() {
  installDiagnostics();
  applyTheme(savedTheme());
  playStartupAnimation();
  ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
    <React.StrictMode>
      <I18nProvider>
        <ErrorBoundary fullScreen>
          <App />
        </ErrorBoundary>
        <GitCredentialsDialog />
      </I18nProvider>
    </React.StrictMode>,
  );
}

// Set only by `npm run sandbox`; production builds drop this branch and src/app/sandbox.ts.
const sandbox = import.meta.env.VITE_FORKTAIL_SANDBOX;
if (sandbox)
  void import("@/app/sandbox").then(({ enterSandbox }) => {
    enterSandbox(sandbox);
    start();
  });
else start();
