import HOVER_BAR_BASE_CSS from "./styles.shadow.css";
import THEME_EFFECTS_CSS from "./theme-effects.shadow.css";

/**
 * Combined Shadow DOM stylesheet string (base layout/surface/chrome rules
 * plus modularized Theme Effects stage rules). Both `.shadow.css` inputs are
 * minified at build time by `scripts/build-extension.mjs`.
 */
export const HOVER_BAR_CSS = `${HOVER_BAR_BASE_CSS}\n${THEME_EFFECTS_CSS}`;
export { HOVER_BAR_BASE_CSS, THEME_EFFECTS_CSS };
