/* Sync between devices through a secret GitHub Gist.
 * merge() is pure and tested in Node; the gist helpers run in the browser.
 * Works in the browser (window.LampSync) and in Node (require). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.LampSync = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var FILE = 'lamp-bible-tracker.json';
  var API = 'https://api.github.com';

  /* Combine two copies of the progress without losing anything.
   * Every tick or untick stamps the chapter with the time it changed, so for
   * each chapter the most recent change wins. Chapters with no stamp on either
   * side (progress saved before sync existed) count as read if either copy
   * has them read, so the first sync is a plain union. */
  function merge(a, b) {
    var ids = {};
    [a.read, a.stamps, b.read, b.stamps].forEach(function (m) {
      Object.keys(m || {}).forEach(function (id) { ids[id] = true; });
    });
    var read = {}, stamps = {};
    Object.keys(ids).forEach(function (id) {
      var ta = (a.stamps && a.stamps[id]) || 0, tb = (b.stamps && b.stamps[id]) || 0;
      var va = a.read[id], vb = b.read[id], v;
      if (ta > tb) v = va;
      else if (tb > ta) v = vb;
      else if (va && vb) v = va === 'pre' || vb === 'pre' ? 'pre' : (va < vb ? va : vb);
      else v = va || vb;
      if (v) read[id] = v;
      var t = Math.max(ta, tb);
      if (t) stamps[id] = t;
    });
    // Notes: one per day; the most recently edited copy wins.
    var notes = {};
    [a.notes || {}, b.notes || {}].forEach(function (m) {
      Object.keys(m).forEach(function (d) {
        var n = m[d];
        if (n && (!notes[d] || (n.at || 0) > (notes[d].at || 0))) notes[d] = { text: String(n.text || ''), at: n.at || 0 };
      });
    });
    var aSet = a.settingsAt || 0, bSet = b.settingsAt || 0;
    var newer = bSet > aSet ? b : a;
    return {
      version: 1,
      seed: Math.max(a.seed || 0, b.seed || 0),
      setup: !!(a.setup || b.setup),
      read: read,
      stamps: stamps,
      notes: notes,
      settings: Object.assign({}, newer.settings),
      settingsAt: Math.max(aSet, bSet)
    };
  }

  /* Compare only what matters, ignoring key order. */
  function same(a, b) {
    function norm(x) {
      var r = {}, st = {};
      Object.keys(x.read || {}).sort().forEach(function (k) { r[k] = x.read[k]; });
      Object.keys(x.stamps || {}).sort().forEach(function (k) { st[k] = x.stamps[k]; });
      var s = {};
      Object.keys(x.settings || {}).sort().forEach(function (k) { s[k] = x.settings[k]; });
      var nt = {};
      Object.keys(x.notes || {}).sort().forEach(function (k) { nt[k] = [x.notes[k].text, x.notes[k].at]; });
      return JSON.stringify([r, st, s, x.settingsAt || 0, nt]);
    }
    return norm(a) === norm(b);
  }

  /* ---------- GitHub Gist API (browser only) ---------- */

  function api(token, path, method, body) {
    var headers = {
      Authorization: 'Bearer ' + token,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28'
    };
    if (body) headers['Content-Type'] = 'application/json';
    return fetch(API + path, { method: method || 'GET', headers: headers, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' })
      .then(function (res) {
        if (!res.ok) { var e = new Error('GitHub answered ' + res.status); e.status = res.status; throw e; }
        return res.json();
      });
  }

  function whoAmI(token) { return api(token, '/user').then(function (u) { return u.login; }); }

  /* Find the gist this app made earlier, on any device. */
  function findGist(token) {
    function page(n) {
      return api(token, '/gists?per_page=100&page=' + n).then(function (list) {
        for (var i = 0; i < list.length; i++) if (list[i].files && list[i].files[FILE]) return list[i].id;
        return list.length === 100 && n < 10 ? page(n + 1) : null;
      });
    }
    return page(1);
  }

  function readGist(token, id) {
    return api(token, '/gists/' + id).then(function (g) {
      var f = g.files && g.files[FILE];
      if (!f) return null;
      if (!f.truncated) return JSON.parse(f.content);
      return fetch(f.raw_url, { cache: 'no-store' }).then(function (r) { return r.json(); });
    });
  }

  function payload(data) {
    return JSON.stringify({ app: 'lamp-bible-tracker', savedAt: new Date().toISOString(), version: 1,
      seed: data.seed, setup: data.setup !== false, settings: data.settings, settingsAt: data.settingsAt || 0, read: data.read, stamps: data.stamps || {}, notes: data.notes || {} });
  }

  function createGist(token, data) {
    var files = {};
    files[FILE] = { content: payload(data) };
    return api(token, '/gists', 'POST', {
      description: 'Lamp Bible reading tracker: progress synced between devices',
      public: false,
      files: files
    }).then(function (g) { return g.id; });
  }

  function writeGist(token, id, data) {
    var files = {};
    files[FILE] = { content: payload(data) };
    return api(token, '/gists/' + id, 'PATCH', { files: files });
  }

  return { FILE: FILE, merge: merge, same: same, whoAmI: whoAmI, findGist: findGist, readGist: readGist, createGist: createGist, writeGist: writeGist };
});
