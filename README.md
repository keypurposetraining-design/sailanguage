# Assessment Dashboard

A presentation dashboard for showing student assessment results to management on a projector.

It runs entirely in the browser. There is no server, no login, no build step and no internet
connection required — every library is a local copy in `lib/`. Your data and logo stay on your
laptop, in the browser's own storage.

---

## Opening it

**Either** double-click `index.html`.

**Or**, in VS Code, right-click `index.html` and choose **Open with Live Server**.

Live Server is slightly preferable — some browsers are stricter about local files — but both work,
and both work with the Wi-Fi switched off.

Use Chrome or Edge. Firefox works too.

---

## The two modes

### Setup mode — your preparation

This is what you see when you open the app. Nobody else should ever see it.

1. **Data** — drag your spreadsheets onto the drop zone, or click to browse. Each file becomes a
   card showing its name, when you added it, how many rows it holds and how many courses it covers.
   Use the switch to include or exclude a file from the figures; use the bin to delete it.
2. **Branding** — upload your logo. The app crops the empty margin off it, pulls the main colours
   out of it, checks each colour for contrast and builds the theme. See *Branding* below.
3. **Settings** — presentation title, institute name, pass mark, what to call a group (*Course*,
   *Batch*, *Level* or *Department*) and its parent (*Centre*, *Branch* or *College*), and which
   slides to include.

The bar across the bottom is a preflight check: total students, courses, centres, the overall
average and pass rate, and how many slides your deck will have. Read it before you walk into the room.

### Presentation mode — what management sees

Press **Start Presentation**. The app goes fullscreen and every setup control disappears — no
upload buttons, no file names, no settings, no delete buttons. Only the deck.

**Preview** does the same thing without going fullscreen, which is handy for rehearsing.

Press **Esc** to come back to Setup.

---

## Presenter keys

Works with a presentation clicker, which normally sends Page Up / Page Down.

| Key | What it does |
|---|---|
| `→` &nbsp; `Space` &nbsp; `Page Down` | Next slide |
| `←` &nbsp; `Page Up` | Previous slide |
| `Home` | Back to the Overview slide |
| `→` *(on the last slide)* | Loops round to the front page, so the deck can run twice |
| `End` | Jump to the last slide |
| `1`–`9` | Open that course's detail view (A–Z order, as shown on the league table and tiles) |
| `A` | Every student, ranked, 39 to a page |
| `←` &nbsp; `→` &nbsp; `Page Up` &nbsp; `Page Down` *(in a list)* | Previous / next page of the list |
| `Esc` | Step back one level of drill-down; press again at the top to leave the presentation |
| `B` | Blank screen with just your logo, like PowerPoint |
| `F` | Open or close the filter bar |
| `R` | Reset all filters |
| `?` | Show this key list on screen |

You can also click: a course tile or league row opens that course, and a student's name opens their
profile card.

---

## The slides

1. **Title** — logo, title, institute, date, total students assessed.
2. **Overview** — five KPI cards that count up from zero, a pass/fail bar and average by course.
3. **Course league table** — every course, listed **A–Z**, as an animated bar race. The number
   in front of each row is its **rank by average %**, so the ordering is easy to scan while the
   standings are still there to read; the top-ranked course gets a 🏆 wherever it falls in the
   alphabet, and the line underneath names the real leader. The table reshapes itself to however many courses the sheet holds: one column up to
   12, two up to 24, three beyond that. Once it splits into columns the bar moves *behind* each
   row as a proportional wash, which leaves the full course name room to be read — no
   "COMMERCE SECT…". The student count is dropped at that point; it is on the Courses tiles and
   in the drill-down.
4. **Courses** — one tile per course in the **same A–Z order as the league table**, so a course
   sits in the same place on both slides. The grid adds columns as the course count grows
   (2 up to 4 courses, through to 7 beyond 30). Every name gets two lines of space whether it
   needs them or not, so the big percentages line up across each row. From five rows down the
   tiles show just the name and the average — the student count and spark bar are dropped rather
   than shrinking the name below what reads from the back of a room. Only the first nine carry a
   number key. Click a tile (or press its number) to open:
   - the **top 10**, with ranks 1–3 on a gold/silver/bronze podium and a short confetti burst;
   - click any name for a **profile card** with an animated percentage ring, rank in the course,
     overall rank, a badge and the per-topic breakdown;
   - that course's KPIs and its own score distribution, whose bars are clickable too;
   - **All N students** in the header, for the whole course rather than just its top 10.
5. **Score distribution** — histogram across 0–39, 40–49, 50–59, 60–69, 70–79, 80–89, 90–100.
   **Click any bar** to see exactly who is in that band.
6. **Class-wise analysis** — only appears when your sheet has a Class column. Click a bar for the
   students in that class.
7. **Top and bottom performers** — the top 10 overall, plus the courses and classes needing attention.
8. **Promotion & grades** — the average score, how many students are promoted, and how many
   reached 60% or better, then a band per grade: Distinction (75%+), First class, Second class,
   Pass and Not promoted. The bands are built downwards from your pass mark, so changing the pass
   mark rebuilds them. **Click any band** to see exactly who is in it.
