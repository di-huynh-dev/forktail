# Forktail themes

Open **Settings → Theme** from the gear button in the top bar or the repository sidebar. The selected theme applies immediately across the entire app and is persisted in `forktail.theme`. If the saved preference is missing, invalid, or storage is unavailable, Forktail falls back to the **Forktail** theme. The saved theme is applied before the initial render of the desktop entrypoint.

Available palettes: **Forktail**, **GitHub Dark**, **GitHub Light**, **Dracula**, **Nord**, **Catppuccin** (Latte, Frappé, Macchiato, Mocha), **Tokyo Night**, and **Gruvbox** (Dark, Light). The list is not meant to be a popularity ranking—it includes well-known schemes adapted to Forktail's visual roles.

Palette references (GitHub follows Primer Primitives v10 functional tokens):

- [GitHub Primer — themes and tokens](https://primer.style/product/getting-started/react/theme-reference/)
- [Dracula — specification](https://draculatheme.com/spec)
- [Nord — colors and palettes](https://www.nordtheme.com/docs/colors-and-palettes/)
- [Catppuccin — Latte, Frappé, Macchiato, and Mocha palettes](https://catppuccin.com/palette/)
- [Tokyo Night — Night palette](https://github.com/folke/tokyonight.nvim/blob/main/lua/tokyonight/colors/night.lua)
- [Gruvbox — palette](https://github.com/morhetz/gruvbox#palette)

Forktail uses a navy workspace and mint controls. See the [brand guide](BRAND.md) for the wordmark and icon variants.

The seven commit graph lanes follow the active theme. Where accent and purple coincide (Dracula, Catppuccin) or accent and blue coincide (Tokyo Night), the lanes pull another color from the same palette (such as Pink or Orange) so no lane repeats a color. Selected surfaces, diff additions/removals, errors, and borders are derived from semantic colors in CSS. Syntax highlighting and graph lanes also follow the theme, and `color-scheme` informs the webview of light/dark mode for native controls.

In Settings, the theme control is a dropdown selector: the trigger displays the saved theme, and the list (**Automatic**, then **Dark** and **Light** groups) shows a preview tile with each theme's background, accent, and seven lane swatches. Highlighting a theme with `↑`/`↓` or the mouse previews it immediately across the whole app; clicking or pressing `Enter` saves it, while `Esc` or clicking outside restores the saved theme. In the command palette, **Change theme…** opens the same live-preview list (`Enter` or click saves, `Esc` or Back restores). The dialog maintains visible focus, closes with `Esc`, and restores focus to the triggering control. Switching themes adds no extra dependencies, network calls, Git mutations, or workspace remounts.

Verification: frontend unit tests and TypeScript/Vite builds cover valid selection/fallback, CSS variable application, light/dark mode, inaccessible storage, single active selection, and WCAG contrast >= 4.5:1 for primary/secondary text on background/panel surfaces and primary button text on accent. This is not an exhaustive contrast audit of every interactive state or syntax token.
