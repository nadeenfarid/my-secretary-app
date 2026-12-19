// Google sign-in (runs on the phone, no server) and small helpers for Calendar and Gmail.
import { CONFIG, GOOGLE_SCOPES } from "./config.js";

let tokenClient = null;
let token = null; // { access_token, expires_at }

const store = {
  get() { try { return JSON.parse(localStorage.getItem("gtoken") || "null"); } catch { return null; } },
  set(t) { try { localStorage.setItem("gtoken", JSON.stringify(t)); } catch {} },
  clear() { try { localStorage.removeItem("gtoken"); } catch {} },
};

function loadGis() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.onload = resolve;
    s.onerror = () => reject(new Error("Couldn't load Google sign-in. Check your connection."));
    document.head.appendChild(s);
  });
}

export function isConnected() {
  token = token || store.get();
  return !!token;
}

// Opens Google's own sign-in window. Must be called from a tap.
export async function connectGoogle({ silent = false } = {}) {
  await loadGis();
  return new Promise((resolve, reject) => {
    tokenClient = google.accounts.oauth2.initTokenClient({
      client_id: CONFIG.GOOGLE_CLIENT_ID,
      scope: GOOGLE_SCOPES,
      callback: (resp) => {
        if (resp.error) return reject(new Error(resp.error_description || resp.error));
        token = { access_token: resp.access_token, expires_at: Date.now() + (resp.expires_in - 60) * 1000 };
        store.set(token);
        resolve(token);
      },
      error_callback: (e) => reject(new Error(e?.message || "Google sign-in was closed.")),
    });
    tokenClient.requestAccessToken({ prompt: silent ? "" : "consent" });
  });
}

export function disconnectGoogle() {
  const t = token || store.get();
  if (t && window.google?.accounts?.oauth2) google.accounts.oauth2.revoke(t.access_token, () => {});
  token = null;
  store.clear();
}

// Google tokens last about an hour. When one expires we ask Google again quietly.
async function accessToken() {
  token = token || store.get();
  if (!token) throw new Error("NOT_CONNECTED");
  if (Date.now() > token.expires_at) {
    try { await connectGoogle({ silent: true }); }
    catch { throw new Error("GOOGLE_EXPIRED"); }
  }
  return token.access_token;
}

async function gfetch(url, opts = {}) {
  const res = await fetch(url, {
    ...opts,
    headers: { Authorization: `Bearer ${await accessToken()}`, "Content-Type": "application/json", ...(opts.headers || {}) },
  });
  if (res.status === 401) { store.clear(); token = null; throw new Error("GOOGLE_EXPIRED"); }
  if (res.status === 204) return {};
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error?.message || `Google error ${res.status}`);
  return data;
}

const CAL = "https://www.googleapis.com/calendar/v3";
const GMAIL = "https://gmail.googleapis.com/gmail/v1/users/me";
export const TZ = Intl.DateTimeFormat().resolvedOptions().timeZone;

// ---------- Calendar ----------
export async function listEvents({ time_min, time_max, query }) {
  const p = new URLSearchParams({ timeMin: new Date(time_min).toISOString(), timeMax: new Date(time_max).toISOString(), singleEvents: "true", orderBy: "startTime", maxResults: "50", timeZone: TZ });
  if (query) p.set("q", query);
  const d = await gfetch(`${CAL}/calendars/primary/events?${p}`);
  return (d.items || []).map((e) => ({
    id: e.id, title: e.summary || "(no title)", start: e.start?.dateTime || e.start?.date, end: e.end?.dateTime || e.end?.date,
    location: e.location || undefined, attendees: (e.attendees || []).map((a) => a.email), link: e.hangoutLink || undefined,
  }));
}

export async function freeBusy({ time_min, time_max }) {
  const d = await gfetch(`${CAL}/freeBusy`, { method: "POST", body: JSON.stringify({ timeMin: new Date(time_min).toISOString(), timeMax: new Date(time_max).toISOString(), timeZone: TZ, items: [{ id: "primary" }] }) });
  return d.calendars?.primary?.busy || [];
}

export async function createEvent({ title, start, end, attendees = [], description, location, add_video_call }) {
  const body = { summary: title, description, location, start: { dateTime: start, timeZone: TZ }, end: { dateTime: end, timeZone: TZ }, attendees: attendees.map((email) => ({ email })) };
  if (add_video_call) body.conferenceData = { createRequest: { requestId: crypto.randomUUID(), conferenceSolutionKey: { type: "hangoutsMeet" } } };
  const d = await gfetch(`${CAL}/calendars/primary/events?sendUpdates=all&conferenceDataVersion=1`, { method: "POST", body: JSON.stringify(body) });
  return { id: d.id, link: d.htmlLink, meet: d.hangoutLink };
}

