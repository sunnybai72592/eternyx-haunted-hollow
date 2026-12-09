// Offline compatibility projection only. Never call a provider with this output.
import { validateRequest, selectOfflineRoute, validateResult } from "./intelligence-contract.mjs";

/**
 * Project the reviewed synthetic text fixture onto the legacy AIChatCompletionInput
 * shape. This deliberately has no transport, adapter, billing or execution hook.
 * An empty system prompt represents absence of a system message in the fixture.
 * The legacy shape cannot carry the contract's output-token or monetary limits,
 * so this projection is evidence of shape compatibility, not dispatch permission.
 */
export function projectOfflineChatInput(request) {
  const input = validateRequest(request);
  selectOfflineRoute(input);
  if (input.capability !== "text") throw Error("INTELLIGENCE_LEGACY_TEXT_ONLY");
  const messages = input.messages.slice();
  const systemPrompt = messages[0].role === "system" ? messages.shift().content : "";
  const userMessage = messages.pop().content;
  return {systemPrompt, userMessage, chatHistory: messages};
}

/** Only completed synthetic text may be projected; errors retain their status. */
export function projectOfflineChatOutput(request, result) {
  projectOfflineChatInput(request);
  const validated = validateResult(request, result);
  if (validated.status !== "complete") throw Error("INTELLIGENCE_LEGACY_INCOMPLETE");
  return validated.output.text;
}
