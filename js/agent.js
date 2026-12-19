// Talks to Claude directly from the phone with the user's own API key, and runs the tool loop.
import { CONFIG } from "./config.js";
import { TOOLS, NEEDS_APPROVAL, STATUS } from "./tools.js";

const API = "https://api.anthropic.com/v1/messages";

export class FriendlyError extends Error {}

export async function callClaude(apiKey, body) {
  let res;
  try {
    res = await fetch(API, {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        // Required for calls made straight from a browser with the user's own key
        "anthropic-dangerous-direct-browser-access": "true",
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
    });
  } catch {
    throw new FriendlyError("No connection. Check your internet and try again.");
  }
  const data = await res.json().catch(() => ({}));
  if (res.ok) return data;
  const msg = data.error?.message || "";
  if (res.status === 401) throw new FriendlyError("Your Claude key isn't working. Open Settings and paste it again.");
  if (/credit balance/i.test(msg)) throw new FriendlyError("Your Claude account is out of credit. Add credit in the Claude Console (Settings → Billing), then try again.");
  if (res.status === 429) throw new FriendlyError("Too many requests at once. Wait a minute and try again.");
  if (res.status === 529 || res.status >= 500) throw new FriendlyError("Claude is busy right now. Try again in a moment.");
  throw new FriendlyError(msg || `Something went wrong (${res.status}).`);
}

export async function testKey(apiKey, claude = callClaude) {
  await claude(apiKey, { model: CONFIG.CLAUDE_MODEL, max_tokens: 5, messages: [{ role: "user", content: "Hi" }] });
  return true;
}

function systemPrompt(skill, userEmail) {
  const now = new Date();
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const offset = -now.getTimezoneOffset();
  const off = `${offset >= 0 ? "+" : "-"}${String(Math.floor(Math.abs(offset) / 60)).padStart(2, "0")}:${String(Math.abs(offset) % 60).padStart(2, "0")}`;
  return `${skill}

Context
- Now: ${now.toLocaleString("en-GB", { weekday: "long", year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone: tz })}
- Time zone: ${tz} (UTC${off}). Use this offset in every datetime you pass to tools.
- The user's email address: ${userEmail || "unknown"}`;
}

// Keep the conversation short enough: cut old turns, only at a plain user message.
function trim(messages, max = 24) {
  if (messages.length <= max) return messages;
  let i = messages.length - max;
  while (i < messages.length && !(messages[i].role === "user" && typeof messages[i].content === "string")) i++;
  return messages.slice(i);
}

/**
 * Runs one user request to the end.
 * hooks: onStatus(text), onApproval(toolName, input) -> Promise<{ approved, input }>, onText(text)
 */
export async function runAgent({ apiKey, skill, userEmail, messages, hooks, runTool, claude = callClaude }) {
  let convo = trim(messages);
  for (let step = 0; step < 10; step++) {
    hooks.onStatus("Thinking…");
    const res = await claude(apiKey, {
      model: CONFIG.CLAUDE_MODEL,
      max_tokens: 2000,
      system: systemPrompt(skill, userEmail),
      tools: TOOLS,
      messages: convo,
    });
    convo = [...convo, { role: "assistant", content: res.content }];
    const text = res.content.filter((b) => b.type === "text").map((b) => b.text).join("\n").trim();
    if (text) hooks.onText(text);
    if (res.stop_reason !== "tool_use") return convo;

    const results = [];
    for (const call of res.content.filter((b) => b.type === "tool_use")) {
      let input = call.input;
      if (NEEDS_APPROVAL.has(call.name)) {
        hooks.onStatus(null);
        const decision = await hooks.onApproval(call.name, input);
        if (!decision.approved) {
          results.push({ type: "tool_result", tool_use_id: call.id, content: "The user said no. Nothing was done. Don't retry unless they ask." });
          continue;
        }
        input = decision.input;
      }
      hooks.onStatus(STATUS[call.name] || "Working…");
      try {
        const out = await runTool(call.name, input);
        const edited = input !== call.input ? " (the user edited it before approving; this is what was used: " + JSON.stringify(input) + ")" : "";
        results.push({ type: "tool_result", tool_use_id: call.id, content: JSON.stringify(out) + edited });
      } catch (e) {
        if (e.message === "NOT_CONNECTED" || e.message === "GOOGLE_EXPIRED") throw new FriendlyError("GOOGLE_RECONNECT");
        results.push({ type: "tool_result", tool_use_id: call.id, content: `Error: ${e.message}`, is_error: true });
      }
    }
    convo = [...convo, { role: "user", content: results }];
  }
  hooks.onText("That took more steps than expected. Could you say it a bit more simply?");
  return convo;
}
