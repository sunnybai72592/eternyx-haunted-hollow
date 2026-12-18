/**
 * Offline ETERNYX Labs exercises.
 * No network requests, remote execution, simulated CVEs, or trust in user-entered code.
 * This module contains no database access and does not award authenticated credentials.
 */
export const labCatalog = Object.freeze([
  { id: "web", title: "Web developer playground", area: "Web development", level: "Foundations", description: "Write HTML, CSS, and JavaScript and run it inside a restricted preview." },
  { id: "xss", title: "DOM XSS practice", area: "Vulnerabilities", level: "Foundations", description: "Compare unsafe HTML insertion with safe text rendering in an isolated frame." },
  { id: "headers", title: "HTTP header clinic", area: "Cybersecurity", level: "Intermediate", description: "Audit pasted HTTP response headers and inspect concrete hardening gaps." },
  { id: "sql", title: "SQL injection defense", area: "Pentesting fundamentals", level: "Foundations", description: "Observe unsafe query concatenation and a parameterized alternative without a live database." },
  { id: "access", title: "Access-control decisions", area: "Pentesting fundamentals", level: "Intermediate", description: "Test least-privilege authorization outcomes against a local policy." },
  { id: "codec", title: "UTF-8 encoding lab", area: "Developer essentials", level: "Foundations", description: "Encode and decode UTF-8, Base64 and hex locally with strict validation." },
  { id: "urls", title: "URL anatomy clinic", area: "Web security", level: "Foundations", description: "Break down a URL safely without visiting it or displaying secret values." },
  { id: "jwt", title: "JWT structure inspector", area: "Identity & auth", level: "Intermediate", description: "Inspect JWT header and claim names without trusting or verifying its signature." },
  { id: "redact", title: "Sensitive-log redaction", area: "Defensive operations", level: "Intermediate", description: "Practice pattern-based removal of credentials from training logs." },
  { id: "sha", title: "SHA-256 text fingerprint", area: "Data integrity", level: "Foundations", description: "Calculate a text digest locally using browser Web Crypto, without upload." },
  { id: "subnet", title: "IPv4 subnet calculator", area: "Network fundamentals", level: "Intermediate", description: "Compute IPv4 network, mask, broadcast, and assignable ranges locally." },
  { id: "chmod", title: "UNIX permissions trainer", area: "Linux security", level: "Foundations", description: "Simulate octal permission bits and umask without modifying files." },
  { id: "csp", title: "CSP policy lint", area: "Web hardening", level: "Intermediate", description: "Review pasted Content-Security-Policy directives for common risky configurations." },
  { id: "cors", title: "CORS response trainer", area: "API security", level: "Intermediate", description: "Simulate a bounded browser response-sharing check from pasted CORS headers." },
  { id: "cookie", title: "Cookie attribute clinic", area: "Session security", level: "Intermediate", description: "Inspect synthetic Set-Cookie attributes without showing the cookie value." },
  { id: "dns", title: "DNS zone record clinic", area: "Network fundamentals", level: "Intermediate", description: "Check A, CNAME, MX and TXT training records without querying DNS." },
  { id: "http", title: "HTTP request framing review", area: "Web security", level: "Intermediate", description: "Review offline HTTP/1.x request framing and ambiguous headers." },
  { id: "securitytxt", title: "Security.txt review", area: "Security disclosure", level: "Foundations", description: "Inspect security-contact metadata without visiting or messaging the site." },
  { id: "events", title: "Security event correlation", area: "Defensive operations", level: "Intermediate", description: "Correlate synthetic login events and spot bounded timing patterns." },
  { id: "tokens", title: "Secure random token generator", area: "Crypto basics", level: "Intermediate", description: "Generate fresh local random bytes using browser Web Crypto." },
  { id: "ipv6", title: "IPv6 subnet calculator", area: "Network fundamentals", level: "Intermediate", description: "Calculate IPv6 network boundaries and address space with exact 128-bit arithmetic." },
  { id: "cache", title: "HTTP cache policy clinic", area: "Web defense", level: "Intermediate", description: "Inspect Cache-Control response directives and confidential-data caching risks locally." },
  { id: "spf", title: "SPF record linting", area: "Email security", level: "Intermediate", description: "Review simplified SPF TXT mechanisms and unsafe mail-policy choices without querying DNS." },
  { id: "ratelimit", title: "Rate-limit token bucket", area: "API reliability", level: "Intermediate", description: "Simulate actual local token bucket replenishment and allow/deny outcomes." },
  { id: "sri", title: "Subresource Integrity generator", area: "Web integrity", level: "Intermediate", description: "Compute real SHA-256, SHA-384 or SHA-512 SRI hashes of local text with Web Crypto." },
  { id: "pkce", title: "OAuth PKCE S256 workbench", area: "Identity security", level: "Intermediate", description: "Derive genuine SHA-256 OAuth PKCE challenges and generate fresh secure verifiers locally." },
  { id: "hmac", title: "HMAC message integrity lab", area: "Cryptographic integrity", level: "Intermediate", description: "Sign and verify synthetic messages with real Web Crypto HMAC-SHA256." },
  { id: "cidrcheck", title: "IPv4 and IPv6 CIDR membership", area: "Network fundamentals", level: "Intermediate", description: "Check whether an address belongs to a CIDR block without network probes." },
  { id: "hsts", title: "HSTS transport policy clinic", area: "Web hardening", level: "Intermediate", description: "Review HTTP Strict-Transport-Security directives without contacting a website." },
  { id: "dmarc", title: "DMARC email defense clinic", area: "Email security", level: "Intermediate", description: "Inspect synthetic DMARC policy, alignment and enforcement coverage without DNS." },
  { id: "pbkdf2", title: "PBKDF2 key derivation", area: "Cryptographic fundamentals", level: "Intermediate", description: "Derive real PBKDF2-HMAC-SHA256 bytes using a new random salt." },
  { id: "aesgcm", title: "AES-GCM authenticated encryption", area: "Cryptographic integrity", level: "Intermediate", description: "Encrypt, decrypt and reject modified training ciphertext with ephemeral AES-256-GCM." },
  { id: "totp", title: "TOTP one-time code calculator", area: "Identity security", level: "Intermediate", description: "Compute RFC 6238 training OTPs with real Web Crypto HMAC and a specified timestamp." },
  { id: "origins", title: "Browser origin comparison", area: "Web security", level: "Foundations", description: "Compare HTTP(S) URL origins without fetching DNS or revealing query values." },
  { id: "csvsafe", title: "CSV formula neutralizer", area: "Data safety", level: "Intermediate", description: "Quote synthetic CSV cell values and neutralize common spreadsheet formula triggers." },
  { id: "hkdf", title: "HKDF-SHA256 key derivation", area: "Cryptographic fundamentals", level: "Advanced", description: "Derive real context-separated bytes with the browser Web Crypto HKDF primitive." },
  { id: "ecdsa", title: "ECDSA P-256 signature verification", area: "Digital signatures", level: "Advanced", description: "Create an ephemeral asymmetric signature and verify authentic and modified messages." },
  { id: "aesaad", title: "AES-GCM additional-data integrity", area: "Authenticated encryption", level: "Advanced", description: "Encrypt with authenticated context and reject changed associated data or ciphertext." },
  { id: "jsonmask", title: "Structured JSON credential redaction", area: "Data privacy", level: "Intermediate", description: "Mask known sensitive JSON key names with bounded nested parsing, without uploading." },
  { id: "jsonhash", title: "Deterministic JSON SHA-256 fingerprint", area: "Data integrity", level: "Advanced", description: "Hash sorted-key JSON locally and compare genuine SHA-256 digests." },
]);

