import { useEffect, useState } from "react";
import { applyTheme, savedTheme, systemDarkQuery } from "@/core/theme/themes";
import {
  codeStyleProperties,
  defaultEditorPreferences,
  readEditorPreferences,
  type EditorPreferences,
} from "@/core/preferences/editor-preferences";
import { defaultPanelPreferences, readPanelPreferences, type PanelPreferences } from "@/app/utils/panel-preferences";
import { defaultZoom, readZoom, setAppliedZoom, stepZoom, zoomShortcut } from "@/core/utils/zoom";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { showToast } from "@/core/components/feedback/Toasts";
import { modifierKey } from "@/core/components/command-palette/CommandPalette";

export function useAppPreferences({ desktop }: { desktop: boolean }) {
  const [theme, setTheme] = useState(savedTheme);
  const [editorPreferences, setEditorPreferences] = useState<EditorPreferences>(() => {
    try {
      return readEditorPreferences(localStorage.getItem("forktail.editorPreferences"));
    } catch {
      return defaultEditorPreferences;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem("forktail.editorPreferences", JSON.stringify(editorPreferences));
    } catch {
      /* Editor settings also work without storage. */
    }
  }, [editorPreferences]);
  useEffect(() => {
    for (const [name, value] of Object.entries(codeStyleProperties(editorPreferences)))
      document.documentElement.style.setProperty(name, value);
  }, [editorPreferences]);
  const [panelPreferences, setPanelPreferences] = useState<PanelPreferences>(() => {
    try {
      return readPanelPreferences(localStorage.getItem("forktail.panelPreferences"));
    } catch {
      return defaultPanelPreferences;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem("forktail.panelPreferences", JSON.stringify(panelPreferences));
    } catch {
      /* Panel preference also works without storage. */
    }
  }, [panelPreferences]);
  useEffect(() => {
    applyTheme(theme);
    try {
      localStorage.setItem("forktail.theme", theme);
    } catch {
      /* Theme selection works without storage. */
    }
    if (theme !== "system" || typeof matchMedia !== "function") return;
    const query = matchMedia(systemDarkQuery);
    const follow = () => applyTheme("system");
    query.addEventListener("change", follow);
    return () => query.removeEventListener("change", follow);
  }, [theme]);
  const [zoom, setZoom] = useState(() => {
    try {
      return readZoom(localStorage.getItem("forktail.zoom"));
    } catch {
      return defaultZoom;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem("forktail.zoom", String(zoom));
    } catch {
      /* Zoom works without storage. */
    }
    setAppliedZoom(desktop ? zoom : defaultZoom);
    document.documentElement.style.setProperty("--app-zoom", String(zoom));
    if (desktop)
      getCurrentWebview()
        .setZoom(zoom)
        .catch((error) => showToast({ text: String(error), error: true }));
    else document.documentElement.style.setProperty("zoom", zoom === defaultZoom ? "" : String(zoom));
  }, [desktop, zoom]);
  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      const direction = zoomShortcut(event, modifierKey === "⌘");
      if (direction === null) return;
      event.preventDefault();
      event.stopPropagation();
      setZoom((current) => (direction === 0 ? defaultZoom : stepZoom(current, direction)));
    };
    window.addEventListener("keydown", keys, true);
    return () => window.removeEventListener("keydown", keys, true);
  }, []);
  return {
    theme,
    setTheme,
    editorPreferences,
    setEditorPreferences,
    panelPreferences,
    setPanelPreferences,
    zoom,
    setZoom,
  };
}
