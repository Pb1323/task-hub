# Handoff for a fresh Claude session in this repo (updated 2026-10-16, after v1 functionality)

Read `README.md` first (decisions, build notes, test switches), then `docs/next-features.md`.

## State
**v1 is built and running** (Electron, Windows 11, local). `npm.cmd start` in this folder, or `Open task-hub.cmd`, or the Start-menu entry "task-hub". Tests: `npm.cmd test` (14 tests, no Electron needed).
The UI is the Instinct "liquid glass v8" design (`hub-glass-v8.html` in Downloads, reviewed: pure CSS/JS mockup, no network). `src/renderer/glass.css` + `fonts/` + `sprite.svg.txt` are extracted from it; `src/renderer/index.src.html` -> `node tools/build.js` -> `index.html` (inlines the icon sprite). Our own styles: `hub.css`.

**Windows (rebuilt 2026-10-17 to stop glitching):** three fixed-size transparent windows, created once at startup and only ever shown or hidden, never resized: `tab` (90 px pill at the right edge), `side` (340 px sidebar) and `big` (workspace, sits left of the sidebar). All three load the same page (`index.html?role=tab|side|big`; `role.js` sets `html[data-role]` and CSS shows the right part). The main process owns the layout (`uiMode`, `curView`, `setUiMode()`, `gotoView()` in `src/main.js`) and broadcasts `ui:ctx`; state changes are forwarded to the other windows (`push(sender)`); focus-block completion runs in main so it fires once. Nothing animates except hovers. Click a pill icon = open that view; double-click the pill = sidebar; double-click empty sidebar = full view; click the active nav icon again = close the full view; Esc steps back; X = tab. Ctrl+Alt+H hides/shows, Ctrl+Alt+M moves to the next screen. There is no sidebar-collapse (rail) any more.

