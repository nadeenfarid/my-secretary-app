// Demo mode: a scripted stand-in for Claude, Gmail and Calendar, so the app can be tried with no keys.
// It runs through the same tool loop and approval cards as the real thing.

const day = (offset, h, m = 0) => { const d = new Date(); d.setDate(d.getDate() + offset); d.setHours(h, m, 0, 0); return d; };
const monday = () => { const d = new Date(); const diff = (d.getDay() + 6) % 7; d.setDate(d.getDate() - diff); d.setHours(0, 0, 0, 0); return d; };

const EVENTS = () => {
  const m = monday();
  const at = (dd, h, min = 0) => { const d = new Date(m); d.setDate(d.getDate() + dd); d.setHours(h, min, 0, 0); return d.toISOString(); };
  return [
    { id: "e1", title: "Team stand-up", start: at(0, 9, 30), end: at(0, 10) },
    { id: "e2", title: "Client call – Atlas Studio", start: at(1, 11), end: at(1, 12), attendees: ["lea@atlas-studio.example"] },
    { id: "e3", title: "Dentist", start: at(1, 15), end: at(1, 16) },
    { id: "e4", title: "Workshop: AI for small business", start: at(2, 14), end: at(2, 17) },
    { id: "e5", title: "Lunch with Sara", start: at(3, 12, 30), end: at(3, 13, 30) },
    { id: "e6", title: "Quarterly review", start: at(1, 11, 30), end: at(1, 12, 30) },
  ];
};

const EMAILS = [
  { id: "m1", thread_id: "t1", from: "Sara Martin <sara@example.com>", subject: "Quick call next week?", date: "Today 08:12", snippet: "Hi! Could we find 30 minutes next week to go over the proposal? Any day works except Friday.", unread: true,
    body: "Hi!\n\nCould we find 30 minutes next week to go over the proposal? Any day works except Friday.\n\nThanks,\nSara" },
  { id: "m2", thread_id: "t2", from: "Billing <billing@cloudhost.example>", subject: "Your invoice for December", date: "Yesterday", snippet: "Your invoice of €24.00 is available.", unread: true, body: "Your invoice of €24.00 is available in your account." },
  { id: "m3", thread_id: "t3", from: "Omar Haddad <omar@example.com>", subject: "Contract – need your signature by Thursday", date: "Yesterday", snippet: "Hi, attached is the final version. Could you sign by Thursday?", unread: true, body: "Hi,\n\nAttached is the final version of the contract. Could you sign it by Thursday so we can start on Monday?\n\nBest,\nOmar" },
  { id: "m4", thread_id: "t4", from: "Newsletter <news@designweekly.example>", subject: "10 trends for 2027", date: "2 days ago", snippet: "This week: the trends shaping design…", unread: false, body: "Newsletter content." },
];

export async function demoTool(name, input) {
  await new Promise((r) => setTimeout(r, 500));
  switch (name) {
    case "get_rules": return { rules: "# Secretary Rules (sample)\nWorking hours: Mon–Fri 09:00–18:00 · Buffer 10 min · VIPs: Sara, Omar" };
    case "save_rules": return { saved: true };
    case "list_events": return EVENTS();
    case "find_free_slots": return [
      { start: day(nextWeekday(1), 10).toISOString(), end: day(nextWeekday(1), 10, 30).toISOString() },
      { start: day(nextWeekday(2), 14).toISOString(), end: day(nextWeekday(2), 14, 30).toISOString() },
      { start: day(nextWeekday(3), 16).toISOString(), end: day(nextWeekday(3), 16, 30).toISOString() },
    ];
    case "search_emails": return EMAILS.map(({ body, ...e }) => e);
    case "read_email": return EMAILS.find((e) => e.id === input.id) || EMAILS[0];
    case "send_email": return { sent: true, id: "sent1" };
    case "create_draft": return { draft_saved: true };
    case "create_event": return { id: "new1", link: "#" };
    case "update_event": return { id: input.event_id };
    case "delete_event": return { deleted: true };
  }
}

function nextWeekday(n) { // days until the nth weekday from next Monday
  const d = new Date(); const toMon = ((8 - d.getDay()) % 7) || 7; return toMon + (n - 1);
}

const fmtDay = (iso) => new Date(iso).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short" });
const fmtTime = (iso) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

let flow = null; // what the demo is in the middle of
let slots = [];
let toolCount = 0;

const reply = (text) => ({ stop_reason: "end_turn", content: [{ type: "text", text }] });
const use = (name, input, text) => ({ stop_reason: "tool_use", content: [...(text ? [{ type: "text", text }] : []), { type: "tool_use", id: `tu_${++toolCount}`, name, input }] });

