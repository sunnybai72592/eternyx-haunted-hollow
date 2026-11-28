const HEADER_NAME = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;
const BROWSER_CONTROLLED = new Set(["accept-charset","accept-encoding","access-control-request-headers","access-control-request-method","connection","content-length","cookie","cookie2","date","dnt","expect","host","keep-alive","origin","referer","set-cookie","te","trailer","transfer-encoding","upgrade","via","user-agent"]);
const METHOD_TOKEN = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;

export function parseRequestHeaders(input = "") {
  const headers = [];
  for (const [index, rawLine] of input.split(/\r?\n/).entries()) {
    const line = rawLine.trim();
    if (!line) continue;
    const separator = line.indexOf(":");
    if (separator <= 0) throw new Error(`Header line ${index + 1} must use the format Name: value.`);
    const name = line.slice(0, separator).trim();
    const value = line.slice(separator + 1).trim();
    if (!HEADER_NAME.test(name)) throw new Error(`Header line ${index + 1} has an invalid header name.`);
    if (/[\r\n]/.test(value)) throw new Error(`Header line ${index + 1} contains an invalid header value.`);
    const lower = name.toLowerCase();
    if (BROWSER_CONTROLLED.has(lower) || lower.startsWith("proxy-") || lower.startsWith("sec-")) {
      throw new Error(`Header line ${index + 1} is controlled or restricted by the browser.`);
    }
    if (["x-http-method","x-http-method-override","x-method-override"].includes(lower) && /(?:^|,)\s*(?:CONNECT|TRACE|TRACK)\s*(?:,|$)/i.test(value)) {
      throw new Error(`Header line ${index + 1} contains a forbidden method override.`);
    }
    headers.push([name, value]);
  }
  try {
    new Headers(headers);
  } catch {
    throw new Error("One or more request headers are invalid for the Fetch API.");
  }
  return headers;
}

export function validateApiRequest({ url, method = "GET", headers = "", body = "" }) {
  const normalizedMethod = String(method).trim().toUpperCase();
  if (!METHOD_TOKEN.test(normalizedMethod)) throw new Error("Enter a valid HTTP method token.");
  if (["CONNECT","TRACE","TRACK"].includes(normalizedMethod)) throw new Error("This HTTP method is forbidden by browser Fetch.");
  let parsedUrl;
  try {
    parsedUrl = new URL(String(url).trim());
  } catch {
    throw new Error("Enter a complete URL, including https:// or http://.");
  }
  if (!["http:", "https:"].includes(parsedUrl.protocol)) {
    throw new Error("Only HTTP and HTTPS request URLs are supported.");
  }
  if (parsedUrl.username || parsedUrl.password) {
    throw new Error("Do not embed credentials in the URL. Use an Authorization header instead.");
  }
  parsedUrl.hash = "";
  const parsedHeaders = parseRequestHeaders(headers);
  const requestBody = String(body ?? "");
  if (["GET", "HEAD"].includes(normalizedMethod) && requestBody.length) {
    throw new Error(`${normalizedMethod} requests cannot include a body in this workbench.`);
  }
  return { url: parsedUrl.href, method: normalizedMethod, headers: parsedHeaders, body: requestBody };
}

function shellQuote(value) {
  return "'" + String(value).replace(/'/g, "'\\''") + "'";
}

export function buildCurlCommand(request) {
  const validated = validateApiRequest(request);
  const parts = ["curl", "--request", shellQuote(validated.method), "--globoff", "--url", shellQuote(validated.url)];
  for (const [name, value] of validated.headers) {
    parts.push("--header", shellQuote(`${name}: ${value}`));
  }
  if (validated.body && !["GET", "HEAD"].includes(validated.method)) {
    parts.push("--data-raw", shellQuote(validated.body));
  }
  return parts.join(" ");
}

export function formatApiResponseBody(body, contentType = "") {
  if (!body) return "";
  if (/json/i.test(contentType)) {
    try { return JSON.stringify(JSON.parse(body), null, 2); } catch { return body; }
  }
  return body;
}
