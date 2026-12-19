# Setting up the daily brief and automatic checks

If the user's AI app offers **scheduled tasks** (recurring tasks), help the user create these. Each scheduled run starts fresh, so each prompt must be complete on its own. Replace the times with the ones in the rules.

## 1. Morning brief – weekdays at 08:00 (user's time zone)
```
Use my personal-secretary skill. Read my "Secretary Rules" first.
Prepare my morning brief for today following the morning-brief guide:
today's meetings with conflicts flagged, emails that need me since yesterday,
meeting changes, follow-ups due and Notion to-dos due today.
Do not send, accept, decline or change anything – only report and suggest.
```

## 2. Change check – weekdays at 12:00 and 16:00
```
Use my personal-secretary skill. Read my "Secretary Rules" first.
Check for meeting changes and urgent emails since the last check (about 4 hours ago),
following the change-alerts guide. Report only real changes for the next 7 days
and urgent or VIP emails. If nothing changed, reply "No changes ✅".
Do not send, accept, decline or change anything.
```

## 3. Friday wrap-up (optional) – Fridays at 17:00
```
Use my personal-secretary skill. Read my "Secretary Rules" first.
Give me a short week wrap-up: emails still waiting for my reply, emails I sent
that got no answer, and next week's meetings with any conflicts or missing links.
Do not send or change anything.
```

## Notes for the user
- Turn on the app's notifications on your phone so the brief reaches you.
- Scheduled runs only report and draft. To send or change anything, open the result and approve it there.
- If the app has no scheduled tasks, just say "brief me" each morning.
