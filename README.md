# Lamp: Bible Reading Tracker

A single-page, offline-capable web app for a Bible reading plan that
reschedules itself. Ticking chapters is the only input. Every tick, untick
and new day rebuilds the plan from the chapters still unread.

Plain HTML, CSS and JavaScript. There is no backend and no build step.

**Live app:** https://sathvikrinny.github.io/bible-tracker/

## For new readers

A device that opens Lamp for the first time starts blank. The setup screen
asks **“Is this your first time reading the Bible?”**

- **Yes:** a gentle, story-first path. It starts with Mark, then John, Genesis,
  Luke and Acts, with Psalms and Proverbs mixed in, and leaves the hardest
  books (Leviticus, the long prophets) until the habit is settled. Pick 2, 3
  or 5 chapters a day (about 8–20 minutes) or your own number.
- **No:** choose a reading order (Genesis to Revelation, Books with Psalms
  between, or the first-time path) and a pace (a year, 6 months, 90 days,
  30 days, or your own number a day).

Every order still covers all 1,189 chapters. To keep readers going, the app also:

- shows a one-line intro for each book on today's list, and a time estimate;
- offers **Keep going** once today's reading is done, so you can read ahead
  from tomorrow (it counts today and brings the finish date forward);
- has **Your pace** in Settings: step the chapters a day up or down, or
  switch order, and the plan is rebuilt from today with your history kept;
- shows your streak on Today and celebrates each finished book.
- shows a **verse of the day** (King James Version, public domain) on Today;
- has **Notes for today** under the reading, saved as you type and synced
  with your other devices; past notes are listed on the Progress page;
- offers a **Share** button when you finish a book, which makes a picture to
  send to friends (or saves it, where the browser can't share files);
- has a **Daily reminder** in Settings: "Add to my calendar" downloads a
  repeating calendar event that alerts you even when Lamp is closed, and an
  optional notification from Lamp itself if today's reading isn't done.

## The original plan (the author's own)


- **Already read:** Genesis to Deuteronomy, Psalms 1–20, and Matthew to Acts
  (finished in an earlier plan). That is 324 of 1,189 chapters, leaving 865.
- **Order:** the same as the earlier "What's left" plan: the books in Bible
  order, with blocks of Psalms between them. Psalms 21–34, Joshua, Judges,
  Ruth, Psalms 35–51, 1–2 Samuel, Psalms 52–68, 1–2 Kings, Psalms 69–85,
  1 Chronicles to Esther, Psalms 86–102, Job, Proverbs, Ecclesiastes, Song of
  Songs, Psalms 103–119, Isaiah, Jeremiah, Lamentations, Psalms 120–136,
  Ezekiel, Daniel, Hosea to Malachi, Psalms 137–150, then Romans to Revelation.
  The order is defined in `js/data.js`.
- **Starts** Tue 10 Nov 2026. Each day has a morning session (6–8 AM) and an
  evening session (8:30–10:30 PM).
- **Pace:** 50 chapters a day, aiming to finish on 29 Nov. If that doesn't fit,
  spillover days are added from 30 Nov to 5 Dec.
- **Hard limit:** 5 Dec. If the chapters left won't fit by then at 50 a day, the
  daily target goes up just enough to finish on 5 Dec, and a notice says so.

## How the scheduling works (`js/schedule.js`)

1. Today's list holds the chapters you ticked today, plus the next unread
   chapters in reading order, up to the daily rate. The list doesn't change as
   you tick, and it grows if you read past the target.
2. The chapters left over fill the following days in order, at the daily rate.
3. Days after the target finish are marked as spillover days.
4. If `unread > rate × days left until the hard limit`, the rate becomes
   `ceil(unread / days left)`.
5. Missed days need no action. When the date changes, today's list starts from
   the first unread chapter. The app checks the date once a minute and whenever
   it comes back to the foreground.

Ticking a chapter on any screen (Plan, Books) marks it as read today.

## Files

```
index.html            app shell
css/styles.css        design tokens, light and dark themes, layout
js/data.js            66 books, chapter counts, reading order, chapters already read
js/schedule.js        pure scheduling logic (no DOM)
js/app.js             UI, storage, import and export
sw.js                 service worker (offline support)
manifest.webmanifest  PWA manifest
icons/                app icons
tests/                scheduling tests (Node's built-in test runner)
```

## Run locally

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

To preview any date, add `?today=YYYY-MM-DD`, for example
`http://localhost:8000/?today=2026-11-25#plan`.

## Tests

Requires Node 18 or later:

```bash
node --test tests/*.test.js
```

The tests cover: the starting state, the day before the plan starts,
skipping a day, reading 40 of 50, reading 60, falling behind past 5 Dec, being
exactly at the limit, the date passing the hard limit, unticking, changing the
daily target, finishing the plan, and streaks.

## Deploy (GitHub Pages)

The site is published from the `gh-pages` branch. To publish changes:

```bash
git push origin main
git push origin main:gh-pages
```

GitHub Pages rebuilds in a minute or two. Whenever you change a file, also
change `VERSION` in `sw.js`, `APP_VERSION` in `js/app.js` and the `?v=` numbers in `index.html`. Otherwise installed copies keep showing the
old version.

On your phone, open the live link and choose **Add to Home Screen** to install
the app. It works offline after the first visit.

## Sync between devices

**Settings → Sync between devices** keeps a tablet and a phone in step. It
uses a secret gist on your own GitHub account (`lamp-bible-tracker.json`),
never this public repository.

1. Create a token at
   https://github.com/settings/tokens/new?scopes=gist&description=Lamp%20reading%20tracker
   with only the `gist` permission, and an expiry after the plan ends.
2. Paste it into Settings on each device and tap **Connect**.

Each tick or untick is stamped with the time it changed. When devices sync,
the newest change to each chapter wins. Progress saved before sync existed is
combined, so the first sync doesn't lose ticks from either device. The token
stays in that browser only and is never put in backups. On any other device
the app has no token, so it shows an empty plan.

The merge logic is in `js/sync.js` and tested in `tests/sync.test.js`.

## Data and backup

Progress is saved in `localStorage` in the browser you use. To keep a copy or
move to another device, use **Settings → Export JSON**, then **Import JSON** on
the other device. **Reset** returns the tracker to its starting point.