9. **Key insights** — four to six plain-English findings worked out from the data. Your talking points.
10. **Thank you / Q&A** — your logo and the four headline numbers (students, average, pass rate,
    courses) on the left, the closing message on the right, and a **Back to the start** button.
    Pressing `→` once more does the same, so you can loop back to the front page from the clicker
    without reaching for the laptop.

Slide 6 switches itself on only when the data supports it. You can turn any slide off in Settings.

### Seeing every student

Press `A` at any point, or use **All students** in the filter bar, to open the full list — every
student who passes the current filters, ranked, 39 to a page, with course, class and raw mark.
`←` and `→` turn the pages while the list is open, so it is drivable from a clicker. Anyone below
the pass mark is flagged in red down the left edge. Click a name for their profile card.

Lists open the same way from a histogram bar or a class bar, so a question like *"who were the
eleven in the 40s?"* is one click away. Drill-downs stack: `Esc` walks back one level at a time —
student → list → course → slide.

---

## Filters

Press `F`, or click the small **Filters** pill at the bottom left.

Filter by course, centre, class and score range. Every KPI, chart and leaderboard updates
immediately. Active filters show as chips in the top-right of every slide, so management can always
see what they are looking at — click a chip to clear it.

The **Find a student** box is there for when someone asks about one student: type two letters and
click the result to open their profile card.

**Reset** (or `R`) clears everything.

To put the panel away, click anywhere outside it, press `Esc`, press `F`, or use the `×` button.
That first click outside only dismisses the panel — it will not also drill into whatever was sitting
underneath it — so nothing opens by accident mid-presentation. Your filters stay applied either way.

---

## The spreadsheet

One row per student. The first sheet of the workbook is used. `.xlsx`, `.xls` and `.csv` all work.

Column names are matched ignoring case and extra spaces, and several wordings are accepted:

| Column | Required | Also accepted | Notes |
|---|---|---|---|
| Department | yes | Dept, Course, Course Name, Programme, Program, Subject, Stream | the group each student belongs to |
| College Name | yes | College, Centre, Center, Branch, Institute, Campus | |
| Student Name | yes | Student, Name, Candidate Name, Learner Name | |
| Mark | yes | Marks, Score, Obtained Marks, Marks Obtained | must be a number |
| Max Mark | no | Max Marks, Maximum Marks, Out Of, Full Marks | without it, the **Marks are out of** setting applies |
| Class | no | Section, Sec, Class / Section, Batch, Batch Name, Section Name, Group, Division, Div | turns on the class-wise slide |
| Topic columns | no | any other numeric column | used in the student profile and the insights |

### Check how your columns were read

After an upload, each file card in Setup has a **How the N columns were read** line. Open it and
every heading in your sheet is listed with what the app made of it &mdash; `Course`, `Centre`,
`Student`, `Mark`, `Class`, `Topic`, or **not used**.

This matters because a heading the app does not recognise is simply ignored, and the only visible
effect is a slide that never appears. If the **Class-wise** slide is greyed out in *Slides to
include*, it will say `needs a Class column` next to it; open the column list and look for your
class or section column sitting under *not used*. Rename that heading to **Class** in your
spreadsheet and upload the file again.

### How course and centre names are tidied

Course names are cleaned up for the screen, so the register's wording does not end up in front of
management:

| In your sheet | On the slides |
| --- | --- |
| `COMMERCE SECTION B` | `COMMERCE B` |
| `DEPARTMENT OF TAMIL` | `TAMIL` |
| `HISTORY DEPT` | `HISTORY` |
| `BSC CS ( A)` | `BSC CS (A)` |

Only the words *department*, *dept* and *section* are dropped, and only where they stand alone, so
`COMMERCE SECTION A` and `COMMERCE SECTION B` stay two separate courses. A course genuinely called
`Section A` is left as it is rather than cleaned away to nothing. **Your spreadsheet is never
changed** &mdash; this is display only, and it is applied to files already uploaded, so there is
nothing to re-upload.

Course and centre names that differ **only in capitals or spacing** are merged into one, and the
spelling that appears most often is the one shown. So `MANGAIYARKARASI COLLEGE` and
`Mangaiyarkarasi College` count as one centre, not two.

Key Insights never compares one centre against another, for the same reason: with names typed by
hand, that line kept pitting one spelling of a college against another spelling of the same
college. Names that are genuinely spelt differently are *not* merged &mdash; `Mangaiyarkarasi college of
arts and science for womens` and `Mangayarkarasi college of women's arts and sciences` stay two
separate centres, because the app cannot know they are the same place. If your centre count looks
too high, that is the cause: fix the spellings in the spreadsheet and upload again.

### Columns that are never treated as a score

A Google Forms export starts with a **Timestamp** column. Left alone, the app would read its date
serial as a question worth 46,000 marks that every student answered perfectly. Timestamp, Email
Address, phone and mobile numbers, roll and register numbers, dates, IDs and similar admin columns
are therefore never read as topics, and neither is any column whose scale works out above 200. They
show as **not used** in the column list.

### If your test is not out of 100

