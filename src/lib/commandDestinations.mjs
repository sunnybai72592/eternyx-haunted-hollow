// Search only a static, reviewed destination catalogue. Never construct a route
// from input, fetch private records, or infer permissions from a search match.
import { READINESS_LABELS } from "./toolRegistryUtils.mjs";

const PUBLIC_ACCESS = new Set(["Public", "Public repository", "Shared browser storage"]);
const safeRoute = path => typeof path === "string" && /^\/(?:[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)*)?$/.test(path)
  && !/^\/(?:admin|auth|login|reset-password|dashboard|test|test-results)(?:\/|$)/.test(path);

export const EXTRA_DESTINATIONS = Object.freeze([
  { title: "Home", route: "/", description: "ETERNYX universe home", keywords: "start welcome", access: "Public" },
  { title: "Explore all tools", route: "/explore", description: "Browse the source-audited catalogue", keywords: "search registry directory", access: "Public" },
  { title: "Education", route: "/education", description: "Learning resources and courses", keywords: "learn study", access: "Public" },
  { title: "Practice questions", route: "/education/practice", description: "Education practice resources", keywords: "exam study questions", access: "Public" },
  { title: "Eternyx Labs", route: "/labs", description: "Practical learning environments", keywords: "lab exercises challenges", access: "Public" },
  { title: "Services", route: "/services-hub", description: "Explore service offerings", keywords: "consulting support", access: "Public" },
  { title: "Subscriptions", route: "/subscriptions", description: "Review subscription options", keywords: "plans pricing billing", access: "Public" },
  { title: "Help", route: "/help", description: "Find help and guidance", keywords: "support documentation", access: "Public" },
  { title: "Contact", route: "/contact", description: "Contact Eternyx", keywords: "support enquiries", access: "Public" },
  { title: "Settings", route: "/settings", description: "Manage account preferences", keywords: "appearance profile", access: "Signed-in account" },
  { title: "Profile", route: "/profile", description: "Manage your profile", keywords: "identity avatar", access: "Signed-in account" },
  { title: "Notifications", route: "/notifications", description: "Open your notification center", keywords: "alerts messages", access: "Signed-in account" },
]);

export function buildCommandDestinations(tools, pillars, authenticated = false) {
  const entries = [
    ...pillars.map(p => ({ title: p.title, route: p.href, description: p.description, keywords: [p.shortTitle, ...p.domains].join(" "), access: "Public" })),
    ...EXTRA_DESTINATIONS,
    ...tools.map(t => ({ title: t.name, route: t.route, description: t.description, keywords: [t.pillar, t.execution, t.securityScope].join(" "), access: t.access, readiness: READINESS_LABELS[t.readiness] ?? "Verification pending" })),
  ];
  const seen = new Set();
  return entries.filter(item => {
    const key = item.route + "\u0000" + item.title;
    if (!safeRoute(item.route) || !item.title || seen.has(key)) return false;
    if (!PUBLIC_ACCESS.has(item.access) && !(authenticated === true && item.access === "Signed-in account")) return false;
    seen.add(key);
    return true;
  });
}

export function searchCommandDestinations(entries, query, limit = 12) {
  const normalize = value => String(value ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const q = normalize(String(query ?? "").slice(0, 120));
  const tokens = q.split(" ").filter(Boolean);
  const cap = Number.isInteger(limit) ? Math.max(1, Math.min(50, limit)) : 12;
  if (!tokens.length) return entries.slice(0, cap);
  return entries.map((entry, index) => {
    const title = normalize(entry.title);
    const haystack = normalize([entry.title, entry.description, entry.keywords, entry.route].join(" "));
    const matches = tokens.every(t => haystack.includes(t));
    const score = (title === q ? 1000 : title.startsWith(q) ? 500 : title.includes(q) ? 200 : 0)
      + tokens.filter(t => title.includes(t)).length * 20;
    return { entry, index, matches, score };
  }).filter(row => row.matches).sort((a, b) => b.score - a.score || a.index - b.index).slice(0, cap).map(row => row.entry);
}
