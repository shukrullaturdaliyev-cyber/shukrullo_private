# Shukrullo's personal zettelkasten

A private, single-user operations dashboard with two faces and a set of shared modules.

* **Work** — head of the Math department at an SAT-prep school: overview, teacher 1-1 journals read either by person
  or by month, a meeting log, a project board, a day-by-day QA observation plan, a department page (CSS rates, exam
  results, class observations, the group register), KPIs against their targets, a monthly and weekly report for top
  management, tasks, CSV report engines.
* **CAU** (Central Asian University) — overview, timetable, courses with their own folders of files, tasks, lecture notes (*Konspekty*).
* **Everywhere** — a Today page across both faces, a native calendar with two-way Google sync, habits, goals, a
  weekly review page, an Obsidian-style note vault, a health log, finances, settings.

One user, one passphrase. The app itself is static; data lives in a Cloudflare KV namespace and is
mirrored into `localStorage` so nothing is ever lost when the network is not there.

---

## What is in the repository

```
public/index.html          the whole shell
public/style.css           the design system (dark only, editorial, four themes)
public/app.js              the entire app — routing, modules, engines
public/vendor/             Chart.js 4, PapaParse 5, marked, lz-string,
                           React 18 + ReactDOM UMD, Excalidraw 0.17.6 + excalidraw-assets/
public/_headers            security + caching headers for Cloudflare Pages
functions/api/data/[collection].js   JSON blob store on KV
functions/api/google/[[path]].js     Google Calendar OAuth bridge and API proxy
dev/seed.js                development seed data (never served — see "Trying it locally")
```

No build step, no framework, no CDN calls at runtime except Google Fonts.

---

## Deploying to Cloudflare Pages

1. **Push this repository to a private GitHub repo.**

2. **Create the Pages project.** Cloudflare dashboard → *Workers & Pages* → *Pages* → *Connect to Git* →
   pick the repo.
   * Framework preset: **None**
   * Build command: **leave empty**
   * Build output directory: **`public`**

3. **Create the KV namespace and bind it.** *Workers & Pages* → *KV* → *Create namespace*, call it
   `desk`. Then in the Pages project → *Settings* → *Bindings* → *KV namespace bindings* → add
   **Variable name `DESK`** → namespace `desk`. Add it for **Production** and **Preview**.

4. **Add the secrets.** Pages project → *Settings* → *Variables and Secrets* (encrypted):
   * `SITE_PASSPHRASE` — the passphrase that unlocks the app. Required.
   * `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` — only needed for the calendar.

5. **Retry the deployment.** Bindings and secrets added after the first build are only picked up by a
   new deployment: *Deployments* → *Retry deployment*.

Open `https://<site>.pages.dev`, enter the passphrase, and the desk is live. Every device that knows the
passphrase sees the same data.

### Google Calendar (free, no billing account needed)