If your sheet has no **Max Mark** column, set **Marks are out of** in Settings to the real total
&mdash; 80, 50, whatever the paper was marked over. Every percentage, the pass rate, the
distribution bands and the CSV export follow it immediately; there is no need to re-upload. The
file card and the status line at the bottom both tell you which figure is in use.

Rows whose sheet *does* state a Max Mark keep it and ignore the setting, so a file mixing a 100-mark
paper with a 50-mark one still works as long as the column is filled in.

If any mark is larger than the total you set, the status line says so rather than quietly reporting
over 100%.

**Percentage** = Mark ÷ Max Mark × 100, rounded to one decimal place.

### Topic columns

Any extra numeric column is treated as a question or topic. Put the maximum in the header and the
app will use it exactly:

```
Listening (20)    Speaking (20)    Reading (20)    Writing (20)    Grammar (20)
```

Without the bracketed number the app infers a sensible maximum from the highest value in the column.
Stating it is better.

### Rows that get skipped

Every upload is validated. Bad rows are left out of every total and listed for you in Setup mode —
never during the presentation. A row is skipped when:

- Department, College Name or Student Name is blank;
- Mark is blank or is not a number;
- Max Mark is not a number, or is zero or less;
- Mark is negative, or is greater than Max Mark.

The panel shows the file, the sheet row number, the reason and the start of the row, so you can fix
the sheet and upload again.

### Sample file

`sample-data/sample.xlsx` holds 300 fictional students across 6 courses and 2 centres, with class
sections and five topic columns. Use it to try everything out. You can download it from the Setup
screen.

---

## Branding

Upload your logo once, in Setup. The app will:

- **crop the empty margin** off it, so the mark fills the space instead of its own white border;
- **pull out its three to five main colours** with a canvas, ignoring the background, the greys and
  the blended edge pixels;
- **check every colour against WCAG AA** (4.5:1) for use as text on the slide background, and darken
  any that is too light, showing you both the original and the adjusted value;
- **never use a red hue to highlight the leader** — the winning bar, crown and podium take the
  warmest non-red colour in your logo, so first place never reads as a warning.

The palette is shown in Setup with its contrast ratios. **Reset to default** returns to the built-in
blue/amber theme at any time.

Your logo appears top-left on every slide with a subtle glow, and large on the title and thank-you
slides.

---

## Exports

Both live in the filter bar (press `F`).

- **PDF** — every slide on its own landscape A4 page, with a footer carrying the title, institute,
  date, the active filters and the page number. Takes about ten seconds for ten slides.
- **CSV** — the currently filtered data, ranked highest first, including the topic columns.

Files are named after your presentation title and the date, e.g.
`assessment-report-20261222-2031.pdf`.

---

## Built for a projector

- Fixed 16:9 canvas, scaled to whatever screen it lands on. Tested at 1920×1080 and 1366×768.
- KPI numbers are at least 48px on screen even at 1366×768; body text at least 18px; chart labels at
  least 14px.
- Light theme by default, because projectors wash out dark ones. There is a dark toggle in Setup for
  working on your own screen.
- No slide ever scrolls. Everything fits.
- Values are printed directly on every bar. There are no legends and no tooltips, because neither is
  readable from the back of a room.
- Colour-blind-safe: red is reserved for failing results only, never as an ordinary series colour.
- If your system is set to "reduce motion", every animation is skipped.

---

## Before the meeting — five steps

1. **Upload today's sheet** and check the preflight bar at the bottom reads the student count you
   expect. If it mentions skipped rows, open the panel, fix the sheet and upload again.
2. **Set the title, institute name and pass mark**, and choose the wording (Course/Centre or
   whatever fits). Confirm the slide list.
3. **Press Preview and walk the whole deck** with the arrow keys. Open one course and one student so
   you know what the drill-down looks like before you do it in front of people.
4. **Read slide 9** — those are your talking points, and they are generated from today's numbers.
5. **Plug into the projector, press Start Presentation**, then press `Home`. Turn the Wi-Fi off if
   you like; it changes nothing.

---

## If something goes wrong

**My data disappeared after a refresh.** The preflight bar warns you if the browser is blocking
local storage (private browsing will do this). Use a normal window, or Live Server.

**The logo palette looks wrong.** Press *Reset to default*, or upload a version of the logo with a
transparent or plain background.

**The deck will not start.** The Start button needs at least one included dataset and at least one
slide switched on.

**Fullscreen did not happen.** Some browsers refuse it on local files. Press `F11`.

**A number looks wrong.** Check the active filter chips in the top-right — the deck only ever shows
the filtered data. Press `R` to clear.

---

## Files

```
index.html              the whole app shell
css/style.css           theme tokens, setup screen, slide layouts
js/data.js              storage, sheet parsing, validation, aggregation
js/theme.js             logo cropping, colour extraction, WCAG contrast
js/charts.js            Chart.js wrappers; direct value labels, no legends
js/app.js               setup mode, presentation mode, slides, filters, export
lib/                    local copies of SheetJS, Chart.js, html2canvas, jsPDF, canvas-confetti
sample-data/sample.xlsx 300 fictional students
sample-data/logo.png    the Sai Language Institute logo
```