export async function updateEvent({ event_id, title, start, end, description, location }) {
  const body = {};
  if (title) body.summary = title;
  if (description) body.description = description;
  if (location) body.location = location;
  if (start) body.start = { dateTime: start, timeZone: TZ };
  if (end) body.end = { dateTime: end, timeZone: TZ };
  const d = await gfetch(`${CAL}/calendars/primary/events/${encodeURIComponent(event_id)}?sendUpdates=all`, { method: "PATCH", body: JSON.stringify(body) });
  return { id: d.id, link: d.htmlLink };
}

export async function deleteEvent({ event_id }) {
  await gfetch(`${CAL}/calendars/primary/events/${encodeURIComponent(event_id)}?sendUpdates=all`, { method: "DELETE" });
  return { deleted: true };
}

// ---------- Gmail ----------
const b64urlDecode = (s) => {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
};
const b64urlEncode = (str) => {
  const bytes = new TextEncoder().encode(str);
  let bin = ""; bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const header = (msg, name) => msg.payload?.headers?.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value;

function bodyText(payload) {
  const walk = (p) => {
    if (!p) return null;
    if (p.mimeType === "text/plain" && p.body?.data) return b64urlDecode(p.body.data);
    for (const c of p.parts || []) { const t = walk(c); if (t) return t; }
    return null;
  };
  let text = walk(payload);
  if (!text) {
    const html = (function find(p) { if (!p) return null; if (p.mimeType === "text/html" && p.body?.data) return b64urlDecode(p.body.data); for (const c of p.parts || []) { const t = find(c); if (t) return t; } return null; })(payload);
    text = html ? html.replace(/<style[\s\S]*?<\/style>/gi, "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ") : "";
  }
  return text.slice(0, 4000);
}

export async function searchEmails({ query = "in:inbox newer_than:7d", max = 10 }) {
  const list = await gfetch(`${GMAIL}/messages?${new URLSearchParams({ q: query, maxResults: String(Math.min(max, 20)) })}`);
  const ids = (list.messages || []).map((m) => m.id);
  const metas = await Promise.all(ids.map((id) => gfetch(`${GMAIL}/messages/${id}?format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Subject&metadataHeaders=Date`)));
  return metas.map((m) => ({ id: m.id, thread_id: m.threadId, from: header(m, "From"), to: header(m, "To"), subject: header(m, "Subject"), date: header(m, "Date"), snippet: m.snippet, unread: (m.labelIds || []).includes("UNREAD") }));
}

export async function readEmail({ id }) {
  const m = await gfetch(`${GMAIL}/messages/${id}?format=full`);
  return { id: m.id, thread_id: m.threadId, from: header(m, "From"), to: header(m, "To"), cc: header(m, "Cc"), subject: header(m, "Subject"), date: header(m, "Date"), message_id: header(m, "Message-ID"), body: bodyText(m.payload) };
}

const encodeSubject = (s) => (/^[\x00-\x7F]*$/.test(s) ? s : `=?UTF-8?B?${btoa(String.fromCharCode(...new TextEncoder().encode(s)))}?=`);

async function buildRaw({ to, cc, subject, body, reply_to_message_id }) {
  const lines = [`To: ${to}`];
  if (cc) lines.push(`Cc: ${cc}`);
  lines.push(`Subject: ${encodeSubject(subject || "")}`, "MIME-Version: 1.0", "Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: 8bit");
  let threadId;
  if (reply_to_message_id) {
    const orig = await gfetch(`${GMAIL}/messages/${reply_to_message_id}?format=metadata&metadataHeaders=Message-ID&metadataHeaders=References`);
    const mid = header(orig, "Message-ID");
    if (mid) lines.push(`In-Reply-To: ${mid}`, `References: ${[header(orig, "References"), mid].filter(Boolean).join(" ")}`);
    threadId = orig.threadId;
  }
  return { raw: b64urlEncode(lines.join("\r\n") + "\r\n\r\n" + body), threadId };
}

export async function sendEmail(args) {
  const { raw, threadId } = await buildRaw(args);
  const d = await gfetch(`${GMAIL}/messages/send`, { method: "POST", body: JSON.stringify({ raw, threadId }) });
  return { sent: true, id: d.id };
}

export async function createDraft(args) {
  const { raw, threadId } = await buildRaw(args);
  const d = await gfetch(`${GMAIL}/drafts`, { method: "POST", body: JSON.stringify({ message: { raw, threadId } }) });
  return { draft_saved: true, id: d.id };
}

export async function myEmail() {
  const d = await gfetch(`${GMAIL}/profile`);
  return d.emailAddress;
}