1. [Google Cloud Console](https://console.cloud.google.com) → new project.
2. *APIs & Services* → *Library* → enable **Google Calendar API**.
3. *OAuth consent screen* → **External** → fill in the app name and your email → under *Test users* add
   your own Gmail address(es). Leave the app in **testing** mode; for a single user that never expires
   into a review process, which is exactly what you want.
4. *Credentials* → *Create credentials* → *OAuth client ID* → **Web application**.
   Authorised redirect URI:

   ```
   https://<site>.pages.dev/api/google/callback
   ```

5. Copy the client ID and secret into the Pages secrets (step 4 above) and redeploy.
6. In the app: *Settings* → *Google Calendar* → **Connect**, approve the consent screen. It comes back
   to the calendar page with your calendars merged in.

The refresh token is stored in KV, never in the browser. Access tokens are refreshed server-side and
cached in KV with their expiry. Everything except the OAuth callback requires the passphrase header.

### Netlify

Netlify is not included as a second backend. Cloudflare is the target because Netlify's free plan meters
deploys, and the KV-backed functions here have no Netlify equivalent without a rewrite against Netlify
Blobs. If you ever want it, the two functions in `functions/` are the only server-side code to port.

---

## Trying it locally

The front end runs off any static server; the API calls will 404 and the app falls back to
**device-only mode** (the sync pill reads *this device*, everything still works and is stored in
`localStorage`).

```bash
python3 -m http.server 8788 --directory public
```

For the full thing including the functions, use Wrangler:

```bash
npx wrangler pages dev public --kv DESK
```

To fill an empty desk with realistic sample data (teachers with groups, two weekly exam exports, a
Google-Forms-shaped survey, courses, a timetable, transactions, a small note vault with one drawing),
open the browser console on a running instance and paste:

```js
fetch('/dev/seed.js').then(r => r.text()).then(eval)
```

`dev/` is outside `public/`, so on the deployed site that file does not exist — copy it into `public/`
temporarily if you want to seed the live desk, then delete it.

---

## How the pieces work

### Storage

Fifteen KV keys hold the collections: `settings`, `notes` (the index only), `teachers`, `tasks`, `uni`,
`finances`, `datasets`, `habits`, `goals`, `health`, `dept`, `projects`, `meetings`, `qa`, `kpis`. Each note **body**
lives in its own key `n_<id>` (`{"t": "…"}`) so a large vault never runs into a value-size limit; bodies load lazily,
are cached in memory and saved debounced.

Every save writes `localStorage` immediately and schedules a `PUT`. If the `PUT` fails the sync pill
turns red ("not saved") and a toast appears — the local copy is never discarded. *Settings* has a
**Download backup** (one JSON file including every note body) and **Restore**.

### Report engines — arithmetic only, no AI

Drop CSVs on the *Reports* page or link a Google Sheet (a normal share link is converted to
`/export?format=csv` and refetched on every open). Files are typed automatically and every column
mapping can be overridden in the **Columns** dialog.

* **Exam engine** — built for a `Student, Score, Group, Exam` export. It detects the score scale
  (≤ 100 → percent with 90/80/70 thresholds; otherwise SAT with 1500/1400/1300), attributes results to
  teachers through their **group lists** when the file has no teacher column — tenure-aware, so a week
  goes to whoever held the group that week — and buckets everything into ISO weeks (guessed from the
  filename, editable). Output: KPI row with vs-previous deltas, findings in sentences, ranked tables for
  teachers/groups/exams/branches, a median-per-teacher line over every uploaded week, a score
  distribution, student movers matched by name across the last two periods, duplicate-row detection and
  a needs-attention list.
* **Survey engine** — built for the monthly Google Forms quality survey with its ~27 long question
  headers and repeated columns. Roles are found by prioritised key lists (the *English* teacher question
  always beats a generic "teacher", and never a math/support one). Rows answering "I don't study
  English" and rows with no rating at all are dropped. Output: responses, CSAT, NPS and unhappy count
  with deltas, findings including small-sample warnings, a per-teacher table, CSAT over months, the
  0–10 recommendation spread, and every comment sorted worst-rating-first.
* **Generic fallback** — per-numeric statistics, a mean-by-category chart and a ranking, plus a nudge to
  map the columns properly.

### Teachers

Adding a teacher only asks for a name. Their page is a journal: *Note / Feedback / Task for me / Task for
them*, a date field and Ctrl+Enter to save. Under *Edit → Admin* live the groups they teach (this is what
the exam engine attributes through) and their joined/left dates. Setting **Left on** archives them into a
collapsed *Former teachers* list — history kept, excluded from the overview. A scorecard pulled from the
uploaded datasets loads on the profile.

### Today, habits and repeats

**Today** is the front door and the only page that spans both faces: what is overdue or due today, habits
with one-tap ticks, the day's classes, what you owe teachers, and the rest of the week. *Daily note* opens
(or creates) `Journal/YYYY-MM-DD` in the vault.

**Habits** are either daily or *N days a week*; the weekly kind stops asking once the number is met. Ticks
are stored as one id list per date, so the blob stays small. Streaks count days for daily habits and whole
weeks for weekly ones, and an unticked today counts as still open rather than already broken. The page has
a Mon–Sun strip you can tick straight into, a 30-day keep rate, and a square per day over twelve weeks.

**Repeating tasks** carry a rule of every *N* days, weeks or months. Finishing one rolls it forward instead
of leaving a dead card: the run is filed in `history`, steps come back undone and keep their distance from
the deadline, and the next date is stepped until it is genuinely ahead, so finishing late never queues up
dates already gone. Monthly repeats keep a day-of-month anchor, so the 31st runs Jan 31 → Feb 28 → Mar 31
rather than sticking to the 28th.

### Goals and the weekly review

Goals sit on three horizons — year, quarter, month — and each knows the window it covers, so "this quarter"
still means something in December. Link tasks to a goal and its bar is the average of their progress, with a
finished task counting as whole; only a goal with nothing linked falls back to its own slider. Tasks attach
from either side, and the page lists open tasks serving no goal at all.

The **weekly review** gathers the week before asking anything — what closed (repeat runs included), what
slipped past its date, how each habit did against what it owed, 1-1 entries, money spent, deadlines in the
next seven days — then asks three questions and files itself, optionally as a dated note in `Reviews/`.

### Health

One row a calendar day, every field optional, and a day with nothing in it is not kept. Sleep is entered as
lights-out and waking rather than a number of hours, so 23:40 → 06:15 reads as 6h 35m instead of going
negative across midnight; nights under six hours are marked short. Charts for hours a night over 30 days and
weight over the last 90 readings. Logging a day that already exists fills its gaps rather than replacing it.

### The look

Dark only, and deliberately editorial rather than dashboard-shaped. Display type is EB Garamond — page titles, panel
headings and the big numbers on every stat. The UI face (Geist) is kept for the things that are labels rather than
writing: tracking-wide capitals, table headers, pills, data in tables. Panels are not boxes; they are sections under a
hairline rule, so a page reads as one column of an article instead of a grid of cards. Stat values are set large and
quiet at 38px with tabular figures. Content sits inside a 1240px measure; dense pages — calendar, timetable, kanban,
reports, the vault — opt out of it through `WIDE_PAGES` and run full width.

### The team at a glance

The 1-1s page opens on the whole team before it lists anyone: who is overdue for a conversation (nobody should pass
three weeks), every open item agreed in a 1-1 and not yet ticked in either direction, and **what keeps coming up** —
words and phrases that appear in more than one teacher's journal, with how many journals each turns up in. That last
one is frequency and nothing cleverer: stopwords and the words that are structurally generic in a teaching journal
(*students, class, group, topics…*) are dropped, words shorter than five letters are ignored, and a phrase always beats
the single words inside it, so what is left tends to be an actual theme. It is labelled on the page as a signal to look
at rather than an analysis.

### Running the department

`Work → Department` holds the things a head of department quotes constantly but a journal cannot keep.

**Sessions by month.** A grid of every active teacher against the last eight months, a dot where a 1-1 was logged, and
the running total per person. The current month is picked out. Coverage across the grid is stated as a percentage of
teacher-months, so "17%" means that out of every teacher × every month, that is the share actually covered.

**CSS rate.** One figure per teacher per month against a department standard set once (default 80%). Entering two
figures for the same teacher and month is refused — edit the existing one. The table shows the last six months with
anything under the standard in red and a sparkline per teacher; each teacher's own page carries the full trend.

**Exam results.** A sitting per row: teacher, group, date, how many sat, how many passed, how many are retaking. Pass
rates are weighted by the number who actually sat rather than averaged across sittings. The arithmetic is checked on
the way in — more passed than sat, or passed plus retaking exceeding the number who sat, is rejected.

**Class observations.** Scheduled or written up, scored one to five on five criteria — engagement, explaining the
topic, pacing, classroom management, use of materials — with what you saw and what they agreed to change. Any
criterion can be left unscored and the average ignores it.

**Groups.** Which group belongs to whom, its level and size. Group names are mirrored onto the teacher record, so the
CSV scorecard can still attribute exam and survey files that name only a group.

Each teacher's own page gains the same figures for them alone: latest CSS against the standard, pass rate across all
their sittings, observations, groups, and a CSS trend once there are two months to compare.

### The numbers with targets

`Work → KPIs` holds the handful of figures the department is actually judged on — the CSS rate against 90% by the end
of 2027, how much of the exam checking the agent has taken over, a subscriber count. A KPI is one number with a unit, a
direction (higher is better, or lower), an optional target and a date to hit it by, and a history of dated readings.

**Nothing is ever guessed.** A KPI with no reading on the record says *not measured yet* everywhere it appears,
including in the report to management, which names it rather than quietly leaving it out. A 0 would travel upward as a
fact, so the desk will not write one. What you half know — "about 85 or 86" — belongs in the note, not in a reading.

**A derived KPI keeps no readings of its own.** The department CSS figure is the average of the per-teacher figures
already on the department page, one reading a month, read fresh every time, so the two can never drift apart. It
cannot be edited by hand and the page sends you to the department page instead.

The list leads with where each one stands: latest, target, the gap, and whether it is on target, with the date of the
reading and a sparkline behind. Each KPI's own page draws the whole history against a dashed target line, on an axis
framed to the readings — a CSS rate moving between 83 and 90 is a flat line on an axis that runs 0 to 100 — and lists
every reading with its note. A KPI can be pointed at a project on the board, and then shows on that project's page as
what it is measured by.

The report to top management carries a **Targets** section: where each figure stood at the end of the period, what it
was at the end of the one before, the target, the gap and the date. A figure older than the period says so, so a
November number never reads as last week's.

### One-to-ones, month by month

The 1-1s page carries a strip of months running from the first journal entry to this one, with the number of
sittings on each. There are no gaps in it: a month nobody was seen in shows up blank, which is the month worth
noticing. The month labels along the top of the department's coverage grid link to the same place.

Pressing a month opens it in full — every conversation held that month, teacher by teacher, grouped by the day it
happened, with each note, piece of feedback and action written out rather than summarised. Actions can be ticked off
from here; the tick lands on the teacher's journal, because it is the same entry. Alongside it: how many sittings,
how many of the department was seen, and who was missed.

"Not seen" looks backwards from that month rather than from today — someone's last 1-1 is the last one *before* that
month, and a conversation held afterwards is shown as "next seen" rather than counted as if it had already happened.

Within a day, entries stay in the order they were written. That order is the shape of the conversation, so nothing
re-sorts them.

### Projects

`Work → Projects` is the board for anything that runs longer than a conversation. A project carries a status
(idea, active, paused, done, dropped), a health (on track, at risk, blocked), a lead, start and due dates, the
teachers on it, and an optional link.

**Milestones are the progress bar.** There is no percentage to keep honest by hand: tick the milestones and the
bar follows. A milestone records the day it was ticked, which is how the monthly report knows what was hit *in
that month* rather than merely what is done now.

**Updates are the history.** A dated entry saying what moved and what is stuck. A live project with nothing
written in a fortnight is flagged on the board, because silence on a project is itself the finding.

The board groups by status and leads with what is wrong: how many are off track, how many milestones are past
their date, how many have gone quiet. Each project's own page also gathers the meetings filed against it and any
tasks pointed at it.

### Meetings

`Work → Meetings` is everything with more than one person in the room — department meetings, meetings with
management, project meetings, parents, students. Each one keeps its kind, date and time, who was there (ticked
off the teacher register, plus free text for anyone outside it), the agenda, the notes, and — separately — the
**decisions**, because that is the part that gets quoted upward.

**Actions carry an owner and a date** and are ticked off on the meeting's page. Open actions across every meeting
are gathered at the top of the log and on the Work overview, so nothing agreed in a room quietly disappears.

The log is grouped by month, with anything still ahead of you shown first.

### The QA observation plan

`Work → QA plan` is the one project that would not fit the board: a day-by-day schedule of individual classes, each
of which needs its own write-up. It holds the cycle's dates, every class slot, and the teachers still waiting on
groups.

**Today comes first.** The page opens on today's branch and its classes, each with a *Write feedback* button. If
nothing is scheduled today it shows the next day that has something on it.

**Then what is not written up.** Two things land here: a class whose day has passed with nothing recorded, and a
class ticked as observed that still has no words on it. A tick is not a write-up, so marking a class done does not
get it off this list — only writing something does. That list is the point of the page.

**The plan** is the whole cycle, week by week, one row per day: the date, the branch, and the classes as chips —
green written up, red missed, faint an open slot. Pressing any chip opens its write-up; pressing an open slot fills
it with a teacher who was waiting on groups.

**A write-up** carries the five department criteria scored one to five, what went well, what to improve, and the one
thing agreed with the teacher. Completed write-ups count as class observations everywhere else on the desk — the
teacher's own page, the department page and the monthly report — so the same observation is never entered twice.

Open slots are deliberate: they are kept in the plan so adding a teacher later does not move anything else. The
page also carries the observation windows, so the timing rules do not have to be remembered.

The plan shows on the project board as the card for its project, reading its progress from the plan rather than from
milestones, and the project's own page keeps its notes and updates as any other project does.

### The report for top management

`Work → Reports` turns the journal into something you can send upward. Pick **Monthly** or **Weekly**, step back and
forward with the arrows, and the whole report recomputes for that period — the period lives in the URL, so a report
can be reopened at the same figures later.

The report is built only from what is on the record; where a figure is missing it says so rather than guessing:

- **Headline numbers** — 1-1s held, teachers seen out of the roster, average CSS against the standard, exam pass rate
  weighted by who actually sat, and actions closed out of actions set.
- **Coverage** — every teacher on strength in the period, with subject, groups, how many 1-1s, the date of the last
  one (and how many days ago, if it was before this period), CSS, pass rate and observation score. Someone who
  left before the period began, or joined after it ended, is left out of it — so adding a teacher today does not
  retrospectively worsen last month's coverage, provided their joining date is set.
- **Not seen in this period** — who was missed, and how long it has been.
- **The one-to-ones** — per teacher, every note and piece of feedback from the period verbatim with its date, the
  actions set alongside them, and one plain sentence of where that teacher stands, assembled only from figures that
  exist.
- **Actions** — everything set in the period plus anything still open from before, with owner and status.
- **Targets** — every KPI as it stood at the end of the period, against the period before, with the gap and the date
  it is due. Anything never measured is named, not dropped.
- **Exam results, class observations and CSS rate** — the sittings, the scored criteria and the monthly figures that
  sit behind the narrative. Observations booked but not yet carried out are named rather than silently omitted.
- **Meetings** — every meeting held in the period with who was there, then each one's agenda, notes, decisions and
  actions written out, and a table of what is still open out of them.
- **Projects** — every project on the board with status, health, progress and what moved in the period; then, for
  the ones that actually moved, the milestones hit and the updates written, verbatim.
- **Movement** — the same measures against the period before, with the change.

The masthead signs itself from `Everywhere → Settings`: the name there, and a **Role** field beside it that
defaults to Head of Department.

**Your summary.** One section the desk does not write: *Write a summary* opens a box for your own read on the period.
It is stored against that period and opens the report above the numbers. Everything else on the page is derived.

Because CSS is recorded by month, a weekly report that quotes it says which month it is quoting, so a September
figure never reads as last week's.

**Getting it out.** *Copy* puts the whole report on the clipboard as Markdown — paste it straight into mail or a
message. *Download* saves the same thing as a `.md` file. *Print / PDF* prints it as a document: black on white,
serif, no sidebar and no buttons, with the table rows and each teacher's block kept off page breaks.

The CSV and Google Sheets page that used to be called Reports is now **Data files**; nothing about it changed.

### The weekly review

`Everywhere → Review` reads the week rather than asking you to remember it: what closed, what slipped past its date,
habits kept with a bar each, every 1-1 entry logged, what is due in the next seven days, and what the week cost. Arrows
step back and forward a week at a time and the figures move with them, so filing a review for a week you missed files
*that* week. Deltas compare against the last review you actually filed, not the previous calendar week. Filing still
goes through the same dialog as before and can still write the review into the vault as a note.

### Course files

Every course page carries a shelf. A new course is created with the folders it will need — Syllabus, Lectures,
Seminars, Assignments, Readings, Exams — and you can nest more inside them to any depth. A folder holds three
kinds of thing: **uploaded files** (drag them onto the panel or press Upload), **links** to anything living
elsewhere, and **vault notes** filed alongside them. Items can be renamed, moved one at a time or in a batch,
and deleted; deleting a folder takes what is inside it, and deleting a course clears its whole shelf.

PDFs and images open in a preview inside the app; everything else downloads. Uploads are capped at 8 MB each —
past that the answer is a link, and the dialog says so.

**Where the bytes live.** File metadata sits in the `uni` collection, but the contents of each upload go in their
own KV key (`f_<id>`), exactly as note bodies do. Adding a 4 MB lecture deck therefore costs one write, and every
later save of the course list stays small. Anything over ~700 KB is deliberately kept out of `localStorage` so a
big shelf cannot exhaust the browser quota; those files are fetched from KV when opened. The backup in Settings
carries the uploaded bytes too, so it still rebuilds the desk from nothing — a big shelf simply makes a big file.

### The vault

Folder tree with persisted collapse state, search across title/path/tags, a Move dialog with folder
autocomplete, `[[wikilinks]]` with aliases and headings, `![[embeds]]`, backlinks computed from the
links stored on each note at save time, and clicking a missing link creates that note in the current
folder. The writer is a centred 68ch column with fading controls, a Write/Read toggle and a Zen mode.
**Import vault** takes an Obsidian folder (`webkitdirectory`), keeps the relative paths, skips
`.obsidian/.trash/.git`, parses front-matter and inline `#tags`, unpacks `.excalidraw.md` files
(including `compressed-json` via lz-string) and updates in place by path + title — it never deletes.
Notes of kind `excalidraw` open the real Excalidraw editor, autosaving standard `.excalidraw` JSON into
the note body.

### Money that moved instead of being spent

Savings goals are pots with a target. Link the account the money actually sits in and the bar follows its
balance; otherwise keep the figure by hand.

The nudge matters more: an expense whose category or note reads like a move rather than a purchase —
*savings*, *avans*, *deposit*, *transfer*, *withdrawal*, or the name of one of your own accounts — is listed
under **Moved, or spent?** with the total it is adding to the month. One button files it as a real transfer,
so the money stays on the books, leaves the spending total, and lands where a savings goal can see it.

### Calendar

Day, week and month views drawn by the app: lane-packed overlapping events, a red now-line scrolled into
view, an all-day row, and `+N more` in month cells jumping to that day. Five kinds of source are merged —
timetable (expanded per week and limited to the semester dates), exams, deadlines (task *and* step due
dates, on every face), project dates (a project's own due date and every milestone still open), meetings,
logged 1-1s, and every Google calendar in its own colour. Legend chips toggle each source and the
hidden set persists. Clicking an empty slot opens *New event* with a destination: any Google calendar you
can write to, or "Desk · task deadline" which creates a task instead.

---

## Keyboard

| Key | Where |
| --- | --- |
| `Enter` | submits any dialog |
| `Esc` | closes a dialog, leaves Zen mode |
| `Ctrl`/`Cmd` + `Enter` | saves a journal entry |
| `Tab` | inserts two spaces inside the note editor |
