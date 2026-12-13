const KEY = "stairline.theme";
const VALID = new Set(["system", "light", "dark"]);

export function readTheme() {
  try {
    const value = localStorage.getItem(KEY);
    return VALID.has(value) ? value : "system";
  } catch {
    return "system";
  }
}

export function applyTheme(choice) {
  const value = VALID.has(choice) ? choice : "system";
  if (value === "system") {
    delete document.documentElement.dataset.theme;
  } else {
    document.documentElement.dataset.theme = value;
  }
  try {
    if (value === "system") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, value);
  } catch {
    // A remembered choice is a convenience, not a requirement.
  }
  return value;
}

export function effectiveTheme() {
  if (document.documentElement.dataset.theme === "light") return "light";
  if (document.documentElement.dataset.theme === "dark") return "dark";
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}
