import { type Dispatch, type SetStateAction, useEffect, useState } from "react";

// Matches the breakpoint in RepositoryWorkspace.css where the repository panel stops taking a column.
const narrowLayoutQuery = "(max-width: 1150px)";

export function useSidebarLayout({
  commitPanelInMenu,
  setSidebarOpen,
  sidebarPreference,
  showGroup,
  commitPanelOpen,
}: {
  commitPanelInMenu: boolean;
  setSidebarOpen: Dispatch<SetStateAction<boolean>>;
  sidebarPreference: boolean;
  showGroup: boolean;
  commitPanelOpen: boolean;
}) {
  // Up to 1150px the repository panel floats over the graph: it starts closed whatever the saved layout says and closes
  // on its own (click outside, a commit, Esc), like a popover. Wider windows keep the saved preference.
  const [narrow, setNarrow] = useState(
    () =>
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia(narrowLayoutQuery).matches,
  );
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const query = window.matchMedia(narrowLayoutQuery);
    const update = () => setNarrow(query.matches);
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  const [floatingOpen, setFloatingOpen] = useState(false);
  const sidebarFloats = narrow && !commitPanelInMenu;
  const setSidebarRequested = (open: boolean) => (sidebarFloats ? setFloatingOpen(open) : setSidebarOpen(open));
  const sidebarOpen =
    ((sidebarFloats ? floatingOpen : sidebarPreference) || showGroup) && !(commitPanelInMenu && commitPanelOpen);
  return { setFloatingOpen, sidebarFloats, setSidebarRequested, sidebarOpen };
}
