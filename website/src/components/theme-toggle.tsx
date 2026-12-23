import { useSite } from "../lib/site";
import { changeTheme, useTheme } from "../lib/theme";

const RAYS = [0, 45, 90, 135, 180, 225, 270, 315];

export function ThemeToggle() {
  const { t } = useSite();
  const dark = useTheme() === "dark";
  return (
    <button
      type="button"
      role="switch"
      aria-checked={dark}
      aria-label={t.darkMode}
      title={dark ? t.toLight : t.toDark}
      onClick={(event) => changeTheme(dark ? "light" : "dark", event.currentTarget.getBoundingClientRect())}
      className="needs-js grid size-11 place-items-center rounded-[10px] border border-transparent hover:border-line-strong hover:bg-raised"
    >
      <svg viewBox="0 0 24 24" className="size-5.5" aria-hidden="true">
        <mask id="moon">
          <rect width="24" height="24" fill="#fff" />
          <circle className="toggle-disc translate-x-3 -translate-y-3 dark:translate-0" cx="16" cy="8.5" r="6.5" />
        </mask>
        <circle
          className="toggle-disc origin-center scale-[0.56] fill-current dark:scale-100"
          cx="12"
          cy="12"
          r="8.5"
          mask="url(#moon)"
        />
        <g
          className="toggle-rays stroke-current stroke-2 dark:rotate-90 dark:scale-50 dark:opacity-0"
          strokeLinecap="round"
        >
          {RAYS.map((angle) => (
            <path key={angle} d="M12 1.8v2.4" transform={`rotate(${angle} 12 12)`} />
          ))}
        </g>
      </svg>
    </button>
  );
}
