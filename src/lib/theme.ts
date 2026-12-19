export const THEME_KEY = "theme";

/**
 * Runs in <head> before the page paints, so a dark-mode visitor never sees a
 * white flash. Keep it in step with apply() in components/theme-toggle.tsx.
 */
export const themeScript = `(function(){try{var t=localStorage.getItem("${THEME_KEY}");var d=t==="dark"||(t!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.classList.toggle("dark",d)}catch(e){}})()`;

