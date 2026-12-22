import { Fragment, useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { nextItemIndex } from "@/core/utils/keyboard";
import { useI18n } from "@/core/i18n/i18n";
import { applyTheme, themeLanes, themes, type Theme, type ThemePreference } from "@/core/theme/themes";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import type { Command } from "@/core/components/command-palette/CommandPalette";

export type ThemeOption = {
  id: ThemePreference;
  name: string;
  detail?: string;
  group: string;
  tile: string;
  accent: string;
  swatches: readonly string[];
};

// The theme setting is a compact select: each option shows a tile in the theme's background with its
// accent and its branch colors. While the list is open the highlighted theme previews on the whole app;
// a click or Enter keeps it, Escape or a click outside goes back to the saved one.
export function ThemeChoices({
  selected,
  onChange,
}: {
  selected: ThemePreference;
  onChange: (id: ThemePreference) => void;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  // The settings card clips its content, so the open list is placed in the viewport next to the button.
  const [place, setPlace] = useState<CSSProperties>({});
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const listId = useId();
  const light = themes.find((theme) => theme.id === "github-light")!,
    dark = themes[0];
  const option = (theme: Theme, group: string): ThemeOption => ({
    id: theme.id,
    name: theme.name,
    group,
    tile: theme.bg,
    accent: theme.accent,
    swatches: themeLanes(theme),
  });
  const options: ThemeOption[] = [
    {
      id: "system",
      name: t("settings.theme.automatic"),
      detail: `${light.name} / ${dark.name}`,
      group: "",
      tile: `linear-gradient(135deg, ${light.bg} 50%, ${dark.bg} 50%)`,
      accent: dark.accent,
      swatches: [],
    },
    ...themes.filter((theme) => theme.mode === "dark").map((theme) => option(theme, t("settings.theme.darkThemes"))),
    ...themes.filter((theme) => theme.mode === "light").map((theme) => option(theme, t("settings.theme.lightThemes"))),
  ];
  const current = options.find((entry) => entry.id === selected) ?? options[0];
  const close = (keep?: ThemePreference) => {
    setOpen(false);
    if (keep) onChange(keep);
    else applyTheme(selected);
  };
  useEffect(() => {
    if (open) applyTheme(options[index].id);
  }, [open, index]);
  useEffect(() => {
    if (!open) return;
    list.current?.focus({ preventScroll: true });
    const outside = (event: MouseEvent) => {
      if (!root.current?.contains(event.target as Node)) close();
    };
    // The list stays where it opened, so scrolling or wheeling the page outside it closes it.
    const away = (event: Event) => {
      if (!list.current?.contains(event.target as Node)) close();
    };
    document.addEventListener("mousedown", outside);
    document.addEventListener("wheel", away, true);
    return () => {
      document.removeEventListener("mousedown", outside);
      document.removeEventListener("wheel", away, true);
    };
  }, [open, selected]);
  // Scroll only the list: scrollIntoView would also move the settings page under the fixed list.
  useEffect(() => {
    const box = list.current,
      item = document.getElementById(`${listId}-${index}`);
    if (!open || !box || !item) return;
    if (item.offsetTop < box.scrollTop) box.scrollTop = item.offsetTop - 30;
    else if (item.offsetTop + item.offsetHeight > box.scrollTop + box.clientHeight)
      box.scrollTop = item.offsetTop + item.offsetHeight - box.clientHeight + 6;
  }, [open, index, listId]);
  const face = (entry: ThemeOption) => (
    <>
      <span
        className="theme-tile"
        aria-hidden="true"
        style={{ background: entry.tile, "--tile-accent": entry.accent } as CSSProperties}
      >
        <i />
      </span>
      <span className="theme-option-name">
        {entry.name}
        {entry.detail && <small>{entry.detail}</small>}
      </span>
    </>
  );
  return (
    <div className="theme-select" ref={root}>
      <button
        type="button"
        className="search-select-trigger theme-select-trigger"
        aria-label={t("settings.theme.label")}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        onClick={(event) => {
          if (open) {
            close();
            return;
          }
          // Same left edge and width as the button, and never past the settings dialog's edges.
          const box = event.currentTarget.getBoundingClientRect(),
            frame = event.currentTarget.closest("dialog")?.getBoundingClientRect() ?? { top: 0, bottom: innerHeight };
          const below = Math.min(frame.bottom, innerHeight) - box.bottom - 12,
            above = box.top - Math.max(frame.top, 0) - 12;
          setPlace({
            left: box.left,
            width: box.width,
            ...(below >= Math.min(320, above)
              ? { top: box.bottom + 4, maxHeight: Math.min(420, below) }
              : { bottom: innerHeight - box.top + 4, maxHeight: Math.min(420, above) }),
          });
          setIndex(Math.max(0, options.indexOf(current)));
          setOpen(true);
        }}
      >
        {face(current)}
        <Icon name="chevron-down" size={13} />
      </button>
      {open && (
        <div
          className="search-select-popup theme-select-popup"
          style={place}
          ref={list}
          id={listId}
          role="listbox"
          tabIndex={-1}
          aria-label={t("settings.theme.label")}
          aria-activedescendant={`${listId}-${index}`}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              setIndex((value) => nextItemIndex(value, options.length, event.key === "ArrowUp"));
            } else if (event.key === "Home" || event.key === "End") {
              event.preventDefault();
              setIndex(event.key === "Home" ? 0 : options.length - 1);
            } else if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              close(options[index].id);
            } else if (event.key === "Escape" || event.key === "Tab") {
              if (event.key === "Escape") {
                event.preventDefault();
                event.stopPropagation();
              }
              close();
            }
          }}
        >
          {options.map((entry, position) => (
            <Fragment key={entry.id}>
              {entry.group && entry.group !== options[position - 1]?.group && (
                <div className="theme-select-group" aria-hidden="true">
                  {entry.group}
                </div>
              )}
              <div
                id={`${listId}-${position}`}
                role="option"
                aria-selected={entry.id === selected}
                className={`theme-option${position === index ? " is-active" : ""}`}
                onMouseEnter={() => setIndex(position)}
                onClick={() => close(entry.id)}
              >
                {face(entry)}
                <span className="theme-swatches" aria-hidden="true">
                  {entry.swatches.map((color, swatch) => (
                    <i key={swatch} style={{ background: color }} />
                  ))}
                </span>
                <span className="theme-option-check">{entry.id === selected && <Icon name="check" size={13} />}</span>
              </div>
            </Fragment>
          ))}
        </div>
      )}
    </div>
  );
}