export const sampleHeaders = [
  "HTTP/1.1 200 OK",
  "Content-Type: text/html; charset=utf-8",
  "X-Content-Type-Options: nosniff",
  "Set-Cookie: session=training-only; Path=/; Secure; HttpOnly; SameSite=Lax",
].join("\n");

const trainingCsp = [
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  "img-src data:",
  "font-src data:",
  "connect-src 'none'",
  "object-src 'none'",
  "frame-src 'none'",
  "worker-src 'none'",
  "form-action 'none'",
  "base-uri 'none'",
].join("; ");

/**
 * Only ever mount this document in <iframe sandbox="allow-scripts">.
 * The iframe has an opaque origin, and its own CSP blocks external fetches.
 */
export function buildPlaygroundDocument({ html = "", css = "", js = "", beforeBodyScript = "" } = {}) {
  const escapedCss = String(css).replace(/<\/style/gi, "<\\/style");
  const escapedJs = String(js).replace(/<\/script/gi, "<\\/script");
  return [
    "<!doctype html><html><head><meta charset=\"utf-8\">",
    "<meta http-equiv=\"Content-Security-Policy\" content=\"" + trainingCsp + "\">",
    "<meta name=\"referrer\" content=\"no-referrer\">",
    "<style>body{font-family:system-ui,sans-serif;margin:20px;color:#172033;}",
    escapedCss,
    "</style>",
    ...(beforeBodyScript ? ["<script>", String(beforeBodyScript).replace(/<\/script/gi, "<\\/script"), "</script>"] : []),
    "</head><body>",
    String(html),
    "<script>", escapedJs, "</script></body></html>",
  ].join("");
}

export function buildDomXssDocument(value, unsafe = false) {
  // Encode < to prevent prematurely closing the inline demonstration script.
  const quotedValue = JSON.stringify(String(value)).replace(/</g, "\\u003c");
  const operation = unsafe ? "output.innerHTML = input;" : "output.textContent = input;";
  return buildPlaygroundDocument({
    html: '<div id="output" aria-live="polite"></div>',
    css: "#output{min-height:70px;border:1px solid #cbd5e1;padding:14px;border-radius:8px;overflow-wrap:anywhere;}",
    js: "const input = " + quotedValue + ";const output = document.getElementById('output');" + operation,
  });
}

