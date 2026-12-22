import { useCallback, useEffect, useRef, useState } from "react";
import type { Command } from "@/core/components/command-palette/CommandPalette";

export function useTerminalTools({
  onTerminalStateChange,
  repositoryPath,
  onRefresh,
  active,
}: {
  onTerminalStateChange: ((path: string, count: number) => void) | undefined;
  repositoryPath: string;
  onRefresh: () => void;
  active: boolean;
}) {
  const [toolView, setToolView] = useState<"terminal" | "activity">("terminal");
  const [toolCommands, setToolCommands] = useState<Command[]>([]);
  const showToolView = useCallback((view: "terminal" | "activity") => {
    setToolView(view);
    setTerminalCreated(true);
    setTerminalOpen(true);
  }, []);
  const reportTerminals = useCallback(
    (count: number) => onTerminalStateChange?.(repositoryPath, count),
    [repositoryPath, onTerminalStateChange],
  );
  const terminalTrigger = useRef<HTMLButtonElement>(null);
  const [terminalOpen, setTerminalOpen] = useState(false);
  const [terminalCreated, setTerminalCreated] = useState(false);
  function toggleTerminal() {
    if (toolView !== "terminal") {
      showToolView("terminal");
      return;
    }
    setTerminalCreated(true);
    setTerminalOpen((value) => !value);
    if (terminalOpen) {
      onRefresh();
      terminalTrigger.current?.focus();
    }
  }
  useEffect(() => {
    const toggle = (event: KeyboardEvent) => {
      if (
        !active ||
        event.defaultPrevented ||
        event.repeat ||
        !event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.shiftKey ||
        !(event.code === "Backquote" || event.key === "`") ||
        document.querySelector("dialog[open]")
      )
        return;
      event.preventDefault();
      event.stopPropagation();
      toggleTerminal();
    };
    window.addEventListener("keydown", toggle, true);
    return () => window.removeEventListener("keydown", toggle, true);
  }, [active, terminalOpen, onRefresh]);
  return {
    toolView,
    toolCommands,
    setToolCommands,
    showToolView,
    reportTerminals,
    terminalTrigger,
    terminalOpen,
    setTerminalOpen,
    terminalCreated,
    toggleTerminal,
  };
}
