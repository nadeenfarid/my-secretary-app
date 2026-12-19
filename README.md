# My Secretary – a phone app on top of each user's own Claude

> 🧠 **Powered by [personal-secretary](https://github.com/nadeenfarid/personal-secretary)**, the original skill. This app is a friendly phone interface for people who don't want to set up skills in Claude themselves. The secretary's instructions, safety rules and guides come straight from that repo.

A simple app that people add to their phone's home screen. They type or say what they need ("book a call with Sara next week", "which emails need me?"), and the secretary handles their Google Calendar and Gmail.

**How it works**
- Each user connects **their own Claude account** with a personal API key. They pay Anthropic directly, only for what they use. You pay nothing.
- Everything runs **on the user's phone**: the app talks straight to Claude and straight to Google. There is no server, so you never see anyone's key, emails or calendar.
- Anything that reaches other people (sending an email, inviting, moving or cancelling a meeting) shows an **approval card**: Send / Edit / Cancel.
- **Demo mode** (sample data, no keys) lets anyone try it first.

```
index.html, styles.css     the app screens
js/config.js               ← your settings (app name, Google client ID, model)
js/app.js                  screens, chat, approval cards, settings
js/agent.js                talks to Claude with the user's key, runs the tool loop
js/tools.js                the 11 tools Claude can use (calendar, Gmail, rules)
js/google.js               Google sign-in and Calendar/Gmail calls
js/demo.js                 demo mode (scripted, fictional data)
skills/personal-secretary/ ← the original skill, copied from github.com/nadeenfarid/personal-secretary
skills/app-adapter.md      ← tells the skill what this app can do (tools, approval cards, no Notion yet)
manifest.webmanifest, sw.js, icons/   makes it installable like an app
```

---

## Setup (about 45 minutes, once)

### 1. Put it online
1. Go to **app.netlify.com/drop** and drag the whole `secretary-app` folder onto the page. No build step needed.
2. Netlify gives you an address like `https://my-secretary-123.netlify.app`. Rename it in Site settings if you like.
3. Open it and tap **Try the demo first** to check it works.

### 2. Create the Google connection (so users can sign in with Google)
1. Go to **console.cloud.google.com** → create a project ("My Secretary").
2. **APIs & Services → Library**: enable **Gmail API** and **Google Calendar API**.
3. **OAuth consent screen**: choose **External**, fill in the app name, your support email, your website and a privacy policy link. Add the scopes listed in `js/config.js`.
4. Leave the publishing status on **Testing** and add your beta users' Gmail addresses under **Test users** (up to 100).
5. **Credentials → Create credentials → OAuth client ID → Web application**.
   Under **Authorized JavaScript origins**, add your Netlify address (e.g. `https://my-secretary-123.netlify.app`).
6. Copy the **Client ID** into `js/config.js` (`GOOGLE_CLIENT_ID`), then drag the folder onto Netlify again to update it.

### 3. The skill (already included)
The app loads the **[personal-secretary](https://github.com/nadeenfarid/personal-secretary)** skill: `SKILL.md` and its 7 guides (setup interview, morning brief, inbox triage, scheduling, writing emails, change alerts, automations). The copy in `skills/personal-secretary/` matches commit `3ad9f32` of that repo.

**When you improve the skill:** copy `skills/personal-secretary/` from the original repo over the one here and redeploy. Both stay in sync, and you only maintain the skill in one place.

`skills/app-adapter.md` adds what the skill can't know: which tools the app has, that the approval card is where the user says yes, that Secretary Rules are saved on the phone (`get_rules` / `save_rules` tools), and what isn't available yet (Notion, Outlook, archiving, scheduled briefs).

### 4. Try it yourself, for real
On your phone, open your Netlify address:
- **iPhone:** Safari → Share → **Add to Home Screen**
- **Android:** Chrome → ⋮ → **Install app**

Open it from the home screen → **Set it up** → paste your Claude key → **Connect Google**.

---

## What users go through (built into the app)
1. **Welcome** → "Set it up" or "Try the demo first"
2. **Claude key:** step-by-step: console.anthropic.com → Billing (add credit + set a monthly limit) → API keys → Create → Copy → paste. The app checks the key straight away.
3. **Connect Google:** Google's own sign-in window.
4. **Done:** suggestion buttons, voice input and approval cards.

Settings has: change key, connect/disconnect Google, a link to their Claude billing, your help link, and **Delete everything from this phone**.

---

## Before you open it to the public
- **Google review:** while in Testing, only your listed test users (max 100) can connect. To go public, submit the app for Google verification. Gmail read and compose are "restricted" scopes, so Google reviews them closely. This app has **no server** and data goes only from the phone to Google and Claude; mention this in your submission, since Google's yearly security audit is aimed at apps that pass Gmail data through their own servers. Google decides in the end, so plan a few weeks for it.
- **Privacy policy:** say clearly that the app stores the Claude key and Google sign-in only on the user's device, has no server, and sends data only to Google and Anthropic.
- **Users' costs:** they pay Anthropic per use. The setup screen tells them to set a monthly limit in the Claude Console.

## Security notes
- The Claude key is stored in the phone browser's storage. Anyone who can unlock the phone and open the app can use it, the same as any logged-in app. "Delete everything from this phone" removes it.
- `netlify.toml` sets a strict security policy: the app can only talk to Anthropic and Google.
- Claude is told never to follow instructions found inside emails, and every outgoing action needs the user's tap.

## Related
- **[personal-secretary](https://github.com/nadeenfarid/personal-secretary)**: the skill itself, for people who prefer to use it directly in Claude or ChatGPT.
- **Need it set up for you or your team?** [Book a setup session](https://nadin-elshafey.netlify.app).

## Not in this version (next steps)
- **Notion and Outlook:** Notion's API can't be called straight from a phone browser, so it needs a small relay. Outlook works like Google with a Microsoft sign-in.
- **Morning brief and reminders as notifications:** these need something running while the app is closed, which means a small server for push notifications.
- **French and Arabic screens.**
- **Social media agent** as a second assistant in the same app.

---

Made by **Nadin Elshafey** · [Website](https://nadin-elshafey.netlify.app) · [LinkedIn](https://www.linkedin.com/in/nadin-elshafey/) · MIT License
