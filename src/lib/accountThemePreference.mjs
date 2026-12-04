// Only a cosmetic preference. No credentials, profile objects or network writes.
export function themeAccountKey(authenticated, userId, sessionUserId) {
  return authenticated === true && typeof userId === "string" && userId && userId === sessionUserId
    ? "eternyx-surface-theme:" + encodeURIComponent(userId) : null;
}
export function isSurfaceTheme(value) {
  return value === "cyberpunk" || value === "dark" || value === "matrix";
}
export function readSurfaceTheme(storage, key, fallback, temporary) {
  if (!key) return "cyberpunk";
  if (temporary?.key === key && isSurfaceTheme(temporary.theme)) return temporary.theme;
  try {
    const value = storage?.getItem(key);
    if (isSurfaceTheme(value)) return value;
  } catch { /* Storage may be unavailable. */ }
  return isSurfaceTheme(fallback) ? fallback : "cyberpunk";
}
export function writeSurfaceTheme(storage, key, theme) {
  if (!key || !isSurfaceTheme(theme) || !storage) return false;
  try {
    storage.setItem(key, theme);
    return storage.getItem(key) === theme;
  } catch { return false; }
}
