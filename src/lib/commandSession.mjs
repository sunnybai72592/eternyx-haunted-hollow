// Session-only navigation preferences. No storage, network, URLs from input,
// query strings, account records or automatic browsing-history collection.
export const FAVORITE_LIMIT = 12;
export const RECENT_LIMIT = 8;

export function commandSessionScope(authenticated, userId, sessionUserId) {
  if (authenticated === true && typeof userId === "string" && userId.length > 0 && userId === sessionUserId) return "account:" + userId;
  if (authenticated === false && !userId && !sessionUserId) return "guest";
  return "unverified";
}

export function destinationKey(item) {
  return item.route + ":" + item.title;
}

export function resolveSavedDestinations(keys, destinations) {
  const allowed = new Map(destinations.map(item => [destinationKey(item), item]));
  return [...new Set(keys)].map(key => allowed.get(key)).filter(Boolean);
}

export function rememberDestination(keys, item, destinations, limit) {
  if (!destinations.includes(item) || !Number.isInteger(limit) || limit < 1 || limit > 12) return keys;
  const key = destinationKey(item);
  return [key, ...resolveSavedDestinations(keys, destinations).map(destinationKey).filter(k => k !== key)].slice(0, limit);
}

export function toggleFavorite(keys, item, destinations) {
  if (!destinations.includes(item)) return keys;
  const key = destinationKey(item);
  const visible = resolveSavedDestinations(keys, destinations).map(destinationKey);
  if (visible.includes(key)) return visible.filter(k => k !== key);
  if (visible.length >= FAVORITE_LIMIT) return visible;
  return [...visible, key];
}