export async function demoClaude(_key, body) {
  await new Promise((r) => setTimeout(r, 700));
  if (body.max_tokens === 5) return reply("Hi");
  const msgs = body.messages;
  const last = msgs[msgs.length - 1];

  if (typeof last.content === "string") {
    const q = last.content.toLowerCase();
    if (flow === "pick" && /(first|1|second|2|third|3|monday|tuesday|wednesday|thursday|yes|ok)/.test(q)) {
      const i = /second|2|tuesday/.test(q) ? 1 : /third|3|wednesday/.test(q) ? 2 : 0;
      flow = "booked";
      return use("create_event", { title: "Call with Sara – proposal", start: slots[i].start, end: slots[i].end, attendees: ["sara@example.com"], add_video_call: true, description: "Going over the proposal." });
    }
    if (/set up|setup|rules/.test(q)) { flow = null; return reply("Let's set up your secretary. 3 quick questions first (or say **default**):\n\n1. What name should I sign emails with, and what's your signature?\n2. Your time zone and working hours?\n3. Which language(s) do you write emails in?\n\n*(Demo: in the real app your answers are saved on your phone as your Secretary Rules.)*"); }
    if (/reply|answer|respond/.test(q)) { flow = "reply"; return use("search_emails", { query: "from:sara@example.com newer_than:7d", max: 3 }); }
    if (/book|call with|meeting with|set up a/.test(q)) { flow = "book"; return use("find_free_slots", { time_min: new Date().toISOString(), time_max: day(10, 18).toISOString(), duration_minutes: 30 }); }
    if (/mail|inbox|attention|unread|urgent/.test(q)) { flow = "inbox"; return use("search_emails", { query: "is:unread newer_than:3d", max: 10 }); }
    if (/brief/.test(q)) { flow = "brief"; return use("list_events", { time_min: day(0, 0).toISOString(), time_max: day(1, 0).toISOString() }); }
    if (/week|calendar|today|tomorrow|schedule|agenda/.test(q)) { flow = "week"; return use("list_events", { time_min: monday().toISOString(), time_max: day(7, 0).toISOString() }); }
    flow = null;
    return reply("This is the demo, so I can only show a few things. Try:\n• What does my week look like?\n• Which emails need my attention?\n• Book a call with Sara next week\n• Reply to Sara");
  }

  // Last message holds tool results
  const prev = msgs[msgs.length - 2].content.find((b) => b.type === "tool_use");
  const result = last.content[0].content;
  const declined = /said no/.test(result);

  if (prev.name === "list_events" && flow === "brief") {
    flow = null;
    return reply("☀️ **Your brief**\n\n**Needs you**\n- **Omar**: contract to sign **by Thursday**\n- **Sara** wants a 30-min call next week (not Friday)\n\n**Today**\n- 09:30 Team stand-up\n- ⚠️ Tomorrow: Client call 11:00 overlaps the Quarterly review 11:30\n\n**FYI**\n- CloudHost invoice, €24\n\nWant me to offer Sara two times, or move the Quarterly review?");
  }
  if (prev.name === "list_events") {
    flow = null;
    return reply("Here's your week:\n\n**Monday** – Team stand-up 09:30\n**Tuesday** – Busy: Client call with Atlas Studio 11:00, Quarterly review 11:30 ⚠️ *these overlap*, Dentist 15:00\n**Wednesday** – Workshop 14:00–17:00\n**Thursday** – Lunch with Sara 12:30\n**Friday** – Free all day\n\nWant me to move the Quarterly review so it doesn't clash with the client call?");
  }
  if (prev.name === "search_emails" && flow === "inbox") {
    flow = null;
    return reply("3 emails need you:\n\n1. **Omar** – contract to sign **by Thursday** (most urgent)\n2. **Sara** – wants a 30-min call next week about the proposal (any day but Friday)\n3. **CloudHost** – December invoice, €24 (just for your records)\n\nThe design newsletter can wait. Want me to reply to Sara with a few times?");
  }
  if (prev.name === "search_emails" && flow === "reply") return use("read_email", { id: "m1" });
  if (prev.name === "read_email") {
    return use("send_email", { to: "sara@example.com", subject: "Re: Quick call next week?", reply_to_message_id: "m1", body: `Hi Sara,\n\nHappy to! I'm free ${fmtDay(day(nextWeekday(1), 10).toISOString())} at 10:00 or ${fmtDay(day(nextWeekday(2), 14).toISOString())} at 14:00. Which suits you best?\n\nSpeak soon,` }, "Sara asked for a 30-minute call next week (not Friday). Here's a reply offering two times you're free:");
  }
  if (prev.name === "send_email") { flow = null; return reply(declined ? "No problem, I didn't send it." : "Sent ✓ I'll keep an eye out for Sara's answer."); }
  if (prev.name === "find_free_slots") {
    slots = JSON.parse(result);
    flow = "pick";
    return reply(`Sara's free any day but Friday. Three options for a 30-minute call:\n\n1. **${fmtDay(slots[0].start)}** at ${fmtTime(slots[0].start)}\n2. **${fmtDay(slots[1].start)}** at ${fmtTime(slots[1].start)}\n3. **${fmtDay(slots[2].start)}** at ${fmtTime(slots[2].start)}\n\nWhich one should I book?`);
  }
  if (prev.name === "create_event") { flow = null; return reply(declined ? "OK, I didn't book it." : "Booked ✓ Sara gets the invite with a video link."); }
  flow = null;
  return reply("Done.");
}

export function demoReset() { flow = null; slots = []; }
