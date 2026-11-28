import { sanitizedApiLocation } from "./apiWorkspaceUtils.mjs";
import { normalizeJsonContract, inspectJsonContract } from "./projectApiJsonContract.mjs";

export const PROJECT_API_SUITE_KEY = "eternyx:developer-project-api-suites:v1";
export const PROJECT_API_REPORT_SCHEMA = "eternyx-project-api-report-v1";
export const PROJECT_API_IMPORT_SCHEMA = "eternyx-project-api-suite-v1";
export const MAX_PROJECT_SCENARIOS = 8;
export const MAX_TOTAL_SCENARIOS = 30;
const PROJECT_ID = /^[a-z0-9-]{1,64}$/i;
const SCENARIO_ID = /^[a-z0-9-]{1,64}$/i;
const MAX_RUNTIME_MS = 20_000;
export const PROJECT_API_CONTENT_TYPES = Object.freeze(["any", "json", "html", "text"]);
const CONTENT_TYPES = new Set(PROJECT_API_CONTENT_TYPES);
function contentTypeExpectation(value) {
  if (value === undefined || value === "any") return "any";
  if (!CONTENT_TYPES.has(value)) throw new Error("Unsupported response content-type expectation.");
  return value;
}
function checkResponseType(response, expected) {
  if (expected === "any") return "not-requested";
  const raw = response.headers?.get?.("content-type");
  if (typeof raw !== "string" || !raw.trim()) return "unavailable";
  const mime = raw.split(";")[0].trim().toLowerCase();
  const matches = expected === "json" ? mime === "application/json" || /^application\/[a-z0-9!#$&^_.+-]+\+json$/.test(mime)
    : expected === "html" ? mime === "text/html" : mime === "text/plain";
  return matches ? "passed" : "mismatch";
}
export function projectApiSuiteSignature(scenarios) {
  return JSON.stringify(scenarios.map(normalizeProjectApiScenario));
}
export function isProjectApiRunComplete(scenarios, results) {
  if (!Array.isArray(scenarios) || !Array.isArray(results) || !scenarios.length ||
      scenarios.length !== results.length) return false;
  return scenarios.every((scenario, i) => results[i]?.scenarioId === scenario.id &&
    results[i].reason !== "cancelled");
}

function projectId(value) {
  if (typeof value !== "string" || !PROJECT_ID.test(value)) throw new Error("Save a valid local project before linking API checks.");
  return value;
}

export function normalizeProjectApiScenario(item) {
  if (!item || typeof item !== "object" || Array.isArray(item)) throw new Error("Invalid API scenario.");
  const id = typeof item.id === "string" && SCENARIO_ID.test(item.id) ? item.id : "";
  const linkedProjectId = projectId(item.projectId);
  const name = typeof item.name === "string" ? item.name.trim() : "";
  if (!name || name.length > 72) throw new Error("Scenario name must contain 1–72 characters.");
  const method = String(item.method || "GET").toUpperCase();
  if (!["GET", "HEAD"].includes(method)) throw new Error("Only GET and HEAD are supported for API smoke checks.");
  const url = sanitizedApiLocation(item.url);
  if (url.startsWith("{{")) throw new Error("Use a complete HTTP(S) URL; runtime variables are not persisted in project suites.");
  // URL query and fragment are omitted from persisted scenarios, including import.
  const expectedStatus = Number(item.expectedStatus);
  if (!Number.isInteger(expectedStatus) || expectedStatus < 100 || expectedStatus > 599) {
    throw new Error("Expected status must be an HTTP status between 100 and 599.");
  }
  const maxDurationMs = Number(item.maxDurationMs);
  if (!Number.isInteger(maxDurationMs) || maxDurationMs < 1 || maxDurationMs > MAX_RUNTIME_MS) {
    throw new Error("Maximum response time must be 1–20000 ms.");
  }
  const expectedContentType = contentTypeExpectation(item.expectedContentType);
  const jsonContract = normalizeJsonContract(item.jsonContract);
  if (jsonContract && (method !== "GET" || expectedContentType !== "json")) {
    throw new Error("JSON field checks require GET with an expected JSON content type.");
  }
  return { id, projectId: linkedProjectId, name, method, url, expectedStatus, maxDurationMs,
    ...(expectedContentType === "any" ? {} : { expectedContentType }),
    ...(jsonContract ? { jsonContract } : {}) };
}

export function normalizeProjectApiScenarios(value, validProjectIds) {
  if (!Array.isArray(value)) return [];
  const projects = validProjectIds ? new Set(validProjectIds) : null;
  const ids = new Set();
  const perProject = new Map();
  const clean = [];
  for (const item of value.slice(0, MAX_TOTAL_SCENARIOS)) {
    try {
      const scenario = normalizeProjectApiScenario(item);
      if (!scenario.id || ids.has(scenario.id)) continue;
      if (projects && !projects.has(scenario.projectId)) continue;
      const count = perProject.get(scenario.projectId) || 0;
      if (count >= MAX_PROJECT_SCENARIOS) continue;
      ids.add(scenario.id);
      perProject.set(scenario.projectId, count + 1);
      clean.push(scenario);
    } catch { /* Browser storage is untrusted: drop invalid entries. */ }
  }
  return clean;
}

export function addProjectApiScenario(collection, input, projectIds) {
  const safe = normalizeProjectApiScenarios(collection, projectIds);
  const candidate = normalizeProjectApiScenario(input);
  if (!candidate.id) throw new Error("Scenario identifier is required.");
  if (projectIds && !new Set(projectIds).has(candidate.projectId)) throw new Error("Project is not saved in this browser.");
  if (safe.some((item) => item.id === candidate.id)) throw new Error("Duplicate scenario ID.");
  if (safe.filter((item) => item.projectId === candidate.projectId).length >= MAX_PROJECT_SCENARIOS) {
    throw new Error("Maximum 8 scenarios per project.");
  }
  if (safe.length >= MAX_TOTAL_SCENARIOS) throw new Error("Maximum 30 scenarios per browser.");
  return [...safe, candidate];
}

// Mutations retain project identity and preserve unrelated project ordering.
export function updateProjectApiScenario(collection, project, id, patch, projectIds) {
  const safe = normalizeProjectApiScenarios(collection, projectIds);
  const index = safe.findIndex(item => item.projectId === project && item.id === id);
  if (index < 0) throw new Error("Saved scenario no longer exists.");
  const original = safe[index];
  const next = normalizeProjectApiScenario({...original,...patch,id:original.id,projectId:original.projectId});
  return safe.map((item,i)=>i===index?next:item);
}
export function moveProjectApiScenario(collection, project, id, direction, projectIds) {
  if (direction !== -1 && direction !== 1) throw new Error("Invalid sequence direction.");
  const safe = normalizeProjectApiScenarios(collection, projectIds);
  const indices = safe.map((item,i)=>item.projectId===project?i:-1).filter(i=>i>=0);
  const position = indices.findIndex(i=>safe[i].id===id);
  if (position < 0) throw new Error("Saved scenario no longer exists.");
  const target = position + direction;
  if (target < 0 || target >= indices.length) return safe;
  const a=indices[position], b=indices[target];
  [safe[a],safe[b]]=[safe[b],safe[a]];
  return safe;
}
export function duplicateProjectApiScenario(collection, project, id, newId, projectIds) {
  const safe = normalizeProjectApiScenarios(collection, projectIds);
  const original = safe.find(item=>item.projectId===project && item.id===id);
  if (!original) throw new Error("Saved scenario no longer exists.");
  return addProjectApiScenario(safe,{...original,id:newId,name:original.name.slice(0,65)+" (copy)"},projectIds);
}

export function exportProjectApiSuite(collection, id) {
  const linkedId = projectId(id);
  const scenarios = normalizeProjectApiScenarios(collection)
    .filter((item) => item.projectId === linkedId)
    .map(({ name, method, url, expectedStatus, maxDurationMs, expectedContentType, jsonContract }) =>
      ({ name, method, url, expectedStatus, maxDurationMs, ...(expectedContentType ? { expectedContentType } : {}),
        ...(jsonContract ? { jsonContract } : {}) }));
  return JSON.stringify({ schema: PROJECT_API_IMPORT_SCHEMA, scenarios }, null, 2);
}

export function importProjectApiSuite(raw, id, createId) {
  const linkedId = projectId(id);
  if (typeof raw !== "string" || raw.length > 40_000) throw new Error("Suite import exceeds 40 KB.");
  let data;
  try { data = JSON.parse(raw); } catch { throw new Error("Suite import must be valid JSON."); }
  if (!data || data.schema !== PROJECT_API_IMPORT_SCHEMA || !Array.isArray(data.scenarios) ||
      data.scenarios.length > MAX_PROJECT_SCENARIOS) {
    throw new Error("Unsupported suite format or more than 8 scenarios.");
  }
  return data.scenarios.map((item) => normalizeProjectApiScenario({ ...item, projectId: linkedId, id: createId() }));
}

function safeResult(item) {
  const scenarioId = typeof item.scenarioId === "string" && SCENARIO_ID.test(item.scenarioId) ? item.scenarioId : "";
  const method = ["GET", "HEAD"].includes(item.method) ? item.method : "GET";
  const status = Number.isInteger(item.status) && item.status >= 100 && item.status <= 599 ? item.status : null;
  const elapsedMs = Number.isFinite(item.elapsedMs) && item.elapsedMs >= 0 ? Math.min(Math.round(item.elapsedMs), MAX_RUNTIME_MS + 1000) : 0;
  const contentTypeCheck = ["passed", "mismatch", "unavailable", "not-requested"].includes(item.contentTypeCheck)
    ? item.contentTypeCheck : "not-requested";
  const jsonCheck = ["passed","missing","type-mismatch","invalid-json","body-too-large","not-run"].includes(item.jsonCheck)
    ? item.jsonCheck : undefined;
  const reason = ["passed", "status-mismatch", "slow-response", "network-or-cors-error", "timed-out", "cancelled", "content-type-mismatch", "content-type-unavailable", "json-contract-failed"].includes(item.reason)
    ? item.reason : "network-or-cors-error";
  const passed = item.passed === true && reason === "passed" && status !== null &&
    !["mismatch","unavailable"].includes(contentTypeCheck) && (!jsonCheck || jsonCheck === "passed");
  const origin = sanitizedApiLocation(item.origin, { originOnly: true });
  return { scenarioId, method, origin, status, elapsedMs, passed, reason,
    ...(contentTypeCheck === "not-requested" ? {} : { contentTypeCheck }), ...(jsonCheck ? { jsonCheck } : {}) };
}

export function summarizeProjectApiResults(results) {
  const completed = results.filter((item) => item.reason !== "cancelled");
  return { total: results.length, passed: completed.filter((item) => item.passed).length,
    failed: completed.filter((item) => !item.passed).length, cancelled: results.length - completed.length };
}

export function exportProjectApiReport(results) {
  if (!Array.isArray(results) || results.length > MAX_PROJECT_SCENARIOS) throw new Error("Report must contain at most 8 results.");
  const cases = results.map(safeResult);
  return JSON.stringify({ schema: PROJECT_API_REPORT_SCHEMA, generatedAt: new Date().toISOString(),
    summary: summarizeProjectApiResults(cases), cases }, null, 2);
}

export async function runProjectApiSuite(scenarios, options = {}) {
  if (!Array.isArray(scenarios) || scenarios.length === 0 || scenarios.length > MAX_PROJECT_SCENARIOS) {
    throw new Error("Select 1–8 saved scenarios.");
  }
  const normalized = scenarios.map(normalizeProjectApiScenario);
  if (normalized.some(s => !s.id || s.projectId !== normalized[0].projectId) || new Set(normalized.map(s => s.id)).size !== normalized.length) {
    throw new Error("Run one saved project with unique scenario identifiers.");
  }
  if (options.stopOnFailure !== undefined && typeof options.stopOnFailure !== "boolean") throw new Error("Invalid execution policy.");
  const fetcher = options.fetcher || fetch;
  const notify = typeof options.onProgress === "function" ? options.onProgress : () => {};
  const now = typeof options.now === "function" ? options.now : () => performance.now();
  const signal = options.signal;
  const results = [];
  for (const scenario of normalized) {
    if (signal?.aborted) break;
    const timer = new AbortController();
    const abort = () => timer.abort();
    signal?.addEventListener("abort", abort, { once: true });
    const timeout = setTimeout(() => timer.abort(), scenario.maxDurationMs);
    const started = now();
    let row;
    try {
      const response = await fetcher(scenario.url, {
        method: scenario.method,
        mode: "cors",
        credentials: "omit",
        redirect: "error",
        cache: "no-store",
        referrerPolicy: "no-referrer",
        signal: timer.signal,
      });
      if (timer.signal.aborted || signal?.aborted) {
        try { void response.body?.cancel().catch(() => {}); } catch { /* already closed */ }
        throw new DOMException("Request aborted", "AbortError");
      }
      const contentTypeCheck = checkResponseType(response, scenario.expectedContentType || "any");
      let jsonCheck = scenario.jsonContract ? "not-run" : undefined;
      if (scenario.jsonContract && response.status === scenario.expectedStatus && contentTypeCheck === "passed" &&
          !timer.signal.aborted && !signal?.aborted) {
        jsonCheck = await inspectJsonContract(response, scenario.jsonContract, timer.signal);
      } else {
        try { void response.body?.cancel().catch(() => {}); } catch { /* body may already be closed */ }
      }
      const elapsedMs = Math.max(0, Math.round(now() - started));
      const reason = signal?.aborted ? "cancelled" : timer.signal.aborted ? "timed-out"
        : response.status !== scenario.expectedStatus ? "status-mismatch"
        : elapsedMs > scenario.maxDurationMs ? "slow-response"
        : contentTypeCheck === "mismatch" ? "content-type-mismatch"
        : contentTypeCheck === "unavailable" ? "content-type-unavailable"
        : jsonCheck && jsonCheck !== "passed" ? "json-contract-failed" : "passed";
      row = { scenarioId: scenario.id, method: scenario.method, origin: new URL(scenario.url).origin,
        status: response.status, elapsedMs, passed: reason === "passed", reason, contentTypeCheck, jsonCheck };
    } catch {
      row = { scenarioId: scenario.id, method: scenario.method, origin: new URL(scenario.url).origin,
        status: null, elapsedMs: Math.max(0, Math.round(now() - started)), passed: false,
        reason: signal?.aborted ? "cancelled" : timer.signal.aborted ? "timed-out" : "network-or-cors-error",
        ...(scenario.jsonContract ? { jsonCheck:"not-run" } : {}) };
    } finally {
      clearTimeout(timeout);
      signal?.removeEventListener("abort", abort);
    }
    const safe = safeResult(row);
    results.push(safe);
    notify(safe, [...results]);
    if (signal?.aborted || (options.stopOnFailure && !safe.passed)) break;
  }
  return results;
}
