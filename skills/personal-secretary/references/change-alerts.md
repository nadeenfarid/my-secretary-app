# Spotting changes and sending alerts

Goal: the user is never surprised by a meeting that moved, got cancelled or was added.

## How to detect changes
Use whichever signals are available:
1. **Calendar notification emails** since the last check: subjects like "Updated invitation", "Invitation updated", "Canceled event", "Cancelled:", "Invitation:", "Accepted:", "Declined:", and their French versions ("Invitation mise à jour", "Événement annulé", "Invitation :", "Accepté :", "Refusé :").
2. **The calendar itself:** events in the next 7 days that were created or updated since the last check (if the calendar app shows a last-modified time), events now marked cancelled, and new invitations awaiting a response.
3. **Emails from attendees** of upcoming meetings that mention rescheduling, running late, cancelling, a new location or a new link.

## What to report
Only real changes affecting the next 7 days, most urgent first:
```
🔁 2 changes
- ❌ Cancelled: Thu 15 Jan 11:00 call with Marc (he wrote: "need to postpone")
- 🕒 Moved: Fri 16 Jan team review 10:00 → 14:00 – now overlaps with your 14:00 client call
```
For each change, suggest the next step (re-book, resolve the overlap, update the to-do) and ask before acting.

If nothing changed, say so in one line ("No changes since 12:00 ✅") – or stay silent if the rules say "only alert me when something changes".

Also flag: a VIP email that arrived since the last check, and any 🔴 item with a deadline today.
