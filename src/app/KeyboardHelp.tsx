import { useI18n } from "@/core/i18n/i18n";
import { useEffect, useEffectEvent, useId, useRef, useState } from "react";
import { shortcutContext, shortcutGroups, visibleShortcuts, type ShortcutContext } from "@/app/utils/shortcuts";
import { altKey, controlKey, ignoresShortcuts, isMac, modifierKey } from "@/core/utils/keyboard";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import "@/core/components/dialog/RepositoryDialogs.css";
import "./KeyboardHelp.css";

export default function KeyboardHelp() {
  const { t } = useI18n();
  const titleId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const panel = useRef<ShortcutContext | null>(null);
  const composing = useRef(false);
  const [context, setContext] = useState<ShortcutContext | null>(null);
  const [onlyContext, setOnlyContext] = useState(false);
  const [query, setQuery] = useState("");
  const showHelp = () => {
    setContext(panel.current);
    setOnlyContext(false);
    setQuery("");
    dialog.current?.showModal();
    search.current?.focus();
  };
  const open = useEffectEvent(showHelp);
  useEffect(() => {
    const remember = ({ target }: Event) => {
      if (!(target instanceof Element) || trigger.current?.contains(target) || target.closest("dialog")) return;
      panel.current = shortcutContext(target);
    };
    document.addEventListener("focusin", remember);
    document.addEventListener("pointerdown", remember, true);
    return () => {
      document.removeEventListener("focusin", remember);
      document.removeEventListener("pointerdown", remember, true);
    };
  }, []);
  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      if (
        !trigger.current?.offsetParent ||
        event.defaultPrevented ||
        event.key !== "?" ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        ignoresShortcuts(event.target) ||
        event.repeat
      )
        return;
      event.preventDefault();
      open();
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, []);
  const groups = visibleShortcuts(
    shortcutGroups(t, { modifier: modifierKey, control: controlKey, alt: altKey, mac: isMac }),
    { query, context, onlyContext },
  );
  const count = groups.reduce((total, group) => total + group.shortcuts.length, 0);
  return (
    <>
      <button
        ref={trigger}
        className="keyboard-help-trigger"
        onClick={showHelp}
        aria-label={t("shortcuts.title")}
        title={t("shortcuts.titleWithKey")}
      >
        <Icon name="keyboard" size={20} />
      </button>
      <dialog
        className="keyboard-help"
        ref={dialog}
        aria-labelledby={titleId}
        onCancel={(event) => {
          if (composing.current) event.preventDefault();
        }}
        onKeyDown={(event) => {
          event.stopPropagation();
          composing.current = event.nativeEvent.isComposing;
          if (event.key !== "Escape" || composing.current || !query) return;
          event.preventDefault();
          setQuery("");
          search.current?.focus();
        }}
      >
        <header>
          <h2 id={titleId}>{t("shortcuts.title")}</h2>
          <form method="dialog">
            <button aria-label={t("shortcuts.close")} title={t("shortcuts.close")}>
              <Icon name="x" size={14} />
            </button>
          </form>
        </header>
        <p>{t("shortcuts.intro")}</p>
        <div className="keyboard-help-tools">
          <input
            ref={search}
            type="text"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("shortcuts.search")}
            aria-label={t("shortcuts.search")}
            autoComplete="off"
            spellCheck={false}
          />
          <div className="dialog-segments" role="group" aria-label={t("shortcuts.scope")}>
            {[false, true].map((value) => (
              <button
                type="button"
                key={String(value)}
                aria-pressed={onlyContext === value}
                onClick={() => setOnlyContext(value)}
              >
                {t(value ? "shortcuts.currentContext" : "shortcuts.all")}
              </button>
            ))}
          </div>
        </div>
        <p className="sr-only" role="status">
          {query.trim() && t("shortcuts.found", { count })}
        </p>
        {count === 0 && (
          <div className="keyboard-help-empty">
            <p>{t("shortcuts.noResults", { query: query.trim() })}</p>
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setOnlyContext(false);
                search.current?.focus();
              }}
            >
              {t("shortcuts.showAll")}
            </button>
          </div>
        )}
        <div className="keyboard-help-groups">
          {groups.map(({ id, title, shortcuts }) => (
            <section key={id} className="keyboard-help-group">
              <h3>
                {title}
                {id === context && <span>{t("shortcuts.currentPanel")}</span>}
              </h3>
              <dl>
                {shortcuts.map(({ keys, description }) => (
                  <div key={description}>
                    <dt>{keys}</dt>
                    <dd>{description}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
        <p>{t("shortcuts.stagingNote")}</p>
      </dialog>
    </>
  );
}