export function parseResponseHeaders(text) {
  const map = new Map();
  for (const row of String(text).split(/\r?\n/)) {
    const colon = row.indexOf(":");
    if (colon <= 0) continue;
    const name = row.slice(0, colon).trim().toLowerCase();
    if (!/^[a-z0-9-]+$/.test(name)) continue;
    const value = row.slice(colon + 1).trim();
    map.set(name, [...(map.get(name) || []), value]);
  }
  return map;
}

export function auditResponseHeaders(text) {
  const headers = parseResponseHeaders(text);
  if (headers.size === 0) return { error: "Paste valid HTTP response headers, one per line.", checks: [] };
  const values = (name) => headers.get(name) || [];
  const single = (name) => values(name).length === 1 ? values(name)[0].trim() : "";
  const csp = single("content-security-policy");
  const hsts = single("strict-transport-security");
  const frame = single("x-frame-options").toLowerCase();
  const referrer = single("referrer-policy").toLowerCase();
  const cspDirectives = csp.split(";").map((part) => part.trim()).filter(Boolean);
  const frameAncestors = cspDirectives.find((part) => /^frame-ancestors(?:\s|$)/i.test(part));
  // A bare frame-ancestors directive or a wildcard is not a meaningful restriction.
  const restrictedAncestors = frameAncestors && /^frame-ancestors\s+(?!\s*$)/i.test(frameAncestors) &&
    !/^frame-ancestors\s+\*(?:\s|$)/i.test(frameAncestors);
  const hstsAges = [...hsts.matchAll(/(?:^|;)\s*max-age\s*=\s*(\d+)\s*(?=;|$)/gi)];
  const validHsts = values("strict-transport-security").length === 1 &&
    hstsAges.length === 1 && Number(hstsAges[0][1]) >= 31536000;
  const validReferrers = new Set([
    "no-referrer", "no-referrer-when-downgrade", "same-origin", "origin",
    "strict-origin", "origin-when-cross-origin", "strict-origin-when-cross-origin",
  ]);
  const checks = [
    {
      name: "Content Security Policy",
      passed: !!csp && cspDirectives.some((part) => /^default-src\s+\S/i.test(part)),
      detail: csp ? "Check CSP directives, sources and exceptions manually. A present header is not proof of safety; this check expects a default-src directive." : "Supply a Content-Security-Policy with an appropriate default-src directive.",
    },
    {
      name: "Content-type sniffing",
      passed: single("x-content-type-options").toLowerCase() === "nosniff",
      detail: "Provide exactly one X-Content-Type-Options: nosniff header.",
    },
    {
      name: "HTTPS transport policy",
      passed: validHsts,
      detail: "Provide a single Strict-Transport-Security header with one max-age of at least one year. This offline check cannot verify HTTPS delivery.",
    },
    {
      name: "Embedding protection",
      passed: !!restrictedAncestors || /^(deny|sameorigin)$/.test(frame),
      detail: "Restrict framing using a non-wildcard frame-ancestors policy or X-Frame-Options DENY/SAMEORIGIN. Check effective browser behavior manually.",
    },
    {
      name: "Referrer policy",
      passed: validReferrers.has(referrer),
      detail: "Use a recognized privacy-conscious Referrer-Policy; unsafe-url, unrecognized and duplicate headers do not pass this clinic.",
    },
  ];
  const cookies = values("set-cookie");
  if (cookies.length) {
    const weak = cookies.filter((cookie) => {
      const secure = /(?:^|;)\s*secure\s*(?:;|$)/i.test(cookie);
      const httpOnly = /(?:^|;)\s*httponly\s*(?:;|$)/i.test(cookie);
      const sameSites = [...cookie.matchAll(/(?:^|;)\s*samesite\s*=\s*(strict|lax|none)\s*(?=;|$)/gi)];
      const allSameSiteAttributes = [...cookie.matchAll(/(?:^|;)\s*samesite\s*=/gi)];
      return !secure || !httpOnly || sameSites.length !== 1 || allSameSiteAttributes.length !== 1 ||
        (sameSites[0][1].toLowerCase() === "none" && !secure);
    });
    checks.push({
      name: "Cookie attributes",
      passed: weak.length === 0,
      detail: weak.length ? weak.length + " cookie(s) need review for Secure, HttpOnly and one valid SameSite attribute (HttpOnly may be inappropriate for some non-session cookies)." : "Supplied cookies include Secure, HttpOnly, and a single valid SameSite value.",
    });
  }
  return { error: null, checks };
}

export function sqlQueryComparison(email) {
  const value = String(email);
  return {
    concatenated: "SELECT id, email FROM users WHERE email = '" + value + "';",
    parameterized: "SELECT id, email FROM users WHERE email = $1;",
    values: [value],
  };
}

const grants = Object.freeze({
  viewer: ["read"],
  editor: ["read", "edit"],
  admin: ["read", "edit", "delete"],
});

export function evaluateAccess(role, action) {
  if (!Object.prototype.hasOwnProperty.call(grants, role)) throw new Error("Unknown role");
  if (!["read", "edit", "delete"].includes(action)) throw new Error("Unknown action");
  return { allowed: grants[role].includes(action), role, action };
}