/** The "Change theme" palette command: a list that previews each theme on the whole app while it is highlighted. */
export function themePaletteCommand(
  selected: ThemePreference,
  onChange: (id: ThemePreference) => void,
  t: (key: string) => string,
  group?: string,
): Command {
  const light = themes.find((theme) => theme.id === "github-light")!,
    dark = themes[0];
  const item = (
    id: ThemePreference,
    label: string,
    itemGroup: string,
    swatches: string[],
    detail?: string,
  ): Command => ({
    id: `theme:${id}`,
    label,
    detail,
    group: itemGroup,
    swatches,
    checked: selected === id,
    preview: () => applyTheme(id),
    run: () => onChange(id),
  });
  return {
    id: "theme",
    label: t("settings.theme.change"),
    group,
    icon: "palette",
    placeholder: t("settings.theme.search"),
    empty: t("settings.theme.empty"),
    cancel: () => applyTheme(selected),
    run: () => {},
    items: () => [
      item(
        "system",
        t("settings.theme.automatic"),
        t("settings.theme.label"),
        [`linear-gradient(135deg, ${light.bg} 50%, ${dark.bg} 50%)`, dark.accent],
        t("settings.theme.followsSystem"),
      ),
      ...themes
        .filter((theme) => theme.mode === "dark")
        .map((theme) =>
          item(theme.id, theme.name, t("settings.theme.darkThemes"), [theme.bg, theme.accent, ...themeLanes(theme)]),
        ),
      ...themes
        .filter((theme) => theme.mode === "light")
        .map((theme) =>
          item(theme.id, theme.name, t("settings.theme.lightThemes"), [theme.bg, theme.accent, ...themeLanes(theme)]),
        ),
    ],
  };
}