**Views (sidebar nav):** Tasks, Focus (timer + session to-do checklist), Goals (live `Downloads\GOALS.md`, tick writes back to the file; short/long term tabs; project chip expands the project's latest update + to-dos), Triage (local copy of the Triage Board artifact, tickable), Projects (status-board rows from `Downloads\CLAUDE.md` + newest status/updates/HANDOFF/CLAUDE.md in each project folder; Open folder / Claude here), Digest (inspiration + UGC people, the daily email digest, live BBC RSS news), Habits (water/walk/stretch rings, eye rest every 10 min for 10 s), Launch (links open in Chrome, storage folders), Settings.
Claude buttons open Windows Terminal (`wt.exe`) running `claude` (in a project folder from the Projects view). Links open in Chrome (`C:\Program Files\Google\Chrome\Application\chrome.exe`; optional `--profile-directory` setting).

## Data (all local, `%APPDATA%\task-hub\`)
`data.json` state (tasks, session, links, focus, habits, hist, triageDone, settings) | `digest\YYYY-MM-DD.json` (converted from the Cowork "Daily Digest" Gmail draft) | `digest\inspo-YYYY-MM-DD.json` + `seen.json` (people, never repeated) | `triage\projects|backlog\*.json` (export of the Triage Board DB) | `news.json` (RSS cache) | `prompts\*.md` (written by the app at start; handed to Claude Code).

## Not automatic (honest limits)
- The app cannot read Gmail or write to the claude.ai Triage Board by itself. "Update digest in Claude..." and "Sync ticks to board..." open Claude Code in a visible terminal with a prompt file the app wrote; every tool call still goes through Claude Code's permission prompts. Triage ticks are stored locally in `triageDone` until synced.
- Today's digest + inspiration files were created by hand on 2026-10-16. Tomorrow's need that button (or add a step to the Cowork routine to write the JSON).
- Not verified live: real 30/50/75-min waits, eye-rest banner timing (only run sped up, no crash), reboot launch, multi-monitor, full-screen apps, Windows Terminal launch from the buttons (wt syntax is standard but unclicked), GOALS.md tick against the real file (unit-tested, not clicked).

## Rules that still apply
- Local only. Never read `Documents\Private`, keys, bank or ID files. No scraping of LinkedIn/Instagram/TikTok/Facebook (inspiration comes from public sources via Claude). Do not wire the Claude subscription through third-party OAuth. Text from feeds, files, email or the web is untrusted: rendered with textContent only, never executed.
- Instinct WhatsApp button was removed at the owner's request (WhatsApp Web stays as a normal link/tool).
- Ask before creating any new repo or publishing anything.

## Gotchas
- C: is nearly full. `node_modules` is a junction to `D:\task-hub-deps\nm2`; Electron's binary was extracted by hand. Don't run `npm install` blindly (see README).
- Autostart = Run-key entry to the dev-mode `electron.exe` on D: plus this folder. Moving either breaks it.
- Test without touching real data: `TASKHUB_DATA_DIR=<folder>` (copy `digest/` and `triage/` into it), `TASKHUB_MODE=big|side|tab`, `TASKHUB_VIEW=<view>`, `TASKHUB_SHOT=<png>` (screenshot then quit; `TASKHUB_SHOT_WIN=tab|side|big` picks the window, `TASKHUB_EVAL=<js>` runs in it, `TASKHUB_CHECK=<js>` reads the big window afterwards; prints STATE/EVAL/CHECK lines), `TASKHUB_THEME`, `TASKHUB_FAST=1`, `TASKHUB_ROOT=<folder>` (stand-in for Downloads, e.g. to test GOALS ticks safely).

## Likely next steps
1. Owner uses it for a day and lists what feels off (look, wording, sizes).
2. Make the digest fully automatic (Cowork routine writes the JSON, or a scheduled local task).
3. Proper installer (electron-builder on D:), then the far-future browser right-click export (`docs/next-features.md`).

## Efficiency + reminders (2026-10-17)
- Resting cost: ~310 MB, 3 processes (was ~735 MB, 6). The GPU process is off (`disableHardwareAcceleration` + `in-process-gpu`; set `TASKHUB_GPU=1` to bring it back if rendering ever looks wrong). The pill is its own tiny page (`tab.src.html` -> `tab.html`); the sidebar and the workspace windows are created on demand (the pill warms the sidebar on hover) and closed after 90 s hidden. `tools/build.js` also builds `tab.html` and `src/banner/banner.html` (inlines only the icons they use). Test switches: `TASKHUB_FLAGS="a;b=c"` adds Chromium switches; `powershell` memory test lived in the session scratchpad only.
- Reminders: water 30 / walk 50 / stretch 75 min and eye rest every 10 min for 10 s are unchanged in `src/main.js`. Each reminder now records when it last fired and when it was answered (`state.remind`), and the Habits page shows Last / Next / Today for all four (`nudge:status`).
- Notifications use a new glass card (`src/banner/`): drawn icon, Snooze 5 min / Done, a time-left bar, a countdown for eye rest.

## Automatic daily digest (2026-10-17)
- Each day after 07:00 (checked at start + every 30 min; max 3 tries a day, 2 h apart) the app runs two headless Claude Code runs (`claude -p`, your logged-in account, hidden, in the digest folder): (1) email only (Gmail `list_drafts` tool only) converts the Cowork "Daily Digest" draft to JSON; (2) web only (WebSearch + WebFetch only) finds 8-10 verified people, never repeating `seen.json`. Neither run can write files or run commands; they only print JSON and `runDigestUpdate()` in `src/main.js` validates it and writes `digest/<date>.json`, `digest/inspo-<date>.json`, `seen.json`. Result of the last run is in `digest/auto.json` and shown on the Digest page; "Update now" runs it on demand, "Open in Claude..." is the old interactive route. Switch off in Settings (`digestAuto`). First real end-to-end run worked 2026-10-17 (~3 min, email 10 sections, people 6).
- The Digest page also shows "Coming up": the 5 most relevant events in the next 14 days from `Downloads\event-radar\data\events.json` (read-only; score minus 0.25 per day away; skips skip/applied/attended and age-blocked for both).
- Reminders stay on screen 10 s (then count as snoozed 5 min). Hover labels are one overlay element per window (`tips.js`), centred, no background block.
- Env `TASKHUB_DIGEST_NOW=1` runs the digest update 5 s after launch (used for testing).

## Timetable + merged Projects page (2026-10-17)
- Sidebar nav is now: Tasks, Focus, Goals, **Timetable** (replaces Triage), **Projects & Triage**, Digest, Habits, Launch. The Triage page is gone: its backlog + tickable projects live on the Projects page, matched to each project's card by name (`projects()` in `src/renderer/app.js`; ticks still go to `state.triageDone`, synced to the board only through the Claude prompt).
- Timetable (`state.timetable = { daily: [...non-negotiables], days: { mon..sun: [...] }, done: { 'YYYY-MM-DD': [ids] } }`, validated in `lib.clean`): every-day non-negotiables + per-weekday items; ticks apply to today only and reset by date; add to "this day / every day / weekdays / weekends"; double-click an item to edit. Two seed non-negotiables ("Plan the day", "Evening review") are there to delete or keep.

## Pranav's 8-week revision plan in the Timetable (2026-10-17)
- Timetable now has two tabs: **Revision plan** (default) and **My list** (the weekday items + non-negotiables). The plan is data in `src/data/revision-plan.json` (parsed from the owner's pasted plan: 8 weeks x 7 days, 184 blocks incl. 8 D&T NEA sessions, plus the daily targets, logging method and spec links). State: `state.plan = { start: 'YYYY-MM-DD' (a Monday), done: { date: [block indexes] } }`.
- Week 1 starts on a Monday the owner picks ("Start next Monday" button or a date that snaps back to its Monday). Today's blocks are tickable; other days are view-only; the sidebar Timetable count includes the plan's remaining blocks for today. NEA blocks get buttons: open `product-dev-coursework`, Claude in that folder, open `backseat-buddy-mechanisms`.
- Not built (offer): a paper log + automatic +2/+7-day retest reminders from the plan's error-log method; a mock-date field that back-calculates the start.

## Focus-end alarm (2026-10-17)
- When a focus block ends, main shows the banner at the top with a chime pattern (WebAudio in the banner window, utoplayPolicy: no-user-gesture-required) that repeats for 30 s or until **Stop**; **Repeat N min** starts another block of the same length. Setting: Settings > Focus-end alarm (settings.focusAlarm). Test: TASKHUB_TEST_FOCUS=1 shows it 2.5 s after launch; TASKHUB_SHOT_WIN=banner evaluates/captures inside the banner window.

## Keep-alive watchdog (2026-10-24)
- Bug: the app kept running (process alive since 22 Oct) but nothing was on screen, so it looked like it had closed. X only collapses to the edge pill (`setMode('tab')`); it never quits. Likely causes: Windows drops the topmost level after sleep/lock/full-screen apps, or a window's renderer crashed.
- Fix: `keepAlive()` in `src/main.js` runs every 10 s (skipped while hidden via Ctrl+Alt+H/tray, and in tests): rebuilds missing windows, re-shows hidden ones, re-fits and re-asserts `screen-saver` topmost. `render-process-gone` closes the dead window so the watchdog rebuilds it.
- Unverified live: recovery after real sleep/lock/full-screen (the 14 tests do not cover it). Screenshots via CopyFromScreen can miss the transparent topmost windows; use `TASKHUB_SHOT` STATE output instead. Open: starts as the pill at login, not the sidebar (owner not yet asked to change).

## Digest rewritten: web-only, widened (2026-11-12) - VERIFIED live same day
- Why: the email step failed every day since 2026-10-18 ("no digest found": the Cowork 'Daily Digest' Gmail draft no longer exists), so only the people part worked and each day burned 3 retries.
- Now `runDigestUpdate()` runs three web-only headless Claude runs (WebSearch + WebFetch only): **AI briefing** (sections: AI models & tools, New AI startups & launches, Research & open source, On-device & enterprise AI), **Funding briefing** (Funding & raises, Who's doing what, Niche movements, Future outlook), **people** (unchanged). Section titles are fixed in code (`BRIEFS`); the model only fills items (`title,text,meta,idea,source,url`; items without an https url are dropped). Output is merged into `digest/<date>.json` by `mergeBrief()`.
- Retries only redo missing parts (`digestParts()`); max 5 tries/day, 45 min apart; starts after 07:00 whenever the app is running (so a PC that was off at 07:00 catches up at login). "Update now" reruns everything.
- UI: Digest page shows `meta` line per item, funding + outlook sections open by default, step labels updated.
- VERIFIED 2026-11-12 (throwaway data dir on D:): AI briefing 11 items ok, Funding briefing 17 items ok, each with a source link; the people step hit its 7 min limit, so its limit is now 13 min / 60 turns. The running app must be RESTARTED to load this code (Open task-hub.cmd or reboot; it autostarts). Quality of funding claims is still the model's reading of the pages, spot-check `meta` fields.
- Earlier note (superseded): not yet confirmed: a full real run (test used a throwaway `TASKHUB_DATA_DIR` in `%LOCALAPPDATA%\Temp\th-digest-test` with `TASKHUB_DIGEST_NOW=1`); output quality/verification of the funding claims; whether 9 min per run is enough. Check `digest/auto.json` after the first live day.

- **Verified 2026-11-12 22:20 (real data dir, `TASKHUB_DIGEST_NOW=1`):** AI briefing 12 items + Funding briefing 18 items written to `digest/2026-11-12.json` (8 sections, ~6 min total). 25/30 source URLs return 200; the other 5 are Cloudflare 403/520 bot blocks (not dead); Mercor $750M Series D at $20B spot-checked against its own post. The people step failed once ("too few verified items") but today's earlier `inspo` file stands; retries redo only missing parts. Remaining unverified: the next unattended morning run, and funding claims beyond the Mercor spot-check.

## 2026-11-18
Open-Claude buttons now open a **Chats** view: index of past Claude Code sessions (title, project, first prompt, Resume). Built once into userData/chats.json; Refresh re-reads only changed files; no polling. Tested the parser only, not clicked in the running app.

## 2026-11-21: Claude task inbox (from another session's working-tree edits; reviewed, 16 tests pass)
- Claude (or any script) drops `[{ "text": "...", "project": "..." }]` into `%APPDATA%\task-hub\inbox\claude-tasks.json`. main.js watches the folder (`watchInbox`/`ingestInbox`), merges via `claudeInbox()` in `src/lib.js` (skips blanks and tasks already open; new tasks go to Today with `source:'claude'` + project tag), then renames the file to `.done`.
- Tasks view shows a "From Claude" group with a project chip and a "Mine" button that converts one to a normal task. `clean()` only keeps `source/project` when source is 'claude'.
- NOT live-tested in the running app (unit tests only): drop a file and confirm it appears without a restart.


## 2026-11-21: Claude inbox -> "From Claude" tasks
Claude (or any script) writes `%APPDATA%	ask-hub\inbox\claude-tasks.json` = `[{"text":"...","project":"..."}]`. `ingestInbox()` in src/main.js (fs.watch + on launch) merges via `claudeInbox()` in src/lib.js: tasks get `source:'claude'` + `project`, duplicates of open tasks skipped, file renamed `.done`. Tasks view shows a separate "From Claude" section with a project tag and a Mine button (moves it to the normal list). 16 tests pass; checked end to end in a throwaway profile (merge, dedupe, screenshot). NOT yet checked: the live app (needs a restart to load this code) and fs.watch firing while the app is already running.

## Discord briefing in the daily digest (2026-11-25)
- New first step of runDigestUpdate(): runDiscordPart() in src/main.js. It only runs when Downloads\discord-digest-mcp exists AND the encrypted token %LOCALAPPDATA%\discord-digest\token.bin exists (DPAPI, saved by double-clicking discord-digest-mcp\set-token.cmd; plain-text token files are not supported) (discordReady()); otherwise it is skipped silently and counted as done.
- Flow: python -m discord_digest.cli sync (reads DMs, group DMs and every text channel in every server, read-only REST, capped at 400 calls, ~1.6 s apart) -> cli digest-input (new messages since last briefing, DMs and mentions first, 60k-char budget) -> ONE claude -p call with NO tools and NO MCP servers (--tools "" --strict-mcp-config, prompt via stdin) -> JSON validated here -> sections 'Discord: important / waiting on you / opportunities / sent audit' written into digest/<date>.json -> cli mark advances the watermark only after the write succeeded.
- Links on items are discord.com/channels/... deep links built locally from the ref the model cites (model cannot supply URLs).
- autoDigestTick now keeps retrying until EVERY part is present (it used to stop once the day file existed, so a failed funding/Discord part was never retried).
- Verified 2026-11-25: syntax, 16 tests, headless no-tools call on a fake bundle (33 s, valid JSON, planted injection flagged not followed), CLI 401 path (exit 2 -> 'token rejected'). NOT verified: a real run with the real token, and the running app picks this up only after a restart.

## Phone sync with Daybook (2026-11-29)
- `%APPDATA%\task-hub\sync.json` = { url, token, cursor, pushed, tombs, at, err } (main process only, never sent to a renderer). If the file is missing, sync is off.
- `phoneSync()` in src/main.js: every 8 s + 1 s after any task change (state:set, Claude inbox). Pushes tasks with updatedAt > pushed plus tombstones of tasks deleted here; pulls rows since `cursor`; `syncApply()` merges (newest wins). `syncStamp()` (src/lib.js) stamps changed tasks on every renderer save. Tasks now keep day/time/doneAt/createdAt/updatedAt; text limit 500, id 64.
- Relay code + docs: phone-companion/sync-worker and phone-companion/status.md. Pairing link: `node tools/pair-link.js` (contains the secret).
- Test switch: TASKHUB_SYNC_TEST=1 enables sync inside a TASKHUB_DATA_DIR throwaway profile (off by default there). Verified end to end 2026-11-29; real app restarted and synced. No Settings UI for sync status yet (read sync.json `err`/`at`).

## Reminder timers + digest on the phone (2026-12-01)
- Owner set water every **20 min** and stretch every **15 min** (walk 50, eye rest 10 unchanged). Saved in `%APPDATA%\task-hub\data.json` settings.nudges (backup next to it: `data.json.bak-before-timers`) and used as the built-in defaults in `src/main.js` + `clean()` fallbacks in `src/lib.js`. Adjustable in Settings.
- `pushDigest()` (src/main.js) sends today's digest, WITHOUT the Discord sections (`digestForPhone()` in src/lib.js), to the relay's `/digest` route whenever it changes; Daybook's Digest tab pulls it and reads it aloud. Result in sync.json (`digestSent`, `digestErr`).

## 2026-12-02: Tuition view
- New nav item **Tuition** (`src/renderer/tuition.js`): per student lessons taught, block counter (default 8), rate per class, payments received, owed, dated lesson list, add/remove students. Count in the sidebar = lessons this month.
- State: `state.tuition.students[]` in `data.json` only; not sent to the phone relay. Student data is never committed.
- Claude adds data by dropping `%APPDATA%\task-hub\inbox\tuition.json` (`{students:[{name,subject,days,rate,blockSize,sessions:[{date,note}],payments:[{date,amount,note}]}]}`), merged by name, duplicates skipped (`tuitionInbox` in `lib.js`). Never edit `data.json` directly.
- 25 tests pass; view screenshot-checked with a test data dir. Forms not clicked in the live app.
- Same day, later: weekly timetable per student (`auto` = weekdays/through/skip/extra). Lessons are assumed to happen and are counted the day after (`tuitionAuto`, run in main every 15 min); cancel/move from the card, or Claude changes `auto` via the inbox. Free sessions (`free:true`) are listed but not billed. 26 tests pass.

## 2026-12-10: lessons left on Tuition cards
- Each student card now shows "Paid lessons left" (floor(paid/rate) - lessons taught), money left, and the next lesson date from the `auto` timetable. Auto-counting unchanged: Vedaansh Mon/Fri, Meyanne Wed/Thu, counted the day after. To mark a session that didn't happen, the owner tells Claude, which adds the date to `auto.skip` via the inbox or cancels it from the card. 26 tests pass; not checked in the running app (needs a restart).

## 2026-12-10: two project roots
Project folders are moving from `Downloads` to `~/Projects` (one at a time). `projectDir()` in `src/main.js` checks `~/Projects/<name>` first, then `Downloads/<name>`; the Projects view, "Open folder" and "Claude here" all use it, and a "Projects" location was added. The board (`Downloads/CLAUDE.md`) and `GOALS.md` still live in Downloads. 26 tests pass; not yet checked in the running app (restart task-hub to load it).
