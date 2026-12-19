// The tools Claude can use, and which ones need the user's tap before they run.
import * as G from "./google.js";

export const TOOLS = [
  {
    name: "list_events",
    description: "List calendar events between two dates. Use ISO 8601 datetimes with the user's UTC offset.",
    input_schema: { type: "object", properties: { time_min: { type: "string" }, time_max: { type: "string" }, query: { type: "string", description: "Optional text to search in events" } }, required: ["time_min", "time_max"] },
  },
  {
    name: "find_free_slots",
    description: "Find free time slots of a given length between two dates, within working hours.",
    input_schema: { type: "object", properties: { time_min: { type: "string" }, time_max: { type: "string" }, duration_minutes: { type: "integer" }, day_start_hour: { type: "integer", default: 9 }, day_end_hour: { type: "integer", default: 18 } }, required: ["time_min", "time_max", "duration_minutes"] },
  },
  {
    name: "create_event",
    description: "Create a calendar event and invite attendees. The user is shown an approval card before it is created.",
    input_schema: { type: "object", properties: { title: { type: "string" }, start: { type: "string" }, end: { type: "string" }, attendees: { type: "array", items: { type: "string" } }, description: { type: "string" }, location: { type: "string" }, add_video_call: { type: "boolean" } }, required: ["title", "start", "end"] },
  },
  {
    name: "update_event",
    description: "Move or change an existing event (use the id from list_events). The user approves first.",
    input_schema: { type: "object", properties: { event_id: { type: "string" }, title: { type: "string" }, start: { type: "string" }, end: { type: "string" }, description: { type: "string" }, location: { type: "string" } }, required: ["event_id"] },
  },
  {
    name: "delete_event",
    description: "Cancel an event (use the id from list_events). The user approves first.",
    input_schema: { type: "object", properties: { event_id: { type: "string" }, title: { type: "string", description: "Event title, shown on the approval card" } }, required: ["event_id"] },
  },
  {
    name: "search_emails",
    description: "Search Gmail using Gmail search syntax (e.g. 'is:unread newer_than:3d', 'from:sara@x.com', 'in:sent'). Returns sender, subject, date, snippet and ids.",
    input_schema: { type: "object", properties: { query: { type: "string" }, max: { type: "integer", default: 10 } }, required: ["query"] },
  },
  {
    name: "read_email",
    description: "Read the full text of one email by id.",
    input_schema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
  },
  {
    name: "send_email",
    description: "Send an email. To reply in a thread, pass reply_to_message_id (the id of the email being answered). The user sees the email and approves before it is sent.",
    input_schema: { type: "object", properties: { to: { type: "string" }, cc: { type: "string" }, subject: { type: "string" }, body: { type: "string" }, reply_to_message_id: { type: "string" } }, required: ["to", "subject", "body"] },
  },
  {
    name: "create_draft",
    description: "Save an email as a Gmail draft without sending it.",
    input_schema: { type: "object", properties: { to: { type: "string" }, cc: { type: "string" }, subject: { type: "string" }, body: { type: "string" }, reply_to_message_id: { type: "string" } }, required: ["to", "subject", "body"] },
  },
  {
    name: "get_rules",
    description: "Read the user's saved Secretary Rules (stored on their phone). Returns null if there are none yet.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "save_rules",
    description: "Save the user's Secretary Rules page on their phone, after they approved it. Replaces the previous rules.",
    input_schema: { type: "object", properties: { rules: { type: "string", description: "The full rules page" } }, required: ["rules"] },
  },
];

// Tools that change things for other people or the calendar: the app shows an approval card first.
export const NEEDS_APPROVAL = new Set(["create_event", "update_event", "delete_event", "send_email"]);

// Friendly status line while a tool runs
export const STATUS = {
  list_events: "Checking your calendar…",
  find_free_slots: "Looking for free time…",
  search_emails: "Looking through your email…",
  read_email: "Reading the email…",
  create_draft: "Saving the draft…",
  create_event: "Adding it to your calendar…",
  update_event: "Updating the event…",
  delete_event: "Cancelling the event…",
  send_email: "Sending…",
  get_rules: "Reading your rules…",
  save_rules: "Saving your rules…",
};

const RULES_KEY = "secretaryRules";
export function rulesTool(name, input) {
  try {
    if (name === "get_rules") return { rules: localStorage.getItem(RULES_KEY) };
    localStorage.setItem(RULES_KEY, input.rules);
    return { saved: true };
  } catch { return { error: "Storage isn't available on this device." }; }
}

function freeSlots(busy, { time_min, time_max, duration_minutes, day_start_hour = 9, day_end_hour = 18 }) {
  const dur = duration_minutes * 60000;
  const out = [];
  const end = new Date(time_max);
  const day = new Date(time_min);
  day.setHours(0, 0, 0, 0);
  const b = busy.map((x) => [Date.parse(x.start), Date.parse(x.end)]);
  for (; day < end && out.length < 12; day.setDate(day.getDate() + 1)) {
    if (day.getDay() === 0 || day.getDay() === 6) continue;
    let t = Math.max(new Date(day).setHours(day_start_hour, 0, 0, 0), Date.parse(time_min), Date.now());
    t = Math.ceil(t / 1800000) * 1800000; // start on the half hour
    const stop = new Date(day).setHours(day_end_hour, 0, 0, 0);
    while (t + dur <= stop && out.length < 12) {
      const clash = b.find(([s, e]) => t < e && t + dur > s);
      if (clash) { t = Math.ceil(clash[1] / 1800000) * 1800000; continue; }
      out.push({ start: new Date(t).toISOString(), end: new Date(t + dur).toISOString() });
      t += Math.max(dur, 3600000); // spread options out
    }
  }
  return out;
}

export async function runTool(name, input) {
  switch (name) {
    case "list_events": return G.listEvents(input);
    case "find_free_slots": return freeSlots(await G.freeBusy(input), input);
    case "create_event": return G.createEvent(input);
    case "update_event": return G.updateEvent(input);
    case "delete_event": return G.deleteEvent(input);
    case "search_emails": return G.searchEmails(input);
    case "read_email": return G.readEmail(input);
    case "send_email": return G.sendEmail(input);
    case "create_draft": return G.createDraft(input);
    case "get_rules": case "save_rules": return rulesTool(name, input);
    default: throw new Error(`Unknown tool ${name}`);
  }
}
