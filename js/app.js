/* Lamp — UI layer. All scheduling lives in schedule.js; this file only
 * stores ticks, asks the scheduler for a fresh plan and draws it. */
(function () {
  'use strict';

  var BD = window.BibleData;
  var S = window.Schedule;
  var D = S.dates;

  var APP_VERSION = '14';
  var STORE_KEY = 'lamp.bible-tracker.v1';
  var DEFAULTS = { dailyTarget: 50, startDate: '2026-11-10', targetEnd: '2026-11-29', hardEnd: '2026-12-05', planType: 'lamp' };
  var MIN_PER_CHAPTER = 4;   // average reading time, used for estimates
  var SESSIONS = {
    morning: { label: 'Morning', time: '6:00 – 8:00 AM' },
    evening: { label: 'Evening', time: '8:30 – 10:30 PM' }
  };

  // ?today=YYYY-MM-DD lets you preview any day (handy for checking the plan).
  var params = new URLSearchParams(location.search);
  var TODAY_OVERRIDE = D.isDate(params.get('today') || '') ? params.get('today') : null;
  function todayStr() { return TODAY_OVERRIDE || D.local(); }

  /* ---------------- State & storage ---------------- */

  var storageOk = true;
  var state = load();
  var lastToday = todayStr();
  var expanded = {};          // plan rows opened by the reader
  var openBook = null;        // key of the book shown in the dialog
  var confirmingReset = false;
  var settingsError = '';
  var lastRingPct = 0;

  /* A brand-new device starts empty and shows the setup screen. */
  function seed() {
    return { version: 1, seed: 4, setup: false, read: {}, stamps: {}, notes: {}, settings: Object.assign({}, DEFAULTS), settingsAt: 0 };
  }

  function sanitize(obj) {
    if (!obj || typeof obj !== 'object' || !obj.read || typeof obj.read !== 'object') return null;
    var valid = {};
    BD.order.forEach(function (id) { valid[id] = true; });
    var read = {};
    Object.keys(obj.read).forEach(function (k) {
      var v = obj.read[k];
      if (valid[k] && (v === 'pre' || D.isDate(v))) read[k] = v;
    });
    var s = Object.assign({}, DEFAULTS);
    var src = obj.settings || {};
    var t = Number(src.dailyTarget);
    if (isFinite(t) && t >= 1 && t <= BD.total) s.dailyTarget = Math.round(t);
    ['startDate', 'targetEnd', 'hardEnd'].forEach(function (k) { if (D.isDate(src[k])) s[k] = src[k]; });
    s.planType = BD.orders[src.planType] ? src.planType : 'lamp';
    if (!(s.startDate <= s.targetEnd && s.targetEnd <= s.hardEnd)) {
      s.startDate = DEFAULTS.startDate; s.targetEnd = DEFAULTS.targetEnd; s.hardEnd = DEFAULTS.hardEnd;
    }
    // Older saves did not know that Deuteronomy 16–34 and Matthew–Acts were already read.
    // These were read before the plan, even if they were ticked on a plan day,
    // so they must not count toward any day's reading.
    if (!(obj.seed >= 4)) BD.addedLater.forEach(function (id) { read[id] = 'pre'; });
    // When each chapter was last ticked or unticked (used to merge devices).
    var stamps = {};
    Object.keys(obj.stamps || {}).forEach(function (k) {
      var n = Number(obj.stamps[k]);
      if (valid[k] && isFinite(n) && n > 0) stamps[k] = n;
    });
    var settingsAt = Number(obj.settingsAt);
    // Saves made before the setup screen existed belong to someone already reading.
    var setup = obj.setup !== false;
    // Notes: one per day, { text, at }. An empty text is kept so a deletion syncs.
    var notes = {};
    Object.keys(obj.notes || {}).forEach(function (d) {
      var x = obj.notes[d];
      if (D.isDate(d) && x && typeof x.text === 'string') notes[d] = { text: x.text.slice(0, 5000), at: Number(x.at) || 0 };
    });
    return { version: 1, seed: 4, setup: setup, read: read, stamps: stamps, notes: notes, settings: s, settingsAt: isFinite(settingsAt) && settingsAt > 0 ? settingsAt : 0 };
  }

  function load() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (raw) {
        var parsed = sanitize(JSON.parse(raw));
        if (parsed) return parsed;
      }
    } catch (e) { storageOk = false; }
    return seed();
  }

  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); storageOk = true; }
    catch (e) { storageOk = false; }
  }

  /* Every change to a tick goes through here, so other devices can tell
   * which change is newer. */
  function setRead(id, v) {
    if (v) state.read[id] = v; else delete state.read[id];
    state.stamps[id] = Date.now();
  }
  /* Make a whole new copy of the progress (reset, import, undo) win over
   * what other devices have. */
  function stampAll() {
    var now = Date.now();
    BD.order.forEach(function (id) { state.stamps[id] = now; });
    state.settingsAt = now;
  }

  function plan() {
    return S.buildSchedule({ order: orderIds(), read: state.read, today: todayStr(), settings: state.settings });
  }
  function orderIds(type) { return BD.orders[type || state.settings.planType || 'lamp'].ids; }

  /* Settings for reading `daily` chapters a day from today (or from the
   * start date, if the plan hasn't begun), keeping the history. */
  function paceFrom(daily, planType) {
    var s = state.settings, today = todayStr();
    var planStart = today < s.startDate ? s.startDate : today;
    var left = BD.order.filter(function (id) { return !state.read[id] || (state.read[id] === today && planStart === today); }).length;
    var targetEnd = D.add(planStart, Math.max(1, Math.ceil(left / daily)) - 1);
    return { dailyTarget: daily, startDate: s.startDate, targetEnd: targetEnd, hardEnd: D.add(targetEnd, 6), planType: planType || s.planType };
  }
  function minutes(chapters) {
    var m = chapters * MIN_PER_CHAPTER;
    return m < 60 ? 'about ' + m + ' min' : 'about ' + (Math.round(m / 30) / 2) + ' h';
  }

  /* ---------------- Formatting ---------------- */

  var fmtCache = {};
  function fmtDate(s, opts) {
    var k = JSON.stringify(opts);
    var f = fmtCache[k] || (fmtCache[k] = new Intl.DateTimeFormat('en-GB', Object.assign({ timeZone: 'UTC' }, opts)));
    return f.format(new Date(D.parse(s)));
  }
  var short = function (s) { return fmtDate(s, { weekday: 'short', day: 'numeric', month: 'short' }); };
  var dayMonth = function (s) { return fmtDate(s, { day: 'numeric', month: 'short' }); };
  var weekday = function (s) { return fmtDate(s, { weekday: 'short' }); };
  var long = function (s) { return fmtDate(s, { weekday: 'long', day: 'numeric', month: 'long' }); };
  var nf = new Intl.NumberFormat('en-GB');
  function n(x) { return nf.format(x); }
  function plural(x, one, many) { return n(x) + ' ' + (x === 1 ? one : (many || one + 's')); }
  function nameOf(key) { return BD.byKey[key].name; }
  function ranges(ids) { return S.formatRanges(ids, nameOf); }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  var STATUS_LABEL = {
    'on-track': 'On track', behind: 'Behind', 'over-limit': 'Over the limit', complete: 'Complete'
  };
  var KIND_LABEL = {
    done: 'Done', missed: 'Missed', today: 'Today', upcoming: 'Upcoming', spillover: 'Spillover', prestart: 'Today'
  };

  /* ---------------- Icons ---------------- */
  var ICON = {
    sun: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/></svg>',
    moon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z"/></svg>',
    check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
    alert: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 8v5M12 16.5v.5"/><circle cx="12" cy="12" r="9"/></svg>',
    info: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/></svg>',
    seed: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21v-8"/><path d="M12 13c0-4 3-7 8-7 0 4-3 7-8 7Z"/><path d="M12 15c0-3-2.5-5.5-7-5.5 0 3 2.5 5.5 7 5.5Z"/></svg>',
    book: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5C7 4 10 4 12 6c2-2 5-2 8-.5V19c-3-1.5-6-1.5-8 .5-2-2-5-2-8-.5V5.5Z"/><path d="M12 6v13.5"/></svg>',
    back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
    flame: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3c1 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-2.2 1-3.7 2.2-4.8.2 1.6 1 2.6 2 3C10.6 8.6 11 5.6 12 3Z"/></svg>',
    bell: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15L6 16Z"/><path d="M10 20.5a2 2 0 0 0 4 0"/></svg>',
    clock: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>',
    close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
    lamp: '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M16 4c3 4 5 6.5 5 9.5a5 5 0 0 1-10 0C11 10.5 13 8 16 4Z" fill="currentColor"/><path d="M4 21c4-1.5 8-1.5 12 1 4-2.5 8-2.5 12-1v6c-4-1.5-8-1.5-12 1-4-2.5-8-2.5-12-1v-6Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>'
  };

  /* ---------------- Shared pieces ---------------- */

  function chip(id, ctx) {
    var p = BD.parseId(id);
    var on = !!state.read[id];
    return '<button type="button" class="ch" role="checkbox" aria-checked="' + on + '" data-id="' + id +
      '" data-focus="' + ctx + ':' + id + '" aria-label="' + esc(nameOf(p.key) + ' ' + p.ch) + '">' + p.ch + '</button>';
  }

  // Groups of consecutive chapters from the same book. `origin` (optional)
  // maps a chapter to the earlier day it was carried over from.
  function chapterGroups(ids, ctx, origin) {
    origin = origin || {};
    var groups = [];
    ids.forEach(function (id) {
      var key = BD.parseId(id).key, from = origin[id] || '', last = groups[groups.length - 1];
      if (last && last.key === key && last.from === from) last.ids.push(id);
      else groups.push({ key: key, from: from, ids: [id] });
    });
    return groups.map(function (g) {
      var first = BD.parseId(g.ids[0]).ch, last = BD.parseId(g.ids[g.ids.length - 1]).ch;
      var label = g.ids.length === 1 ? first : first + '–' + last;
      var tag = g.from ? ' <span class="carried">Left from ' + esc(short(g.from)) + '</span>' : '';
      return '<div class="group"><p class="group-name"><b>' + esc(nameOf(g.key)) + '</b> ' + label + tag + '</p>' +
        '<div class="chips">' + g.ids.map(function (id) { return chip(id, ctx); }).join('') + '</div></div>';
    }).join('');
  }

  function readCount(ids) { return ids.filter(function (id) { return state.read[id]; }).length; }

  function noticeFor(p) {
    var s = state.settings;
    if (p.status === 'complete') return '';
    if (p.pastHardEnd) {
      return notice('bad', 'The ' + dayMonth(s.hardEnd) + ' limit has passed',
        esc('All ' + plural(p.unreadCount, 'remaining chapter') + ' are on today’s list. Change your pace in Settings to spread them out.'), 'past-limit');
    }
    if (p.overLimit) {
      return notice('bad', 'Daily target raised to ' + p.rate + ' chapters',
        esc('At ' + p.base + ' a day the remaining ' + n(p.need) + ' chapters would run past ' + dayMonth(s.hardEnd) +
        '. Reading ' + p.rate + ' a day keeps the finish on ' + short(p.finishDate) + '.'), 'over-limit');
    }
    if (p.status === 'behind') {
      return notice('warn', plural(p.spilloverDays, 'spillover day') + ' added',
        esc('At ' + p.base + ' a day you finish on ' + short(p.finishDate) + ', after the ' + dayMonth(s.targetEnd) +
        ' target. The plan still ends by ' + dayMonth(s.hardEnd) + '.'), 'spillover');
    }
    return '';
  }
  // `key` (optional) adds a close button; a closed notice stays hidden for the rest of the day.
  function notice(kind, title, body, key) {
    if (key && isDismissed(key)) return '';
    return '<div class="notice ' + kind + (key ? ' closable' : '') + '" role="note">' + (kind === 'info' ? ICON.info : ICON.alert) +
      '<div><strong>' + esc(title) + '</strong><span>' + body + '</span></div>' +
      (key ? '<button type="button" class="notice-close" data-action="dismiss" data-key="' + key + '" aria-label="Hide this notice for today">' + ICON.close + '</button>' : '') + '</div>';
  }
  var DISMISS_KEY = 'lamp.dismissed.v1';
  function dismissed() { try { return JSON.parse(localStorage.getItem(DISMISS_KEY) || '{}') || {}; } catch (e) { return {}; } }
  function isDismissed(key) { return dismissed()[key] === todayStr(); }
  function setDismissed(key, on) {
    var d = dismissed(), today = todayStr();
    Object.keys(d).forEach(function (k) { if (d[k] !== today) delete d[k]; });   // forget older days
    if (on) d[key] = today; else delete d[key];
    try { localStorage.setItem(DISMISS_KEY, JSON.stringify(d)); } catch (e) {}
  }

  function badge(kind, label) { return '<span class="badge ' + kind + '">' + esc(label) + '</span>'; }

  function dayNumber(date) {
    var s = state.settings;
    var idx = D.diff(date, s.startDate) + 1;
    var len = D.diff(s.targetEnd, s.startDate) + 1;
    if (idx < 1) return 'Before the plan';
    if (idx <= len) return 'Day ' + idx + ' of ' + len;
    return 'Spillover day ' + (idx - len);
  }

  /* ---------------- Views ---------------- */

  function viewToday(p) {
    var html = '';
    var t = p.todayEntry;
    var st = S.streaks(state.read, p.today);

    // Hero: the day, the streak and the verse of the day; the big numbers sit on one quiet line.
    var verse = window.LampVerses && LampVerses.forDate(p.today);
    var pctAll = p.totalRead / p.total * 100;
    html += '<section class="hero" aria-labelledby="dayTitle"><div class="hero-top"><p class="eyebrow">' + esc(dayNumber(p.today)) + '</p>' +
      (st.current ? '<span class="streak-chip">' + ICON.flame + plural(st.current, 'day') + ' in a row</span>' : '') + '</div>' +
      '<h1 class="hero-title" id="dayTitle">' + esc(long(p.today)) + '</h1>' +
      (verse ? '<figure class="hero-verse"><blockquote>' + esc(verse.text) + '</blockquote><figcaption>' + esc(verse.ref) +
        ' <span>' + esc(LampVerses.translation) + '</span></figcaption></figure>' : '');
    if (p.status !== 'complete') {
      html += '<div class="hero-bar" role="progressbar" aria-label="Whole Bible" aria-valuemin="0" aria-valuemax="' + p.total + '" aria-valuenow="' + p.totalRead + '"><span style="width:' + pctAll.toFixed(2) + '%"></span></div>' +
        '<p class="hero-note"><span><b>' + Math.floor(pctAll) + '%</b> of the Bible read</span><span>' + n(p.unreadCount) + ' left, finish <b>' + esc(dayMonth(p.finishDate)) + '</b></span></p>';
    }
    html += '</section>';

    html += noticeFor(p);

    if (p.status === 'complete') {
      html += '<section class="card celebrate">' + ICON.lamp +
        '<h2 class="card-title">The whole Bible, read</h2><p class="muted">All ' + n(p.total) +
        ' chapters are ticked. Finished on ' + esc(long(p.finishDate)) + '.</p>' +
        '<p class="muted small">Ready for another round? Reset in Settings and pick a new order.</p></section>';
      return html;
    }

    var done = readCount(t.chapters);
    var total = t.chapters.length;
    var pct = total ? Math.round(done / total * 100) : 0;
    var allDone = done === total;

    html += '<section class="card today-card' + (allDone ? ' is-done' : '') + '" aria-labelledby="todayTitle">';
    html += '<div class="card-head"><h2 class="card-title" id="todayTitle">' + (t.kind === 'prestart' ? 'Head start' : 'Today’s reading') + '</h2>' +
      '<span class="time-est">' + ICON.clock + minutes(total - done || total) + (allDone ? '' : ' left') + '</span></div>';

    html += '<div><div class="today-count"><b class="num">' + done + '</b><span class="muted">of ' + total + ' chapters read</span></div>' +
      '<div class="bar' + (allDone ? ' good' : '') + '" style="--w:' + pct + '%" role="progressbar" aria-label="Today’s progress" aria-valuemin="0" aria-valuemax="' + total + '" aria-valuenow="' + done + '"><span></span></div></div>';

    // What today's books are about (at most four, in reading order).
    var keys = [];
    t.chapters.forEach(function (id) { var k = BD.parseId(id).key; if (keys.indexOf(k) < 0) keys.push(k); });
    if (keys.length) {
      // Folded away unless the reader is on the first-time path.
      var openAbout = aboutOpen !== null ? aboutOpen : state.settings.planType === 'beginner';
      html += '<details class="about" id="aboutBooks"' + (openAbout ? ' open' : '') + '><summary>About ' + (keys.length === 1 ? esc(nameOf(keys[0])) : 'these books') + '</summary>' +
        '<ul class="intros">' + keys.slice(0, 4).map(function (k) {
        return '<li><b>' + esc(nameOf(k)) + '</b> ' + esc(BD.intros[k] || '') + '</li>';
      }).join('') + (keys.length > 4 ? '<li class="muted">and ' + plural(keys.length - 4, 'more book') + '</li>' : '') + '</ul></details>';
    }

    var carried = t.carried || {};
    var carriedIds = t.chapters.filter(function (id) { return carried[id]; });
    if (carriedIds.length) {
      var byDay = {};
      carriedIds.forEach(function (id) { (byDay[carried[id]] = byDay[carried[id]] || []).push(id); });
      html += notice('info', plural(carriedIds.length, 'chapter') + ' carried over',
        Object.keys(byDay).sort().map(function (d) {
          return esc(ranges(byDay[d])) + ' (left from ' + esc(short(d)) + ')';
        }).join('; ') + '. They come first today, in reading order.', 'carried');
    }

    if (t.kind === 'prestart') {
      html += '<div class="session"><p class="muted small">The plan starts ' + esc(long(state.settings.startDate)) +
        '. Anything you don’t finish today moves to the first day automatically.</p>' + chapterGroups(t.chapters, 'today') + '</div>';
    } else if (total < 10) {
      // Small daily portions read in one sitting.
      html += '<div class="session">' + chapterGroups(t.chapters, 'today', carried) + '</div>';
    } else {
      var half = Math.ceil(total / 2);
      [['morning', t.chapters.slice(0, half), ICON.sun], ['evening', t.chapters.slice(half), ICON.moon]].forEach(function (x) {
        var info = SESSIONS[x[0]], ids = x[1];
        if (!ids.length) return;
        html += '<div class="session" aria-label="' + info.label + ' session">' +
          '<div class="session-head"><p class="session-name">' + x[2] + info.label + ' <span class="session-time">' + info.time + '</span></p>' +
          '<span class="session-progress">' + readCount(ids) + ' / ' + ids.length + '</span></div>' +
          chapterGroups(ids, 'today', carried) + '</div>';
      });
    }

    html += '<div class="today-foot">' + (allDone
      ? '<p class="done-state">' + ICON.check + 'Today’s reading is done. Well done!</p>'
      : '<p class="muted small">' + plural(total - done, 'chapter') + ' left today</p>') +
      (allDone ? '' : '<button type="button" class="btn primary" data-action="mark-today">' + ICON.check + 'Mark all done</button>') + '</div>';
    html += '</section>';

    // Keep going: once today is done, offer the next chapters right here.
    var nextDay = p.upcoming[0];
    if (allDone && nextDay && t.kind !== 'prestart') {
      var ahead = nextDay.chapters.slice(0, Math.min(nextDay.chapters.length, Math.max(3, Math.min(p.rate, 10))));
      html += '<section class="card keep-going" aria-labelledby="aheadTitle"><div class="card-head"><div>' +
        '<h2 class="section-title" id="aheadTitle">Enjoying it? Keep going</h2>' +
        '<p class="muted small">Read ahead from tomorrow. Anything you tick now counts today and moves your finish date earlier.</p></div></div>' +
        chapterGroups(ahead, 'ahead') +
        '<div class="btn-row"><button type="button" class="btn" data-action="go-pace">Read more every day</button></div></section>';
    }

    html += noteCard(p.today, t.chapters);

    // Tomorrow, in one line.
    var tomorrow = p.upcoming[0];
    html += '<nav class="next-line" aria-label="What’s next">' +
      (tomorrow ? '<a href="#plan" class="next-link"><span class="muted small">Tomorrow, ' + esc(short(tomorrow.date)) + '</span><b>' + esc(ranges(tomorrow.chapters)) + '</b></a>' : '<span></span>') +
      '<span class="next-actions"><a class="btn ghost" href="#plan">Full plan</a><button type="button" class="btn ghost" data-action="go-pace">Change pace</button></span></nav>';
    return html;
  }

  /* ---------------- Notes ---------------- */
  var aboutOpen = null, notesOpen = null;   // what the reader opened or closed this session
  function noteCard(date, ids) {
    var note = state.notes[date];
    var has = !!(note && note.text.trim());
    var open = notesOpen !== null ? notesOpen : has;
    return '<details class="card notes" id="notesBox"' + (open ? ' open' : '') + '><summary><span class="section-title" id="notesTitle">' +
      (has ? 'Your note for today' : 'Add a note for today') + '</span>' +
      '<span class="note-status muted small" id="noteStatus" aria-live="polite">' + (has ? 'Saved' : '') + '</span></summary>' +
      '<label class="visually-hidden" for="noteText">Your notes for ' + esc(long(date)) + '</label>' +
      '<textarea id="noteText" data-date="' + date + '" rows="3" maxlength="5000" placeholder="What stood out to you? A verse, a question, a prayer…">' + esc(note ? note.text : '') + '</textarea>' +
      '<p class="muted small">Saved as you type' + (syncCfg ? ' and synced to your devices.' : ' on this device.') + ' Past notes are on the Progress page.</p></details>';
  }

  var noteTimer = null;
  function saveNoteSoon(el) {
    var date = el.getAttribute('data-date');
    var status = document.getElementById('noteStatus');
    if (status) status.textContent = 'Saving…';
    clearTimeout(noteTimer);
    noteTimer = setTimeout(function () {
      state.notes[date] = { text: el.value.slice(0, 5000), at: Date.now() };
      save(); schedulePush();
      if (status) status.textContent = el.value ? 'Saved' : '';
    }, 500);
  }

  function notesList() {
    var dates = Object.keys(state.notes).filter(function (d) { return state.notes[d].text.trim(); }).sort().reverse();
    if (!dates.length) {
      return '<section class="card settings-stack"><h2 class="section-title">Your notes</h2>' +
        '<p class="muted small">Notes you write under today’s reading will appear here, newest first.</p></section>';
    }
    var byDate = {};
    BD.order.forEach(function (id) { var v = state.read[id]; if (v && v !== 'pre') (byDate[v] = byDate[v] || []).push(id); });
    return '<section class="card settings-stack" aria-labelledby="notesListTitle"><h2 class="section-title" id="notesListTitle">Your notes</h2>' +
      '<div class="note-list">' + dates.slice(0, 30).map(function (d) {
        return '<article class="note-item"><p class="note-date"><b>' + esc(long(d)) + '</b>' + (byDate[d] ? ' <span class="muted">' + esc(ranges(byDate[d])) + '</span>' : '') + '</p>' +
          '<p class="note-text">' + esc(state.notes[d].text) + '</p></article>';
      }).join('') + '</div></section>';
  }

  function viewProgress(p) {
    var s = state.settings;
    var pct = p.totalRead / p.total * 100;
    var R = 72, C = 2 * Math.PI * R;
    var html = '<div class="page-head"><p class="eyebrow">Dashboard</p><h1 class="page-title">Progress</h1></div>';
    html += noticeFor(p);

    html += '<section class="card"><div class="hero-progress">' +
      '<div class="ring" role="img" aria-label="' + Math.floor(pct) + ' percent of the Bible read">' +
      '<svg viewBox="0 0 168 168"><circle class="track" cx="84" cy="84" r="' + R + '"/>' +
      '<circle class="value" id="ringValue" cx="84" cy="84" r="' + R + '" stroke-dasharray="' + C.toFixed(2) + '" stroke-dashoffset="' + (C * (1 - lastRingPct / 100)).toFixed(2) + '" data-target="' + (C * (1 - pct / 100)).toFixed(2) + '"/></svg>' +
      '<div class="ring-label"><b class="num">' + Math.floor(pct) + '%</b><span>read</span></div></div>' +
      '<div class="hero-copy"><div class="card-head"><p class="big num">' + n(p.totalRead) + ' <span class="muted">of ' + n(p.total) + '</span></p>' +
      badge(p.status, STATUS_LABEL[p.status]) + '</div>' +
      '<div class="bar" style="--w:' + pct.toFixed(2) + '%" role="progressbar" aria-label="Chapters read" aria-valuemin="0" aria-valuemax="' + p.total + '" aria-valuenow="' + p.totalRead + '"><span></span></div>' +
      '<p class="muted small">' + (p.status === 'complete' ? 'Every chapter is read.' : 'Target finish ' + esc(short(s.targetEnd)) + ' · hard limit ' + esc(short(s.hardEnd))) + '</p></div></div></section>';
    lastRingPct = pct;

    html += '<div class="stats">' +
      stat('Chapters left', n(p.unreadCount), plural(p.readTodayCount, 'chapter') + ' read today') +
      stat('Today’s target', p.status === 'complete' ? '—' : String(p.rate), p.overLimit ? 'raised from ' + p.base : 'chapters a day') +
      stat('Projected finish', p.status === 'complete' ? dayMonth(p.finishDate) : dayMonth(p.finishDate), p.status === 'complete' ? 'finished' : weekday(p.finishDate) + (p.finishDate > s.targetEnd ? ' · spillover' : '')) +
      stat('Days to ' + dayMonth(s.hardEnd), String(p.readingDaysLeft), 'reading days, today included') +
      '</div>';

    var st = S.streaks(state.read, p.today);
    var counts = S.countsByDate(state.read);
    var week = '';
    for (var i = 6; i >= 0; i--) {
      var d = D.add(p.today, -i);
      var c = counts[d] || 0;
      var cls = c >= p.base ? 'full' : c > 0 ? 'some' : '';
      week += '<div class="week-day' + (i === 0 ? ' is-today' : '') + '"><span class="wd">' + esc(weekday(d).slice(0, 2)) + '</span>' +
        '<span class="dot ' + cls + '" aria-label="' + esc(short(d)) + ': ' + plural(c, 'chapter') + '">' + (c || '') + '</span></div>';
    }
    html += '<section class="card" aria-labelledby="streakTitle"><div class="card-head"><h2 class="section-title" id="streakTitle">Streak</h2></div>' +
      '<div class="streak-row" style="margin-top:12px"><div><div class="streak-num"><b>' + st.current + '</b><span class="muted">' + (st.current === 1 ? 'day' : 'days') + ' in a row</span></div></div>' +
      '<p class="muted small">Best: ' + plural(st.best, 'day') + '</p></div>' +
      '<div class="week" aria-label="Last seven days">' + week + '</div>' +
      '<p class="muted small" style="margin-top:14px">A filled circle means you read at least ' + p.base + ' chapters that day.</p></section>';
    html += notesList();
    return html;
  }

  function stat(label, value, note) {
    return '<div class="stat"><span class="stat-label">' + esc(label) + '</span><span class="stat-value">' + esc(value) + '</span><span class="stat-note">' + esc(note) + '</span></div>';
  }

  function viewPlan(p) {
    var s = state.settings;
    var html = '<div class="page-head"><p class="eyebrow">Full plan</p><h1 class="page-title">Every day, rebuilt live</h1>' +
      '<p class="page-sub">Unread chapters roll forward in order. Tap a day to tick its chapters.</p></div>';
    html += noticeFor(p);
    var future = p.upcoming.length + (p.todayEntry && p.todayEntry.kind === 'today' ? 1 : 0);
    html += '<div class="plan-summary"><span><b>' + plural(future, 'reading day') + '</b> left</span>' +
      '<span>Finish <b>' + esc(short(p.finishDate)) + '</b></span><span>Pace <b>' + p.rate + '</b> a day</span>' +
      '<span>Spillover window <b>' + esc(dayMonth(D.add(s.targetEnd, 1))) + '–' + esc(dayMonth(s.hardEnd)) + '</b></span></div>';

    var rows = [];
    p.history.forEach(function (d) { rows.push({ d: d, kind: d.kind }); });
    if (p.todayEntry) rows.push({ d: p.todayEntry, kind: p.todayEntry.kind === 'prestart' ? 'prestart' : 'today' });
    p.upcoming.forEach(function (d) { rows.push({ d: d, kind: d.kind }); });

    html += '<section class="card plan-list" aria-label="Plan days">';
    var lastSection = '';
    rows.forEach(function (r) {
      var d = r.d;
      if (d.planned) { pastRow(d); return; }
      var section = r.kind === 'done' || r.kind === 'missed' ? 'Past days' : r.kind === 'spillover' ? 'Spillover · by ' + dayMonth(s.hardEnd) : 'Ahead';
      if (r.kind === 'today' || r.kind === 'prestart') section = 'Ahead';
      if (section !== lastSection) { html += '<p class="plan-section-label">' + esc(section) + '</p>'; lastSection = section; }
      var isOpen = !!expanded[d.date];
      var done = readCount(d.chapters);
      var range = d.chapters.length ? ranges(d.chapters) : 'Nothing read';
      var countTxt = r.kind === 'done' ? plural(d.chapters.length, 'chapter') + ' read'
        : r.kind === 'missed' ? 'No chapters ticked'
        : (done ? done + ' / ' : '') + plural(d.chapters.length, 'chapter');
      var bodyId = 'day-' + d.date;
      var label = KIND_LABEL[r.kind];
      if (r.kind === 'today' && done === d.chapters.length && d.chapters.length) label = 'Done';
      html += '<div class="day' + (r.kind === 'today' || r.kind === 'prestart' ? ' is-today' : '') + '">' +
        '<button type="button" class="day-btn" data-action="toggle-day" data-date="' + d.date + '" aria-expanded="' + isOpen + '" aria-controls="' + bodyId + '" data-focus="day:' + d.date + '">' +
        '<span class="day-date"><b>' + esc(dayMonth(d.date)) + '</b><span>' + esc(weekday(d.date)) + '</span></span>' +
        '<span class="day-range">' + esc(range) + (r.kind === 'today' || r.kind === 'upcoming' || r.kind === 'spillover' ? '<span class="muted">Morning 6–8 AM · Evening 8:30–10:30 PM</span>' : '') + '</span>' +
        '<span class="day-side">' + badge(label === 'Done' ? 'done' : r.kind, label) + '<span class="day-count">' + esc(countTxt) + '</span></span></button>';
      if (isOpen && d.chapters.length) {
        html += '<div class="day-body" id="' + bodyId + '">' + chapterGroups(d.chapters, 'plan-' + d.date) + '</div>';
      } else if (isOpen) {
        html += '<div class="day-body" id="' + bodyId + '"><p class="muted small">Nothing was ticked on this day. Its chapters moved forward.</p></div>';
      }
      html += '</div>';
    });
    html += '</section>';
    return html;

    function pastRow(d) {
      if (lastSection !== 'Past days') { html += '<p class="plan-section-label">Past days</p>'; lastSection = 'Past days'; }
      var isOpen = !!expanded[d.date];
      var bodyId = 'day-' + d.date;
      var inPlan = {};
      d.planned.forEach(function (id) { inPlan[id] = true; });
      var extra = d.chapters.filter(function (id) { return !inPlan[id]; });
      var readOfPlan = d.planned.length - d.left.length;
      var countTxt = d.kind === 'done' ? 'All ' + d.planned.length + ' read'
        : d.kind === 'missed' ? plural(d.left.length, 'chapter') + ' moved forward'
        : readOfPlan + ' of ' + d.planned.length + ' read \u00b7 ' + d.left.length + ' moved forward';
      if (extra.length) countTxt += ' \u00b7 ' + extra.length + ' extra';
      var label = d.kind === 'partial' ? 'Partly read' : KIND_LABEL[d.kind];
      html += '<div class="day">' +
        '<button type="button" class="day-btn" data-action="toggle-day" data-date="' + d.date + '" aria-expanded="' + isOpen + '" aria-controls="' + bodyId + '" data-focus="day:' + d.date + '">' +
        '<span class="day-date"><b>' + esc(dayMonth(d.date)) + '</b><span>' + esc(weekday(d.date)) + '</span></span>' +
        '<span class="day-range">' + esc(d.planned.length ? ranges(d.planned) : ranges(d.chapters)) +
        (d.left.length ? '<span class="muted">Not read that day: ' + esc(ranges(d.left)) + '</span>' : '') + '</span>' +
        '<span class="day-side">' + badge(d.kind, label) + '<span class="day-count">' + esc(countTxt) + '</span></span></button>';
      if (isOpen) {
        html += '<div class="day-body" id="' + bodyId + '">' +
          (d.left.length ? '<p class="muted small">Chapters not read that day moved forward to the next day, in order. Tick them here when you read them.</p>' : '') +
          chapterGroups(d.planned, 'plan-' + d.date) +
          (extra.length ? '<p class="group-name">Read ahead that day</p>' + chapterGroups(extra, 'plan-x-' + d.date) : '') + '</div>';
      }
      html += '</div>';
    }
  }

  function bookStats(b) {
    var done = 0;
    for (var i = 1; i <= b.chapters; i++) if (state.read[BD.chapterId(b.key, i)]) done++;
    return { done: done, pct: Math.round(done / b.chapters * 100) };
  }

  function viewBooks() {
    var html = '<div class="page-head"><p class="eyebrow">66 books</p><h1 class="page-title">Books</h1>' +
      '<p class="page-sub">Tap a book to tick chapters. Any chapter you tick here counts as read today.</p></div>';
    [['ot', 'Old Testament'], ['nt', 'New Testament']].forEach(function (t) {
      var list = BD.books.filter(function (b) { return b.testament === t[0]; });
      var done = 0, all = 0;
      list.forEach(function (b) { done += bookStats(b).done; all += b.chapters; });
      html += '<section aria-labelledby="h-' + t[0] + '" style="display:flex;flex-direction:column;gap:12px">' +
        '<div class="card-head"><h2 class="section-title" id="h-' + t[0] + '">' + t[1] + '</h2><span class="muted small num">' + n(done) + ' / ' + n(all) + '</span></div>' +
        '<div class="books-grid">' + list.map(function (b) {
          var st = bookStats(b);
          var cls = st.done === b.chapters ? ' complete' : st.done === 0 ? ' untouched' : '';
          return '<button type="button" class="book' + cls + '" data-action="open-book" data-book="' + b.key + '" data-focus="book:' + b.key + '" aria-label="' + esc(b.name + ', ' + st.done + ' of ' + b.chapters + ' chapters read') + '">' +
            '<span class="book-top"><span class="book-name">' + esc(b.name) + '</span><span class="book-pct">' + st.pct + '%</span></span>' +
            '<span class="bar thin' + (st.done === b.chapters ? ' good' : '') + '" style="--w:' + st.pct + '%"><span></span></span></button>';
        }).join('') + '</div></section>';
    });
    return html;
  }

  function renderBookDialog() {
    var body = document.getElementById('bookDialogBody');
    if (!openBook) { body.innerHTML = ''; return; }
    var b = BD.byKey[openBook];
    var st = bookStats(b);
    var ids = [];
    for (var i = 1; i <= b.chapters; i++) ids.push(BD.chapterId(b.key, i));
    body.innerHTML = '<div class="sheet-inner"><div class="sheet-head"><div><p class="eyebrow">' + (b.testament === 'ot' ? 'Old Testament' : 'New Testament') + '</p>' +
      '<h2 class="card-title" id="bookDialogTitle">' + esc(b.name) + '</h2><p class="muted small num">' + st.done + ' of ' + b.chapters + ' chapters read · ' + st.pct + '%</p></div>' +
      '<button type="button" class="icon-btn" data-action="close-book" aria-label="Close">' + ICON.close + '</button></div>' +
      '<div class="bar' + (st.done === b.chapters ? ' good' : '') + '" style="--w:' + st.pct + '%"><span></span></div>' +
      '<div class="chips">' + ids.map(function (id) { return chip(id, 'book'); }).join('') + '</div>' +
      '<div class="btn-row"><button type="button" class="btn primary" data-action="book-all"' + (st.done === b.chapters ? ' disabled' : '') + '>' + ICON.check + 'Mark book read</button>' +
      '<button type="button" class="btn" data-action="book-none"' + (st.done === 0 ? ' disabled' : '') + '>Clear book</button></div></div>';
  }

  function viewPrefs() {
    var s = state.settings;
    var html = '<div class="page-head"><p class="eyebrow">Your plan</p><h1 class="page-title">Settings</h1></div>';
    if (!storageOk) html += notice('bad', 'Progress can’t be saved in this browser', esc('Storage is blocked (private mode or site data turned off). Use Export to keep a copy of your progress.'));
    html += paceCard();
    html += reminderCard();
    html += '<details class="card advanced"' + (settingsError ? ' open' : '') + '><summary class="section-title">Set exact dates</summary><form class="form" id="settingsForm" novalidate>' +
      '<div class="field"><label for="dailyTarget">Daily target</label><input id="dailyTarget" name="dailyTarget" type="number" inputmode="numeric" min="1" max="' + BD.total + '" value="' + s.dailyTarget + '">' +
      '<span class="hint">Chapters per day. The app raises it automatically only when the hard limit would be missed.</span></div>' +
      '<div class="field-row">' +
      '<div class="field"><label for="startDate">Start date</label><input id="startDate" name="startDate" type="date" value="' + s.startDate + '"></div>' +
      '<div class="field"><label for="targetEnd">Target finish</label><input id="targetEnd" name="targetEnd" type="date" value="' + s.targetEnd + '"></div>' +
      '<div class="field"><label for="hardEnd">End date (hard limit)</label><input id="hardEnd" name="hardEnd" type="date" value="' + s.hardEnd + '"></div></div>' +
      (settingsError ? '<p class="form-error" role="alert">' + esc(settingsError) + '</p>' : '') +
      '<div class="btn-row"><button type="submit" class="btn primary">Save dates</button></div>' +
      '</form></details>';

    html += syncCard();
    html += '<section class="card settings-stack" aria-labelledby="backupTitle"><h2 class="section-title" id="backupTitle">Backup</h2>' +
      '<p class="muted small">Progress lives only in this browser. Export a JSON file to keep a copy or move to another device.</p>' +
      '<div class="btn-row"><button type="button" class="btn" data-action="export">Export JSON</button>' +
      '<button type="button" class="btn" data-action="copy">Copy JSON</button>' +
      '<label class="btn" for="importFile">Import JSON</label><input class="file-input" id="importFile" type="file" accept="application/json,.json"></div></section>';

    html += '<section class="card settings-stack" aria-labelledby="resetTitle"><h2 class="section-title" id="resetTitle">Reset</h2>' +
      (confirmingReset
        ? '<div class="confirm-box" role="alertdialog" aria-labelledby="resetQ"><p id="resetQ"><strong>Erase all ticks and settings?</strong> The tracker starts again from the setup screen with nothing ticked. If sync is on, your other devices are cleared too. Export first if you want a copy.</p>' +
          '<div class="btn-row"><button type="button" class="btn danger solid" data-action="reset-confirm" data-focus="reset-confirm">Erase and reset</button><button type="button" class="btn" data-action="reset-cancel">Cancel</button></div></div>'
        : '<p class="muted small">Erase everything and set up a new plan.</p><div><button type="button" class="btn danger" data-action="reset" data-focus="reset">Reset progress</button></div>') +
      '</section>';
    html += '<p class="foot-note">Version ' + APP_VERSION + ' \u00b7 ' + esc(BD.orders[state.settings.planType].label) + ' order. Works offline once loaded.</p>';
    return html;
  }

  /* ---------------- Render loop ---------------- */

  var ROUTES = { today: viewToday, progress: viewProgress, plan: viewPlan, books: viewBooks, prefs: viewPrefs };
  var currentRoute = null;

  function route() {
    var h = (location.hash || '').replace('#', '');
    return ROUTES[h] ? h : 'today';
  }

  function render() {
    var r = route();
    var p = plan();
    var view = document.getElementById('view');
    var active = document.activeElement;
    var focusKey = active && active.getAttribute && active.getAttribute('data-focus');
    var inDialog = active && active.closest && active.closest('dialog');
    var changedRoute = r !== currentRoute;
    if (changedRoute) paceDraft = null;

    // Keep what the reader is typing in the notes box if a sync redraws the page.
    var typing = active && active.id === 'noteText' ? { v: active.value, a: active.selectionStart, b: active.selectionEnd } : null;
    view.innerHTML = !state.setup && r !== 'prefs' ? viewSetup() : ROUTES[r](p);
    var nt = typing && document.getElementById('noteText');
    if (nt) { nt.value = typing.v; nt.focus({ preventScroll: true }); nt.setSelectionRange(typing.a, typing.b); }
    view.classList.toggle('enter', changedRoute);
    currentRoute = r;

    document.querySelectorAll('.tabs a').forEach(function (a) {
      if (a.getAttribute('data-tab') === r) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
    document.getElementById('topDate').textContent = short(p.today) + (TODAY_OVERRIDE ? ' (preview)' : '');
    renderBookDialog();

    if (focusKey) {
      var scope = inDialog ? document.getElementById('bookDialogBody') : view;
      var el = scope.querySelector('[data-focus="' + focusKey.replace(/"/g, '') + '"]');
      if (el) el.focus({ preventScroll: true });
    }

    var ring = document.getElementById('ringValue');
    if (ring) requestAnimationFrame(function () { requestAnimationFrame(function () { ring.style.strokeDashoffset = ring.getAttribute('data-target'); }); });
  }

  function commit() { save(); render(); schedulePush(); }

  /* ---------------- Toast with undo ---------------- */
  var toastTimer = null, undoFn = null;
  // `undo` is a function (shows Undo), or { label, fn } for another action.
  function toast(msg, undo) {
    var el = document.getElementById('toast');
    // While the book sheet is open the rest of the page is inert, so show the toast inside it.
    var dlg = document.getElementById('bookDialog');
    var host = dlg && dlg.open ? dlg : document.body;
    if (el.parentNode !== host) host.appendChild(el);
    var label = undo && undo.label ? undo.label : 'Undo';
    undoFn = undo ? (undo.fn || undo) : null;
    el.classList.remove('party');
    el.innerHTML = '<span>' + esc(msg) + '</span>' + (undo ? '<button type="button" class="btn" data-action="undo">' + esc(label) + '</button>' : '');
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; undoFn = null; }, undo && undo.label ? 8000 : 5000);
  }

  function markMany(ids, msg) {
    var before = {};
    var today = todayStr();
    var changed = 0;
    ids.forEach(function (id) { if (!state.read[id]) { before[id] = true; setRead(id, today); changed++; } });
    if (!changed) return;
    commit();
    var done = finishedBooks(Object.keys(before));
    toast((msg || 'Marked') + ' ' + plural(changed, 'chapter') + ' as read' + (done.length ? '. Finished ' + done.join(', ') + '!' : ''), function () {
      Object.keys(before).forEach(function (id) { setRead(id, null); });
      commit();
    });
    // A finished book gets its own moment once the undo window has passed.
    if (done.length) setTimeout(function () { if (finishedBooks(Object.keys(before)).length) celebrate(Object.keys(before)); }, 5200);
  }

  // Books that the given (just-read) chapters completed.
  function finishedBooks(ids) {
    var seen = {}, out = [];
    ids.forEach(function (id) {
      var key = BD.parseId(id).key;
      if (seen[key]) return;
      seen[key] = true;
      if (bookStats(BD.byKey[key]).done === BD.byKey[key].chapters) out.push(nameOf(key));
    });
    return out;
  }
  function celebrate(ids) {
    var done = finishedBooks(ids);
    if (!done.length) return;
    var total = BD.books.filter(function (b) { return bookStats(b).done === b.chapters; }).length;
    var book = done[done.length - 1];
    toast('You finished ' + done.join(', ') + '! That’s ' + total + ' of 66 books.', { label: 'Share', fn: function () { shareBook(book, total); } });
    var el = document.getElementById('toast');
    el.classList.remove('party'); void el.offsetWidth; el.classList.add('party');
  }

  function clearMany(ids) {
    var before = {};
    ids.forEach(function (id) { if (state.read[id]) { before[id] = state.read[id]; setRead(id, null); } });
    var count = Object.keys(before).length;
    if (!count) return;
    commit();
    toast('Cleared ' + plural(count, 'chapter'), function () {
      Object.keys(before).forEach(function (id) { setRead(id, before[id]); });
      commit();
    });
  }

  /* ---------------- Backup ---------------- */
  function backupJSON() {
    return JSON.stringify({ app: 'lamp-bible-tracker', exportedAt: new Date().toISOString(), version: 1, seed: 4, settings: state.settings, read: state.read, notes: state.notes }, null, 2);
  }

  function doExport() {
    try {
      var blob = new Blob([backupJSON()], { type: 'application/json' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'bible-tracker-backup-' + todayStr() + '.json';
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
      toast('Backup file downloaded');
    } catch (e) { toast('Download blocked here. Use Copy JSON instead.'); }
  }

  function doCopy() {
    var text = backupJSON();
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast('Backup copied to clipboard'); }, function () { toast('Copy was blocked by the browser'); });
    } else toast('Copy isn’t available in this browser');
  }

  function doImport(file) {
    var reader = new FileReader();
    reader.onload = function () {
      var parsed = null;
      try { parsed = sanitize(JSON.parse(reader.result)); } catch (e) { parsed = null; }
      if (!parsed) { toast('That file isn’t a tracker backup'); return; }
      var prev = state;
      state = parsed; stampAll();
      commit();
      toast('Imported ' + plural(Object.keys(parsed.read).length, 'read chapter'), function () { state = prev; stampAll(); commit(); });
    };
    reader.onerror = function () { toast('Couldn’t read that file'); };
    reader.readAsText(file);
  }

  /* ---------------- Share card for a finished book ---------------- */
  function shareBook(book, total) {
    var W = 1080, H = 1350;
    var c = document.createElement('canvas');
    c.width = W; c.height = H;
    var g = c.getContext('2d');
    var bg = g.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#8A390B'); bg.addColorStop(1, '#C0611F');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    var glow = g.createRadialGradient(W * .85, H * .1, 0, W * .85, H * .1, 600);
    glow.addColorStop(0, 'rgba(255,200,120,.45)'); glow.addColorStop(1, 'rgba(255,200,120,0)');
    g.fillStyle = glow; g.fillRect(0, 0, W, H);
    // The lamp mark
    g.save(); g.translate(96, 120); g.scale(4, 4);
    g.fillStyle = '#FFD48A';
    g.fill(new Path2D('M16 4c3 4 5 6.5 5 9.5a5 5 0 0 1-10 0C11 10.5 13 8 16 4Z'));
    g.strokeStyle = '#FFF6EA'; g.lineWidth = 2; g.lineJoin = 'round';
    g.stroke(new Path2D('M4 21c4-1.5 8-1.5 12 1 4-2.5 8-2.5 12-1v6c-4-1.5-8-1.5-12 1-4-2.5-8-2.5-12-1v-6Z'));
    g.restore();
    var serif = '"Fraunces", Georgia, serif', sans = '"Figtree", system-ui, sans-serif';
    g.fillStyle = 'rgba(255,255,255,.88)';
    g.font = '600 52px ' + sans;
    g.fillText('I just finished reading', 96, 560);
    g.fillStyle = '#FFFFFF';
    var size = 200;
    g.font = '600 ' + size + 'px ' + serif;
    while (g.measureText(book).width > W - 192 && size > 90) { size -= 10; g.font = '600 ' + size + 'px ' + serif; }
    g.fillText(book, 92, 560 + size * 1.05);
    g.fillStyle = 'rgba(255,255,255,.88)';
    g.font = '600 52px ' + sans;
    g.fillText(total + ' of 66 books of the Bible', 96, 560 + size * 1.05 + 110);
    // progress dots: one per book
    for (var i = 0; i < 66; i++) {
      var x = 96 + (i % 22) * 40, y = H - 300 + Math.floor(i / 22) * 40;
      g.beginPath(); g.arc(x + 12, y, 12, 0, Math.PI * 2);
      g.fillStyle = i < total ? '#FFD48A' : 'rgba(255,255,255,.25)'; g.fill();
    }
    g.fillStyle = '#FFFFFF'; g.font = '700 44px ' + sans;
    g.fillText('Lamp', 96, H - 96);
    g.fillStyle = 'rgba(255,255,255,.8)'; g.font = '500 36px ' + sans;
    g.fillText('Reading the Bible one day at a time', 230, H - 96);
    c.toBlob(function (blob) {
      if (!blob) { toast('Couldn’t make the picture'); return; }
      var file = new File([blob], 'finished-' + book.toLowerCase().replace(/\s+/g, '-') + '.png', { type: 'image/png' });
      var text = 'I just finished reading ' + book + ', ' + total + ' of 66 books of the Bible.';
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        navigator.share({ files: [file], text: text }).catch(function () {});
      } else {
        var a = document.createElement('a');
        a.href = URL.createObjectURL(blob); a.download = file.name;
        (document.querySelector("dialog[open]") || document.body).appendChild(a); a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
        toast('Picture saved. Share it from your downloads.');
      }
    }, 'image/png');
  }

  /* ---------------- Daily reminder ---------------- */
  // Kept on this device only (each device can remind at its own time).
  var REMIND_KEY = 'lamp.reminder.v1';
  var reminder = (function () {
    try { var r = JSON.parse(localStorage.getItem(REMIND_KEY) || 'null'); if (r && /^\d\d:\d\d$/.test(r.time)) return r; } catch (e) {}
    return { time: '07:00', notify: false, last: '' };
  })();
  function saveReminder() { try { localStorage.setItem(REMIND_KEY, JSON.stringify(reminder)); } catch (e) {} }

  function reminderCard() {
    var canNotify = 'Notification' in window;
    var denied = canNotify && Notification.permission === 'denied';
    return '<section class="card settings-stack" id="reminder" aria-labelledby="remTitle"><h2 class="section-title" id="remTitle">Daily reminder</h2>' +
      '<p class="muted small">Pick a time and add a daily reminder to your phone’s calendar. It alerts you even when Lamp is closed.</p>' +
      '<div class="field"><label for="remTime">Remind me at</label><input id="remTime" type="time" value="' + reminder.time + '"></div>' +
      '<div class="btn-row"><button type="button" class="btn primary" data-action="rem-calendar">' + ICON.bell + 'Add to my calendar</button></div>' +
      (canNotify ? '<label class="check-row"><input type="checkbox" id="remNotify"' + (reminder.notify && !denied ? ' checked' : '') + (denied ? ' disabled' : '') + '>' +
        '<span>Also notify me from Lamp if today’s reading isn’t done' +
        '<span class="muted small">' + (denied ? 'Notifications are blocked for this site in your browser settings.' : 'Works while Lamp is open or in the background.') + '</span></span></label>' : '') +
      '</section>';
  }

  function icsFile() {
    var t = reminder.time.replace(':', '');
    var now = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    var url = location.origin + location.pathname;
    return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Lamp//Daily reading reminder//EN', 'CALSCALE:GREGORIAN',
      'BEGIN:VEVENT', 'UID:lamp-reading-' + Date.now() + '@lamp', 'DTSTAMP:' + now,
      'DTSTART:' + todayStr().replace(/-/g, '') + 'T' + t + '00', 'DURATION:PT20M', 'RRULE:FREQ=DAILY',
      'SUMMARY:Bible reading', 'DESCRIPTION:Today’s reading is waiting in Lamp: ' + url, 'URL:' + url,
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Time for today’s Bible reading', 'TRIGGER:PT0M', 'END:VALARM',
      'END:VEVENT', 'END:VCALENDAR'].join('\r\n') + '\r\n';
  }

  function checkReminder() {
    if (!reminder.notify || !('Notification' in window) || Notification.permission !== 'granted' || !state.setup) return;
    var now = new Date();
    var hhmm = (now.getHours() < 10 ? '0' : '') + now.getHours() + ':' + (now.getMinutes() < 10 ? '0' : '') + now.getMinutes();
    var today = todayStr();
    if (hhmm < reminder.time || reminder.last === today) return;
    var p = plan();
    if (!p.todayEntry || readCount(p.todayEntry.chapters) === p.todayEntry.chapters.length) return;
    reminder.last = today; saveReminder();
    var body = ranges(p.todayEntry.chapters);
    var opts = { body: body, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: 'lamp-reading' };
    var plain = function () { try { new Notification('Time for today’s reading', opts); } catch (e) {} };
    // Phones need the service worker to show a notification; fall back if it isn't running.
    var ready = navigator.serviceWorker && navigator.serviceWorker.ready;
    if (!ready) { plain(); return; }
    var timeout = new Promise(function (res) { setTimeout(function () { res(null); }, 2000); });
    Promise.race([ready, timeout]).then(function (reg) {
      if (reg && reg.showNotification) return reg.showNotification('Time for today’s reading', opts);
      plain();
    }).catch(plain);
  }
  setInterval(checkReminder, 60000);

  /* ---------------- Events ---------------- */
  document.addEventListener('click', function (e) {
    var chipEl = e.target.closest('.ch[data-id]');
    if (chipEl) {
      var id = chipEl.getAttribute('data-id');
      var wasRead = !!state.read[id];
      setRead(id, wasRead ? null : todayStr());
      commit();
      if (!wasRead) celebrate([id], '');
      return;
    }
    var act = e.target.closest('[data-action]');
    if (!act) return;
    var a = act.getAttribute('data-action');
    var p;
    switch (a) {
      case 'mark-today':
        p = plan();
        if (p.todayEntry) markMany(p.todayEntry.chapters, 'Marked');
        break;
      case 'toggle-day':
        var date = act.getAttribute('data-date');
        expanded[date] = !expanded[date];
        render();
        break;
      case 'open-book':
        openBook = act.getAttribute('data-book');
        renderBookDialog();
        var dlg = document.getElementById('bookDialog');
        if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
        break;
      case 'close-book':
        document.getElementById('bookDialog').close();
        break;
      case 'book-all':
      case 'book-none':
        var b = BD.byKey[openBook], ids = [];
        for (var i = 1; i <= b.chapters; i++) ids.push(BD.chapterId(b.key, i));
        if (a === 'book-all') markMany(ids, 'Marked'); else clearMany(ids);
        break;
      case 'export': doExport(); break;
      case 'copy': doCopy(); break;
      case 'reset': confirmingReset = true; render(); focusSoon('reset-confirm'); break;
      case 'reset-cancel': confirmingReset = false; render(); focusSoon('reset'); break;
      case 'reset-confirm':
        var prev = state;
        state = seed(); stampAll(); confirmingReset = false; settingsError = ''; setupPick.step = 'ask'; location.hash = '#today';
        commit();
        toast('Progress reset', function () { state = prev; stampAll(); commit(); });
        break;
      case 'sync-connect':
        var input = document.getElementById('syncToken');
        connectSync(input ? input.value : '');
        break;
      case 'sync-now': syncNow(true); break;
      case 'setup-sync': location.hash = '#prefs'; setTimeout(function () { var el = document.getElementById('syncToken'); if (el) { el.scrollIntoView({ block: 'center' }); el.focus(); } }, 50); break;
      case 'sync-disconnect': disconnectSync(); break;
      case 'setup-step':
        setupPick.step = act.getAttribute('data-step');
        if (setupPick.step === 'new' && !/^g/.test(setupPick.pace)) setupPick.pace = 'g3';
        if (setupPick.step === 'read' && /^g/.test(setupPick.pace)) setupPick.pace = 'year';
        render(); window.scrollTo(0, 0);
        break;
      case 'pace-step':
      case 'pace-set':
        var pin = document.getElementById('paceDaily');
        if (!pin) break;
        var cur = Math.round(Number(pin.value)) || state.settings.dailyTarget;
        pin.value = a === 'pace-set' ? act.getAttribute('data-n') : Math.max(1, Math.min(BD.total, cur + Number(act.getAttribute('data-step'))));
        readPaceForm();
        break;
      case 'rem-calendar':
        var blob = new Blob([icsFile()], { type: 'text/calendar' });
        var link = document.createElement('a');
        link.href = URL.createObjectURL(blob); link.download = 'lamp-reading-reminder.ics';
        (document.querySelector("dialog[open]") || document.body).appendChild(link); link.click();
        setTimeout(function () { URL.revokeObjectURL(link.href); link.remove(); }, 1000);
        toast('Open the downloaded file to add the reminder to your calendar.');
        break;
      case 'dismiss':
        var dkey = act.getAttribute('data-key');
        setDismissed(dkey, true); render();
        toast('Hidden for today', function () { setDismissed(dkey, false); render(); });
        break;
      case 'go-pace':
        location.hash = '#prefs';
        setTimeout(function () { var el = document.getElementById('pace'); if (el) el.scrollIntoView({ block: 'start' }); var i = document.getElementById('paceDaily'); if (i) i.focus({ preventScroll: true }); }, 60);
        break;
      case 'undo':
        var fn = undoFn; undoFn = null;
        document.getElementById('toast').hidden = true;
        if (fn) fn();
        break;
    }
  });

  function focusSoon(key) {
    var el = document.querySelector('[data-focus="' + key + '"]');
    if (el) el.focus();
  }

  document.addEventListener('submit', function (e) {
    if (e.target.id !== 'settingsForm') return;
    e.preventDefault();
    var f = e.target;
    var t = Math.round(Number(f.dailyTarget.value));
    var next = { dailyTarget: t, startDate: f.startDate.value, targetEnd: f.targetEnd.value, hardEnd: f.hardEnd.value, planType: state.settings.planType };
    settingsError = '';
    if (!isFinite(t) || t < 1 || t > BD.total) settingsError = 'Daily target must be a number from 1 to ' + BD.total + '.';
    else if (!D.isDate(next.startDate) || !D.isDate(next.targetEnd) || !D.isDate(next.hardEnd)) settingsError = 'Fill in all three dates.';
    else if (!(next.startDate <= next.targetEnd && next.targetEnd <= next.hardEnd)) settingsError = 'Dates must run in order: start, then target finish, then end date.';
    if (settingsError) { render(); return; }
    state.settings = next; state.settingsAt = Date.now();
    commit();
    toast('Settings saved. The plan has been rebuilt.');
  });

  /* ---------------- First-time setup ---------------- */
  // Step 1 asks whether this is the reader's first time through the Bible.
  // New readers get a gentle, story-first path; others pick an order and pace.
  var PACES = [
    { id: 'year', days: 365, label: 'In a year' },
    { id: 'half', days: 182, label: 'In 6 months' },
    { id: 'q', days: 90, label: 'In 90 days' },
    { id: 'month', days: 30, label: 'In 30 days' }
  ];
  var GENTLE = [
    { id: 'g2', daily: 2, label: 'Gentle' },
    { id: 'g3', daily: 3, label: 'Steady' },
    { id: 'g5', daily: 5, label: 'Keen' }
  ];
  var setupPick = { step: 'ask', pace: 'g3', daily: 10, start: null, order: 'bible' };

  function setupPlan() {
    var start = D.isDate(setupPick.start || '') ? setupPick.start : todayStr();
    var pace = PACES.concat(GENTLE).filter(function (x) { return x.id === setupPick.pace; })[0];
    var daily = pace ? (pace.daily || Math.ceil(BD.total / pace.days)) : Math.max(1, Math.min(BD.total, Math.round(Number(setupPick.daily)) || 1));
    var targetEnd = D.add(start, Math.ceil(BD.total / daily) - 1);
    return { dailyTarget: daily, startDate: start, targetEnd: targetEnd, hardEnd: D.add(targetEnd, 6),
      planType: setupPick.step === 'new' ? 'beginner' : setupPick.order };
  }

  function setupPreview() {
    var s = setupPlan();
    var first = orderIds(s.planType).slice(0, s.dailyTarget);
    return '<span class="preview-k">Day 1</span><b>' + esc(ranges(first)) + '</b>' +
      '<span class="preview-k">Each day</span><b>' + plural(s.dailyTarget, 'chapter') + ', ' + minutes(s.dailyTarget) + '</b>' +
      '<span class="preview-k">Finish</span><b>' + esc(long(s.targetEnd)) + ' ' + s.targetEnd.slice(0, 4) + '</b>';
  }

  function paceOption(id, title, sub) {
    return '<label class="pace-opt"><input type="radio" name="pace" value="' + id + '"' + (setupPick.pace === id ? ' checked' : '') + '>' +
      '<span><b>' + esc(title) + '</b><span class="small">' + esc(sub) + '</span></span></label>';
  }

  function viewSetup() {
    var html = '';
    if (setupPick.step === 'ask') {
      html += '<div class="welcome">' + ICON.lamp + '<p class="eyebrow">Welcome to Lamp</p>' +
        '<h1 class="page-title">Read the whole Bible, one day at a time</h1>' +
        '<p class="page-sub">Tick each chapter as you read. Your plan rebuilds itself every day, so missing a day never breaks it.</p></div>';
      html += '<section class="card"><h2 class="card-title">Is this your first time reading the Bible?</h2>' +
        '<div class="choice-grid">' +
        '<button type="button" class="choice" data-action="setup-step" data-step="new" data-focus="setup-new">' + ICON.seed +
        '<span><b>Yes, I’m new to it</b><span class="small">A gentle path that starts with the life of Jesus, a few chapters a day.</span></span></button>' +
        '<button type="button" class="choice" data-action="setup-step" data-step="read" data-focus="setup-read">' + ICON.book +
        '<span><b>I’ve read it before</b><span class="small">Choose your reading order and how fast to go.</span></span></button>' +
        '</div></section>';
      html += '<section class="card settings-stack"><h2 class="section-title">Already using Lamp on another device?</h2>' +
        '<p class="muted small">Connect sync with your GitHub token to bring your plan and progress here.</p>' +
        '<div><button type="button" class="btn" data-action="setup-sync">Connect sync</button></div></section>';
      return html;
    }
    var isNew = setupPick.step === 'new';
    var start = setupPick.start || todayStr();
    html += '<div class="page-head"><button type="button" class="btn ghost back" data-action="setup-step" data-step="ask">' + ICON.back + 'Back</button>' +
      '<p class="eyebrow">' + (isNew ? 'Your first reading plan' : 'Your reading plan') + '</p>' +
      '<h1 class="page-title">' + (isNew ? 'Start small, keep going' : 'Choose your pace') + '</h1>' +
      '<p class="page-sub">' + (isNew
        ? 'Most people give up because they start too fast, or in the hardest books. This path starts with Mark, a short and lively account of Jesus, then moves through the great stories, with Psalms and Proverbs mixed in.'
        : 'Pick how fast to read the whole Bible. You can change it whenever you like.') + '</p></div>';
    html += '<section class="card"><form class="form" id="setupForm" novalidate>';
    if (!isNew) {
      html += '<fieldset class="pace"><legend class="section-title">Reading order</legend>' +
        ['bible', 'lamp', 'beginner'].map(function (k) {
          var o = BD.orders[k];
          return '<label class="pace-opt wide"><input type="radio" name="order" value="' + k + '"' + (setupPick.order === k ? ' checked' : '') + '>' +
            '<span><b>' + esc(o.label) + '</b><span class="small">' + esc(o.note) + '</span></span></label>';
        }).join('') + '</fieldset>';
    }
    html += '<fieldset class="pace"><legend class="section-title">' + (isNew ? 'How much each day?' : 'Finish the whole Bible') + '</legend>' +
      (isNew
        ? GENTLE.map(function (x) { return paceOption(x.id, x.label, plural(x.daily, 'chapter') + ' · ' + minutes(x.daily)); }).join('')
        : PACES.map(function (x) { var d = Math.ceil(BD.total / x.days); return paceOption(x.id, x.label, d + ' a day · ' + minutes(d)); }).join('')) +
      paceOption('custom', 'My own pace', 'Choose chapters a day') + '</fieldset>' +
      '<div class="field-row"><div class="field"' + (setupPick.pace === 'custom' ? '' : ' hidden') + ' id="dailyField"><label for="setupDaily">Chapters a day</label>' +
      '<input id="setupDaily" type="number" inputmode="numeric" min="1" max="' + BD.total + '" value="' + setupPick.daily + '"></div>' +
      '<div class="field"><label for="setupStart">Start date</label><input id="setupStart" type="date" value="' + start + '"></div></div>' +
      '<div class="preview" id="setupPreview" role="status">' + setupPreview() + '</div>' +
      '<p class="muted small">' + (isNew
        ? 'Enjoying it? You can read ahead any day, or raise the pace in Settings. Nothing is lost if you slow down again.'
        : 'Already read some books? Tick them in the Books tab and the plan adjusts.') + '</p>' +
      '<div><button type="submit" class="btn primary big">Start my plan</button></div></form></section>';
    return html;
  }

  function readSetupForm() {
    var f = document.getElementById('setupForm');
    if (!f) return;
    var checked = f.querySelector('input[name="pace"]:checked');
    setupPick.pace = checked ? checked.value : setupPick.pace;
    var ord = f.querySelector('input[name="order"]:checked');
    if (ord) setupPick.order = ord.value;
    setupPick.daily = f.querySelector('#setupDaily').value;
    setupPick.start = f.querySelector('#setupStart').value;
    f.querySelector('#dailyField').hidden = setupPick.pace !== 'custom';
    document.getElementById('setupPreview').innerHTML = setupPreview();
  }
  document.addEventListener('toggle', function (e) {
    if (e.target.id === 'aboutBooks') aboutOpen = e.target.open;
    if (e.target.id === 'notesBox') { notesOpen = e.target.open; if (e.target.open) { var t = document.getElementById('noteText'); if (t && !t.value) t.focus(); } }
  }, true);
  document.addEventListener('input', function (e) {
    if (!e.target.closest) return;
    if (e.target.id === 'noteText') { saveNoteSoon(e.target); return; }
    if (e.target.closest('#setupForm')) readSetupForm();
    if (e.target.closest('#paceForm')) readPaceForm();
  });

  document.addEventListener('submit', function (e) {
    if (e.target.id !== 'setupForm') return;
    e.preventDefault();
    readSetupForm();
    state.settings = setupPlan();
    state.settingsAt = Date.now();
    state.setup = true;
    commit();
    location.hash = '#today';
    window.scrollTo(0, 0);
    toast('Your plan is ready. Day 1 starts ' + short(state.settings.startDate) + '.');
  });

  /* ---------------- Change pace (any time) ---------------- */
  var paceDraft = null;   // { daily, planType } while the reader is editing

  function paceSummary(daily, planType) {
    var next = paceFrom(daily, planType);
    return 'Reading ' + plural(daily, 'chapter') + ' a day (' + minutes(daily) + '), you finish on <b>' + esc(long(next.targetEnd)) + ' ' + next.targetEnd.slice(0, 4) + '</b>.';
  }

  function paceCard() {
    var s = state.settings;
    var d = paceDraft || { daily: s.dailyTarget, planType: s.planType };
    var presets = [2, 3, 5, 10, 20, 50];
    return '<section class="card settings-stack" id="pace" aria-labelledby="paceTitle"><h2 class="section-title" id="paceTitle">Your pace</h2>' +
      '<p class="muted small">Want to read more, or need to slow down? Change it here and the plan is rebuilt from today. Your history stays.</p>' +
      '<form class="form" id="paceForm" novalidate>' +
      '<div class="stepper"><button type="button" class="btn round" data-action="pace-step" data-step="-1" aria-label="One chapter fewer each day">\u2212</button>' +
      '<label class="stepper-field"><input id="paceDaily" type="number" inputmode="numeric" min="1" max="' + BD.total + '" value="' + d.daily + '" aria-label="Chapters a day"><span>chapters a day</span></label>' +
      '<button type="button" class="btn round" data-action="pace-step" data-step="1" aria-label="One chapter more each day">+</button></div>' +
      '<div class="presets" role="group" aria-label="Quick picks">' + presets.map(function (x) {
        return '<button type="button" class="preset" data-action="pace-set" data-n="' + x + '" aria-pressed="' + (Number(d.daily) === x) + '">' + x + '</button>';
      }).join('') + '</div>' +
      '<div class="field"><label for="paceOrder">Reading order</label><select id="paceOrder">' +
      Object.keys(BD.orders).map(function (k) { return '<option value="' + k + '"' + (d.planType === k ? ' selected' : '') + '>' + esc(BD.orders[k].label) + '</option>'; }).join('') +
      '</select><span class="hint">Chapters you have read stay read whichever order you choose.</span></div>' +
      '<p class="preview-line" id="pacePreview" role="status">' + paceSummary(Math.max(1, Number(d.daily) || 1), d.planType) + '</p>' +
      '<div><button type="submit" class="btn primary">Update my plan</button></div></form></section>';
  }

  function readPaceForm() {
    var f = document.getElementById('paceForm');
    if (!f) return;
    var v = Math.round(Number(f.querySelector('#paceDaily').value));
    paceDraft = { daily: v, planType: f.querySelector('#paceOrder').value };
    var ok = isFinite(v) && v >= 1 && v <= BD.total;
    f.querySelectorAll('.preset').forEach(function (b) { b.setAttribute('aria-pressed', String(Number(b.getAttribute('data-n')) === v)); });
    document.getElementById('pacePreview').innerHTML = ok ? paceSummary(v, paceDraft.planType) : 'Enter a number from 1 to ' + BD.total + '.';
  }

  document.addEventListener('submit', function (e) {
    if (e.target.id !== 'paceForm') return;
    e.preventDefault();
    readPaceForm();
    var v = paceDraft.daily;
    if (!(isFinite(v) && v >= 1 && v <= BD.total)) return;
    var faster = v > state.settings.dailyTarget;
    state.settings = paceFrom(v, paceDraft.planType);
    state.settingsAt = Date.now();
    paceDraft = null;
    commit();
    toast((faster ? 'Great! ' : '') + 'Plan updated: ' + plural(v, 'chapter') + ' a day, finishing ' + short(state.settings.targetEnd) + '.');
  });

  document.addEventListener('change', function (e) {
    if (e.target.closest && e.target.closest('#setupForm')) { readSetupForm(); return; }
    if (e.target.closest && e.target.closest('#paceForm')) { readPaceForm(); return; }
    if (e.target.id === 'remTime' && /^\d\d:\d\d$/.test(e.target.value)) { reminder.time = e.target.value; reminder.last = ''; saveReminder(); return; }
    if (e.target.id === 'remNotify') {
      var box = e.target;
      if (!box.checked) { reminder.notify = false; saveReminder(); return; }
      Notification.requestPermission().then(function (res) {
        reminder.notify = res === 'granted'; saveReminder();
        if (res !== 'granted') { box.checked = false; toast('Notifications weren’t allowed. Use the calendar reminder instead.'); render(); }
        else { toast('Lamp will remind you at ' + reminder.time + ' if today’s reading isn’t done.'); checkReminder(); }
      });
      return;
    }
    if (e.target.id === 'importFile' && e.target.files && e.target.files[0]) {
      doImport(e.target.files[0]);
      e.target.value = '';
    }
  });

  var dialog = document.getElementById('bookDialog');
  dialog.addEventListener('close', function () {
    var key = openBook;
    openBook = null;
    renderBookDialog();
    var el = key && document.querySelector('[data-focus="book:' + key + '"]');
    if (el) el.focus();
  });
  dialog.addEventListener('click', function (e) { if (e.target === dialog) dialog.close(); });

  window.addEventListener('hashchange', function () {
    render();
    window.scrollTo(0, 0);
    document.getElementById('view').focus({ preventScroll: true });
  });

  // A new day reschedules by itself: check the date when the app returns to
  // the foreground and once a minute while it stays open.
  function checkDay() {
    var t = todayStr();
    if (t !== lastToday) { lastToday = t; expanded = {}; render(); }
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden) { checkDay(); checkReminder(); } });
  setInterval(checkDay, 60000);

  // Keep tabs in sync if the app is open in two windows.
  window.addEventListener('storage', function (e) {
    if (e.key === STORE_KEY) { state = load(); render(); }
  });

  /* ---------------- Sync between devices (secret GitHub Gist) ---------------- */
  var SYNC_KEY = 'lamp.sync.v1';      // token and gist id: kept on this device only, never exported
  var syncCfg = loadSyncCfg();
  var sync = { status: syncCfg ? 'idle' : 'off', msg: '', busy: false, again: false, timer: null };

  function loadSyncCfg() {
    try { var c = JSON.parse(localStorage.getItem(SYNC_KEY) || 'null'); return c && c.token ? c : null; }
    catch (e) { return null; }
  }
  function saveSyncCfg() {
    try { if (syncCfg) localStorage.setItem(SYNC_KEY, JSON.stringify(syncCfg)); else localStorage.removeItem(SYNC_KEY); } catch (e) { /* ignore */ }
  }
  function syncError(e) {
    if (e && (e.status === 401 || e.status === 403)) return 'GitHub didn\u2019t accept the token. It may have expired or be missing the \u201cgist\u201d permission. Disconnect and paste a new one.';
    if (!navigator.onLine || (e && e.name === 'TypeError')) return 'Offline. Your ticks are saved on this device and will sync when you\u2019re back online.';
    return 'Sync failed (' + (e && e.message ? e.message : 'unknown error') + '). It will try again.';
  }
  function setSync(status, msg) { sync.status = status; sync.msg = msg || ''; if (route() === 'prefs') render(); }

  function schedulePush() {
    if (!syncCfg) return;
    clearTimeout(sync.timer);
    sync.timer = setTimeout(function () { syncNow(false); }, 1500);
  }

  /* Pull the gist, merge it with this device, write back whatever changed. */
  function syncNow(manual) {
    if (!syncCfg) return Promise.resolve();
    if (sync.busy) { sync.again = true; return Promise.resolve(); }
    sync.busy = true;
    setSync('syncing');
    var token = syncCfg.token;
    var gistId = syncCfg.gistId;
    var step = gistId ? LampSync.readGist(token, gistId).catch(function (e) { if (e.status === 404) { gistId = null; return null; } throw e; })
                      : Promise.resolve(null);
    return step.then(function (remoteRaw) {
      if (!gistId) {
        // The gist was deleted or never made: look for one from another device, else make it.
        return LampSync.findGist(token).then(function (id) {
          if (id) { gistId = id; return LampSync.readGist(token, id); }
          return null;
        });
      }
      return remoteRaw;
    }).then(function (remoteRaw) {
      var remote = remoteRaw && sanitize(remoteRaw);
      var merged = remote ? LampSync.merge(state, remote) : state;
      if (remote && sync.first) {
        // Joining an existing plan: keep that plan's settings, not this device's defaults.
        merged.settings = Object.assign({}, remote.settings);
        merged.settingsAt = Date.now();
        merged.setup = true;
      }
      if (remote) sync.first = false;
      if (!LampSync.same(merged, state)) { state = merged; save(); render(); }
      if (!gistId) return LampSync.createGist(token, state).then(function (id) { gistId = id; });
      if (!remote || !LampSync.same(merged, remote)) return LampSync.writeGist(token, gistId, state);
    }).then(function () {
      syncCfg.gistId = gistId;
      syncCfg.lastSync = Date.now();
      saveSyncCfg();
      sync.busy = false;
      setSync('ok');
      if (manual) toast('Synced with GitHub');
      if (sync.again) { sync.again = false; syncNow(false); }
    }, function (e) {
      sync.busy = false;
      setSync('error', syncError(e));
      if (manual) toast('Couldn\u2019t sync right now');
    });
  }

  function connectSync(raw) {
    var token = String(raw || '').trim();
    if (!token) { setSync('off', 'Paste your token first.'); return; }
    setSync('syncing');
    LampSync.whoAmI(token).then(function (login) {
      syncCfg = { token: token, login: login, gistId: null, lastSync: 0 };
      sync.first = true;
      saveSyncCfg();
      return syncNow(false).then(function () {
        if (sync.status === 'ok') toast('Connected. This device now syncs with your other devices.');
      });
    }, function (e) {
      syncCfg = null;
      setSync('off', e && e.status === 401 ? 'GitHub didn\u2019t accept that token. Check you copied all of it.' : syncError(e));
    });
  }

  function disconnectSync() {
    syncCfg = null; saveSyncCfg();
    setSync('off');
    toast('This device stopped syncing. Your progress stays here.');
  }

  function ago(t) {
    if (!t) return 'not yet';
    var m = Math.round((Date.now() - t) / 60000);
    return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : Math.round(m / 60) + ' h ago';
  }

  function syncCard() {
    var html = '<section class="card settings-stack" aria-labelledby="syncTitle"><div class="card-head"><h2 class="section-title" id="syncTitle">Sync between devices</h2>' +
      (syncCfg ? badge(sync.status === 'error' ? 'behind' : 'done', sync.status === 'syncing' ? 'Syncing' : sync.status === 'error' ? 'Not synced' : 'On') : badge('upcoming', 'Off')) + '</div>';
    if (syncCfg) {
      html += '<p class="small">Synced with GitHub account <b>' + esc(syncCfg.login || '') + '</b> \u00b7 last synced ' + esc(ago(syncCfg.lastSync)) + '.</p>' +
        (sync.msg ? '<p class="form-error" role="alert">' + esc(sync.msg) + '</p>' : '') +
        '<p class="muted small">Ticks sync automatically a moment after you make them, and whenever you open the app.</p>' +
        '<div class="btn-row"><button type="button" class="btn primary" data-action="sync-now"' + (sync.status === 'syncing' ? ' disabled' : '') + '>Sync now</button>' +
        '<button type="button" class="btn" data-action="sync-disconnect">Stop syncing on this device</button></div>';
    } else {
      html += '<p class="muted small">Tick on your tablet and your phone and see the same progress on both. Your progress is saved in a secret gist on your own GitHub account, not in the public app. Anyone else who opens the app sees an empty plan.</p>' +
        '<ol class="steps small">' +
        '<li>Open <a href="https://github.com/settings/tokens/new?scopes=gist&amp;description=Lamp%20reading%20tracker" target="_blank" rel="noopener">GitHub \u2192 New token</a> (sign in if asked). The \u201cgist\u201d box is already ticked. Leave everything else unticked.</li>' +
        '<li>Set <b>Expiration</b> to a date after the plan ends, then tap <b>Generate token</b>.</li>' +
        '<li>Copy the token (it starts with <code>ghp_</code>) and paste it below.</li>' +
        '<li>Do the same on your other device with the same token.</li></ol>' +
        '<div class="field"><label for="syncToken">GitHub token</label><input id="syncToken" type="password" autocomplete="off" spellcheck="false" placeholder="ghp_\u2026"></div>' +
        (sync.msg ? '<p class="form-error" role="alert">' + esc(sync.msg) + '</p>' : '') +
        '<div><button type="button" class="btn primary" data-action="sync-connect"' + (sync.status === 'syncing' ? ' disabled' : '') + '>' + (sync.status === 'syncing' ? 'Connecting\u2026' : 'Connect') + '</button></div>' +
        '<p class="muted small">The token is kept only in this browser and is never put in backups.</p>';
    }
    return html + '</section>';
  }

  save();
  render();
  syncNow(false);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) syncNow(false); });
  window.addEventListener('online', function () { syncNow(false); });
  setInterval(function () { if (!document.hidden) syncNow(false); }, 120000);

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', function () {
      try { navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(function () {}); } catch (e) { /* not available here */ }
    });
    // When a new version takes over, reload once so it shows straight away.
    var hadController = !!navigator.serviceWorker.controller;
    var reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (hadController && !reloaded) { reloaded = true; location.reload(); }
    });
  }
})();
