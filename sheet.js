// Jeeni 2: the client's OWN Google Sheet, created and kept in sync by the extension (no Apps Script, nothing to copy or share).
// Uses the Google Sheets API with the narrow "drive.file" scope: the extension can only see the file it created itself.
// Same layout as the old Code.gs Sheet, driven by the client's PLAN:
//   per page: a main tab "Web - <page>" (all sites, method optional) PLUS one tab per backlink type the plan allows
//   ("Web - <page> | profile", "... | guest post", ...). Row 1 title, row 2 last sync, row 3 headers,
//   rows 4+ : A = website URL (client types), B = method, C = Status, D = Note (filled by the agent).
// When the owner changes the plan, tabs are added / limits updated / tabs of removed types are HIDDEN (never deleted).
// Plus a "Live Links" tab (every live backlink, added once), a "Summary" tab and a "How to use" tab.
// Disconnected: if the plan no longer allows a type, its tab is hidden on the next sync.
// Works in the side panel and in the background worker. Loaded after auth.js, api.js and notes.js.
var SheetSync = {
  BASE: 'https://sheets.googleapis.com/v4/spreadsheets',
  PALETTE: ['#1d4ed8', '#0e7490', '#047857', '#b45309', '#be123c', '#7c3aed', '#0369a1', '#4d7c0f'],
  MAX_TABS: 30,
  MAX_SHEETS: 120,
  STYLE_VER: '3',
  lastError: '',

  configured: function () {
    try { var id = (chrome.runtime.getManifest().oauth2 || {}).client_id || ''; return !!id && id.indexOf('YOUR_CLIENT_ID') < 0; } catch (e) { return false; }
  },

  /* ---------- small helpers ---------- */
  tabTitle: function (project, method) {
    var s = String(project), i = s.indexOf('__');
    if (i >= 0) s = s.split('__').slice(1).join('__');
    var base = 'Web - ' + s.replace(/[\[\]\*\?:\/\\]/g, '-');
    if (!method) return base.substring(0, 95);
    return base.substring(0, 78) + ' | ' + String(method).replace(/_/g, ' ');
  },
  colour: function (project) {
    var h = 0, t = String(project);
    for (var i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) % 100003;
    return SheetSync.PALETTE[h % SheetSync.PALETTE.length];
  },
  rgb: function (hex) {
    var n = parseInt(String(hex).replace('#', ''), 16);
    return { red: ((n >> 16) & 255) / 255, green: ((n >> 8) & 255) / 255, blue: (n & 255) / 255 };
  },
  q: function (title) { return "'" + String(title).replace(/'/g, "''") + "'"; },
  enc: function (s) { return encodeURIComponent(s); },
  now: function () {
    var d = new Date(), p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  },

  /* ---------- Google auth + fetch ---------- */
  _token: function (interactive) {
    return new Promise(function (resolve) {
      try {
        chrome.identity.getAuthToken({ interactive: !!interactive }, function (t) {
          if (chrome.runtime.lastError || !t) { SheetSync.lastError = chrome.runtime.lastError ? chrome.runtime.lastError.message : 'no token'; resolve(null); return; }
          resolve(typeof t === 'object' ? t.token : t);
        });
      } catch (e) { SheetSync.lastError = String(e); resolve(null); }
    });
  },
  _g: async function (method, url, body, interactive, again) {
    var t = await SheetSync._token(interactive);
    if (!t) return { ok: false, auth: true, error: 'Google sign-in is needed. Open Settings and press "Connect Google Sheet".' };
    var opt = { method: method, headers: { Authorization: 'Bearer ' + t } };
    if (body !== undefined) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
    var res;
    try { res = await fetch(url, opt); } catch (e) { return { ok: false, error: 'Could not reach Google. Check your internet.' }; }
    if (res.status === 401 && !again) {
      await new Promise(function (r) { try { chrome.identity.removeCachedAuthToken({ token: t }, r); } catch (e) { r(); } });
      return SheetSync._g(method, url, body, interactive, true);
    }
    var data = null;
    try { data = await res.json(); } catch (e) { data = null; }
    if (!res.ok) {
      var m = (data && data.error && data.error.message) || ('Google error ' + res.status);
      if (res.status === 429) m = 'Google is busy (too many requests). It will retry on the next sync.';
      return { ok: false, status: res.status, error: m };
    }
    return { ok: true, data: data || {} };
  },

  /* ---------- per-client saved state (several clients can use one browser) ---------- */
  get: async function () {
    var c = await Auth.load();
    if (!c) return null;
    var m = {};
    try { m = (await chrome.storage.local.get('sheets')).sheets || {}; } catch (e) { m = {}; }
    return m[c.email] || null;
  },
  _put: async function (email, st) {
    var m = {};
    try { m = (await chrome.storage.local.get('sheets')).sheets || {}; } catch (e) { m = {}; }
    if (st) m[email] = st; else delete m[email];
    try { await chrome.storage.local.set({ sheets: m }); } catch (e) { /* ignore */ }
  },
  disconnect: async function () {
    var c = await Auth.load();
    if (c) await SheetSync._put(c.email, null);
    return { ok: true };
  },

  /* ---------- formatting (looks only; never touches the client's data) ---------- */
  _fmtTab: function (sheetId, project, method, limit, methods) {
    var col = SheetSync.colour(project), R = SheetSync.rgb, W = R('#ffffff');
    var rows = 3 + Math.min(Math.max(limit || 0, 200), 3000);
    function range(r0, r1, c0, c1) { var x = { sheetId: sheetId, startRowIndex: r0, startColumnIndex: c0, endColumnIndex: c1 }; if (r1 !== null) x.endRowIndex = r1; return x; }
    function cell(r, bg, fg, bold, size, extra) {
      var f = { textFormat: { foregroundColor: fg, bold: !!bold, fontSize: size || 10 }, verticalAlignment: 'MIDDLE' };
      if (bg) f.backgroundColor = bg;
      var fields = 'userEnteredFormat(textFormat,verticalAlignment' + (bg ? ',backgroundColor' : '') + (extra ? ',' + extra.fields : '') + ')';
      if (extra) Object.keys(extra.set).forEach(function (k) { f[k] = extra.set[k]; });
      return { repeatCell: { range: r, cell: { userEnteredFormat: f }, fields: fields } };
    }
    function width(i, px) { return { updateDimensionProperties: { range: { sheetId: sheetId, dimension: 'COLUMNS', startIndex: i, endIndex: i + 1 }, properties: { pixelSize: px }, fields: 'pixelSize' } }; }
    function height(i, px) { return { updateDimensionProperties: { range: { sheetId: sheetId, dimension: 'ROWS', startIndex: i, endIndex: i + 1 }, properties: { pixelSize: px }, fields: 'pixelSize' } }; }
    function rule(cond, bg, fg, rg) {
      return { addConditionalFormatRule: { index: 0, rule: { ranges: [rg], booleanRule: { condition: cond, format: { backgroundColor: R(bg), textFormat: { foregroundColor: R(fg) } } } } } };
    }
    var statusRg = range(3, null, 2, 3), reqs = [
      { updateSheetProperties: { properties: { sheetId: sheetId, tabColorStyle: { rgbColor: R(col) }, gridProperties: { frozenRowCount: 3, hideGridlines: true, rowCount: rows, columnCount: 4 } },
        fields: 'tabColorStyle,gridProperties(frozenRowCount,hideGridlines,rowCount,columnCount)' } },
      width(0, 340), width(1, 150), width(2, 120), width(3, 420), height(0, 40), height(1, 24), height(2, 34),
      cell(range(0, 1, 0, 4), R('#14213d'), W, true, 12),
      cell(range(0, 1, 1, 2), null, R('#93c5fd'), true, 14),
      cell(range(0, 1, 2, 4), null, R('#bbf7d0'), false, 11, { fields: 'horizontalAlignment', set: { horizontalAlignment: 'RIGHT' } }),
      cell(range(1, 2, 0, 4), R('#eef2f9'), R('#475569'), false, 9),
      cell(range(2, 3, 0, 4), R(col), W, true, 11),
      cell(range(3, null, 0, 4), null, R('#111827'), false, 10),
      cell(range(3, null, 1, 3), null, R('#111827'), false, 10, { fields: 'horizontalAlignment', set: { horizontalAlignment: 'CENTER' } }),
      { repeatCell: { range: range(3, null, 3, 4), cell: { userEnteredFormat: { wrapStrategy: 'WRAP' } }, fields: 'userEnteredFormat.wrapStrategy' } },
      { repeatCell: { range: range(3, null, 2, 3), cell: { userEnteredFormat: { textFormat: { bold: true } } }, fields: 'userEnteredFormat.textFormat.bold' } },
      { unmergeCells: { range: range(0, 2, 0, 4) } },
      { mergeCells: { range: range(0, 1, 2, 4), mergeType: 'MERGE_ALL' } },
      { mergeCells: { range: range(1, 2, 1, 4), mergeType: 'MERGE_ALL' } },
      { addBanding: { bandedRange: { range: range(3, null, 0, 4), rowProperties: { firstBandColor: W, secondBandColor: R('#f4f7fc') } } } }
    ];
    // Rules are added at index 0, so the one added LAST is checked first.
    reqs.push(rule({ type: 'CUSTOM_FORMULA', values: [{ userEnteredValue: '=AND($A4<>"",NOT(REGEXMATCH($A4,"^https?://")))' }] }, '#ffedd5', '#9a3412', range(3, null, 0, 1)));
    [[['pending'], '#e2e8f0', '#334155'], [['running'], '#e9d5ff', '#581c87'], [['dry_run_ready'], '#bfdbfe', '#1e3a8a'],
     [['partial', 'limit'], '#fde68a', '#78350f'], [['failed', 'blocked', 'invalid'], '#fecaca', '#7f1d1d'], [['live', 'complete'], '#bbf7d0', '#14532d']].forEach(function (g) {
      g[0].forEach(function (t) { reqs.push(rule({ type: 'TEXT_EQ', values: [{ userEnteredValue: t }] }, g[1], g[2], statusRg)); });
    });
    if (limit > 0) reqs.push(rule({ type: 'CUSTOM_FORMULA', values: [{ userEnteredValue: '=ROW()>' + (3 + limit) }] }, '#e5e7eb', '#9ca3af', range(3, null, 0, 4)));
    var ml = (methods || []).filter(function (m) { return m && m !== 'auto'; });
    if (ml.length && !method) reqs.push({ setDataValidation: { range: range(3, null, 1, 2), rule: { condition: { type: 'ONE_OF_LIST', values: ml.map(function (m) { return { userEnteredValue: m }; }) }, showCustomUi: true, strict: false } } });
    return reqs;
  },
  _tabHead: function (project, method, plan) {
    return [
      [method ? 'METHOD TAB  |  ' + String(method).replace(/_/g, ' ').toUpperCase() : 'BACKLINK AGENT PRO' + (plan ? '  |  ' + String(plan).toUpperCase() : ''), project,
        '="\u2705 Live: "&(COUNTIF(C4:C,"live")+COUNTIF(C4:C,"complete"))&"    \u23F3 Pending: "&COUNTIF(C4:C,"pending")&"    \u274C Failed: "&COUNTIF(C4:C,"failed")&"    \uD83C\uDF10 Total: "&COUNTA(A4:A)', ''],
      ['Last sync', '', '', ''],
      ['\uD83C\uDF10 Website URL (type here, starting with https://)', (method ? '\uD83C\uDFAF Method (this tab)' : '\uD83C\uDFAF Method (optional)'), '\uD83D\uDCCA Status', '\uD83D\uDCDD Note']
    ];
  },

  /* ---------- create the spreadsheet ---------- */
  _create: async function (name, interactive) {
    var title = 'Jeeni 2 - ' + String(name || 'My backlinks').substring(0, 80);
    var r = await SheetSync._g('POST', SheetSync.BASE, {
      properties: { title: title },
      sheets: [{ properties: { title: 'Live Links', gridProperties: { frozenRowCount: 1 } } }, { properties: { title: 'Summary' } }, { properties: { title: 'How to use' } }]
    }, interactive);
    if (!r.ok) return r;
    var sh = r.data.sheets || [], ll = sh[0] && sh[0].properties, sm = sh[1] && sh[1].properties;
    var id = r.data.spreadsheetId, G = SheetSync.rgb('#15803d'), W = SheetSync.rgb('#ffffff');
    var reqs = [];
    if (ll) {
      reqs.push({ updateSheetProperties: { properties: { sheetId: ll.sheetId, tabColorStyle: { rgbColor: G }, gridProperties: { frozenRowCount: 1, hideGridlines: true } }, fields: 'tabColorStyle,gridProperties(frozenRowCount,hideGridlines)' } });
      reqs.push({ repeatCell: { range: { sheetId: ll.sheetId, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: 5 },
        cell: { userEnteredFormat: { backgroundColor: G, horizontalAlignment: 'CENTER', verticalAlignment: 'MIDDLE', textFormat: { bold: true, foregroundColor: W, fontSize: 11 } } },
        fields: 'userEnteredFormat(backgroundColor,horizontalAlignment,verticalAlignment,textFormat)' } });
      [100, 240, 420, 130, 130].forEach(function (px, i) {
        reqs.push({ updateDimensionProperties: { range: { sheetId: ll.sheetId, dimension: 'COLUMNS', startIndex: i, endIndex: i + 1 }, properties: { pixelSize: px }, fields: 'pixelSize' } });
      });
      reqs.push({ addBanding: { bandedRange: { range: { sheetId: ll.sheetId, startRowIndex: 1, startColumnIndex: 0, endColumnIndex: 5 }, rowProperties: { firstBandColor: W, secondBandColor: SheetSync.rgb('#f0fdf4') } } } });
    }
    if (sm) {
      reqs.push({ updateDimensionProperties: { range: { sheetId: sm.sheetId, dimension: 'COLUMNS', startIndex: 0, endIndex: 1 }, properties: { pixelSize: 180 }, fields: 'pixelSize' } });
      reqs.push({ updateDimensionProperties: { range: { sheetId: sm.sheetId, dimension: 'COLUMNS', startIndex: 1, endIndex: 2 }, properties: { pixelSize: 320 }, fields: 'pixelSize' } });
      reqs.push({ repeatCell: { range: { sheetId: sm.sheetId, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: 2 },
        cell: { userEnteredFormat: { backgroundColor: SheetSync.rgb('#14213d'), textFormat: { bold: true, foregroundColor: W, fontSize: 12 } } }, fields: 'userEnteredFormat(backgroundColor,textFormat)' } });
    }
    if (reqs.length) await SheetSync._g('POST', SheetSync.BASE + '/' + id + ':batchUpdate', { requests: reqs }, interactive);
    await SheetSync._g('POST', SheetSync.BASE + '/' + id + '/values:batchUpdate', { valueInputOption: 'RAW', data: [
      { range: "'Live Links'!A1:E1", values: [['Date', 'Website', 'Live link', 'Method', 'Project']] },
      { range: "'How to use'!A1:A9", values: [['How this Sheet works'], [''],
        ['1. Each of your pages has its own tab ("Web - <page>"). Type your websites in column A, starting with https://'],
        ['2. If your plan includes several backlink types, each type has its own tab ("Web - <page> | profile", "| guest post", ...). Put a site in the tab of the type you want.'],
        ['3. The agent fills in Status and Note by itself. Live backlinks are added to the "Live Links" tab.'],
        ['4. The Sheet syncs by itself every few minutes while Chrome is open. Use "Sync now" in the Jeeni 2 panel for an instant update.'],
        ['5. Greyed-out rows are above your plan limit. Tabs of types your plan does not include are hidden. Nothing is ever deleted.'],
        ['6. Add pages and details in the Jeeni 2 panel (My Pages). New pages get their tabs automatically.'],
        ['Help: WhatsApp +92 303 7554732']] }
    ] }, interactive);
    return { ok: true, id: id, url: r.data.spreadsheetUrl || ('https://docs.google.com/spreadsheets/d/' + id + '/edit') };
  },

  /* ---------- connect: called from a button (needs the person to click) ---------- */
  connect: async function () {
    if (!SheetSync.configured()) return { ok: false, error: 'Google Sheet sync is not switched on in this build yet. Please ask the owner (WhatsApp button).' };
    var c = await Auth.load();
    if (!c) return { ok: false, error: 'Please log in first' };
    var st = await SheetSync.get();
    if (st && st.id) {
      var chk = await SheetSync._g('GET', SheetSync.BASE + '/' + st.id + '?fields=spreadsheetUrl', undefined, true);
      if (chk.ok) { var again = await SheetSync.run(true); return { ok: again.ok, url: st.url, error: again.error, existing: true }; }
      if (chk.status !== 404 && chk.status !== 403) return chk;      // network or sign-in problem: keep the saved sheet
    }
    var s = await API.summary(), name = (s.ok && s.data.client && s.data.client.name) || c.email;
    var made = await SheetSync._create(name, true);
    if (!made.ok) return made;
    await SheetSync._put(c.email, { id: made.id, url: made.url, last: 0, msg: 'Created. First sync running...' });
    var first = await SheetSync.run(true, s.ok ? s.data : null);
    return { ok: true, url: made.url, error: first.ok ? '' : first.error };
  },

  /* ---------- the sync (runs every few minutes in the background, and on demand) ---------- */
  run: async function (interactive, summaryData) {
    var c = await Auth.load();
    if (!c) return { ok: false, error: 'Please log in first' };
    var st = await SheetSync.get();
    if (!st || !st.id) return { ok: false, error: 'No Google Sheet yet', none: true };
    try {
      var b = (await chrome.storage.session.get('sheetBusy')).sheetBusy || 0;
      if (Date.now() - b < 240000) return { ok: true, skipped: true };
      await chrome.storage.session.set({ sheetBusy: Date.now() });
    } catch (e) { /* no session storage: run anyway */ }
    try {
      return await SheetSync._run(c, st, interactive, summaryData);
    } catch (e) {
      return { ok: false, error: 'Sheet sync stopped: ' + String(e && e.message || e).substring(0, 150) };
    } finally {
      try { await chrome.storage.session.remove('sheetBusy'); } catch (e) { /* ignore */ }
    }
  },

  // batchUpdate in chunks (keeps each call small). Returns { ok, replies } or the failed result.
  _batch: async function (B, requests, interactive) {
    var replies = [];
    for (var i = 0; i < requests.length; i += 300) {
      var r = await SheetSync._g('POST', B + ':batchUpdate', { requests: requests.slice(i, i + 300) }, interactive);
      if (!r.ok) return r;
      replies = replies.concat(r.data.replies || []);
    }
    return { ok: true, replies: replies };
  },

  _run: async function (c, st, interactive, summaryData) {
    var id = st.id, B = SheetSync.BASE + '/' + id, S = SheetSync;
    var s = summaryData ? { ok: true, data: summaryData } : await API.summary();
    if (!s.ok) return S._done(c, st, false, 'Agent not reachable: ' + s.error);
    var d = s.data || {}, cl = d.client || {};
    var methods = (Array.isArray(d.methods) ? d.methods : []).filter(function (m) { return m && m !== 'auto'; });
    var limit = Number(cl.max_sites) > 0 ? Number(cl.max_sites) : 0;
    var cap = Math.max(1, Math.min(S.MAX_TABS, Number(cl.max_pages) > 0 ? Number(cl.max_pages) : S.MAX_TABS, Math.floor(S.MAX_SHEETS / (1 + methods.length))));
    var projects = (Array.isArray(d.projects) ? d.projects : []).slice(0, cap);

    // what the PLAN allows: per page one main tab + one tab per allowed backlink type
    var specs = [], allowed = {};
    projects.forEach(function (p) {
      [''].concat(methods).forEach(function (m) { var t = S.tabTitle(p, m); allowed[t] = true; specs.push({ project: p, method: m, title: t }); });
    });
    var sig = [cl.plan, limit, methods.join(','), S.STYLE_VER].join('|');

    var meta = await S._g('GET', B + '?fields=sheets(properties(sheetId,title,hidden),bandedRanges(bandedRangeId),conditionalFormats)', undefined, interactive);
    if (!meta.ok) {
      if (meta.status === 404) { await S._put(c.email, null); return { ok: false, error: 'The Google Sheet was deleted. Press "Create my Google Sheet" again.', none: true }; }
      return S._done(c, st, false, meta.error, meta.auth);
    }
    var have = {}, order = [];
    (meta.data.sheets || []).forEach(function (x) {
      have[x.properties.title] = { id: x.properties.sheetId, hidden: !!x.properties.hidden,
        bands: (x.bandedRanges || []).map(function (b) { return b.bandedRangeId; }), rules: (x.conditionalFormats || []).length };
      order.push(x.properties.title);
    });

    // 1. create the tabs the plan needs but the Sheet does not have yet (grouped next to their page)
    var fresh = specs.filter(function (x) { return !have[x.title]; }), freshSet = {};
    if (fresh.length) {
      var addReq = fresh.map(function (x) {
        var base = S.tabTitle(x.project, ''), at = -1, i;
        for (i = 0; i < order.length; i++) if (order[i] === base || order[i].indexOf(base + ' | ') === 0) at = i;
        if (at < 0) { var ll = order.indexOf('Live Links'); at = (ll < 0 ? order.length : ll) - 1; }
        order.splice(at + 1, 0, x.title);
        return { addSheet: { properties: { title: x.title, index: at + 1 } } };
      });
      var add = await S._batch(B, addReq, interactive);
      if (!add.ok) return S._done(c, st, false, add.error, add.auth);
      var fmt = [], vals = [];
      fresh.forEach(function (x, i) {
        var sid = add.replies[i].addSheet.properties.sheetId;
        have[x.title] = { id: sid, hidden: false, bands: [], rules: 0 }; freshSet[x.title] = true;
        fmt = fmt.concat(S._fmtTab(sid, x.project, x.method, limit, methods));
        vals.push({ range: S.q(x.title) + '!A1:D3', values: S._tabHead(x.project, x.method, cl.plan) });
      });
      var f1 = await S._batch(B, fmt, interactive);
      if (!f1.ok) return S._done(c, st, false, f1.error, f1.auth);
      var f2 = await S._g('POST', B + '/values:batchUpdate', { valueInputOption: 'USER_ENTERED', data: vals }, interactive);
      if (!f2.ok) return S._done(c, st, false, f2.error, f2.auth);
    }

    // 2. existing tabs: show again if allowed, refresh look / limits when the plan changed, HIDE tabs the plan no longer allows
    var fix = [], head = [], hidden = 0, shown = 0;
    specs.forEach(function (x) {
      var h = have[x.title];
      if (freshSet[x.title]) return;
      if (h.hidden) { fix.push({ updateSheetProperties: { properties: { sheetId: h.id, hidden: false }, fields: 'hidden' } }); h.hidden = false; shown++; }
      if (st.sig !== sig) {
        for (var i = 0; i < h.rules; i++) fix.push({ deleteConditionalFormatRule: { sheetId: h.id, index: 0 } });
        h.bands.forEach(function (bid) { fix.push({ deleteBanding: { bandedRangeId: bid } }); });
        fix = fix.concat(S._fmtTab(h.id, x.project, x.method, limit, methods));
        head.push({ range: S.q(x.title) + '!A1:A1', values: [[S._tabHead(x.project, x.method, cl.plan)[0][0]]] });
      }
    });
    Object.keys(have).forEach(function (t) {
      if (t.indexOf('Web - ') === 0 && !allowed[t] && !have[t].hidden) {
        fix.push({ updateSheetProperties: { properties: { sheetId: have[t].id, hidden: true }, fields: 'hidden' } }); hidden++;
      }
    });
    if (fix.length) {
      var fr = await S._batch(B, fix, interactive);
      if (!fr.ok) return S._done(c, st, false, fr.error, fr.auth);
    }
    if (head.length) await S._g('POST', B + '/values:batchUpdate', { valueInputOption: 'RAW', data: head }, interactive);

    // 3. fill NEW tabs from the agent's list (main tab: every site; a type tab: only that type)
    var writes = [], added = 0, errors = 0, lists = {};
    for (var i = 0; i < fresh.length; i++) {
      var x = fresh[i];
      if (!(x.project in lists)) { var lst = await API.sitesList(x.project); lists[x.project] = lst.ok ? ((lst.data && lst.data.rows) || []) : { err: lst.error }; }
      var rows = lists[x.project];
      if (rows.err !== undefined) { errors++; writes.push({ range: S.q(x.title) + '!B2', values: [['Error: ' + rows.err]] }); continue; }
      if (x.method) rows = rows.filter(function (r) { return String(r.method || '').trim().toLowerCase() === x.method; });
      if (rows.length) writes.push({ range: S.q(x.title) + '!A4:D' + (3 + rows.length), values: rows.map(function (r) { return [r.url || '', x.method || r.method || '', r.status || '', Notes.en(r.note)]; }) });
      writes.push({ range: S.q(x.title) + '!B2', values: [[S.now() + ' | Tab created: ' + rows.length + ' existing site(s)']] });
    }

    // 4. existing tabs: what the client typed goes to the agent, status and notes come back
    var old = specs.filter(function (x) { return !freshSet[x.title]; });
    if (old.length) {
      var got = await S._g('GET', B + '/values:batchGet?' + old.map(function (x) { return 'ranges=' + S.enc(S.q(x.title) + '!A4:B'); }).join('&'), undefined, interactive);
      if (!got.ok) return S._done(c, st, false, got.error, got.auth);
      for (var j = 0; j < old.length; j++) {
        var o = old[j], vr = (got.data.valueRanges || [])[j] || {}, vv = vr.values || [];
        if (!vv.length) { writes.push({ range: S.q(o.title) + '!B2', values: [[S.now() + ' | Type websites from row 4, column A']] }); continue; }
        var sites = vv.map(function (r) {
          var u = String(r[0] || '').trim(), m = o.method || String(r[1] || '').trim();
          return u && m ? u + ' | ' + m : u;
        });
        var res = await API.sitesSync(o.project, sites);
        if (!res.ok) { errors++; writes.push({ range: S.q(o.title) + '!B2', values: [[S.now() + ' | Error: ' + res.error]] }); continue; }
        var results = res.data.results || [], out = [];
        for (var k = 0; k < sites.length; k++) {
          var y = results[k] || {}, u2 = String((vv[k] || [])[0] || '').trim();
          out.push(o.method ? [u2 ? o.method : '', y.status || '', Notes.en(y.note)] : [y.status || '', Notes.en(y.note)]);
        }
        added += Number(res.data.added) || 0;
        writes.push({ range: S.q(o.title) + (o.method ? '!B4:D' : '!C4:D') + (3 + out.length), values: out });
        writes.push({ range: S.q(o.title) + '!B2', values: [[S.now() + ' | OK. ' + (res.data.added || 0) + ' new site(s) added to the agent']] });
      }
    }

    // 5. live links (each link is added once)
    var lk = await API.links(), newLinks = 0;
    if (lk.ok) {
      var links = (lk.data && lk.data.links) || [];
      var ex = await S._g('GET', B + '/values/' + S.enc("'Live Links'!C2:C"), undefined, interactive);
      if (ex.ok) {
        var seen = {};
        (ex.data.values || []).forEach(function (r) { seen[String(r[0])] = true; });
        var rowsL = [];
        links.forEach(function (l) {
          var u = String(l.backlink_url || '');
          if (u && !seen[u]) { seen[u] = true; rowsL.push([l.date || '', l.site || '', u, l.method || '', l.project || '']); }
        });
        if (rowsL.length) {
          var ap = await S._g('POST', B + '/values/' + S.enc("'Live Links'!A:E") + ':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS', { values: rowsL }, interactive);
          if (ap.ok) newLinks = rowsL.length; else errors++;
        }
      } else errors++;
    } else errors++;

    // 6. summary tab + every write in one call
    var cn = d.counts || {};
    writes.push({ range: "'Summary'!A1:B10", values: [
      ['Jeeni 2 summary', ''], ['Client', cl.name || c.email], ['Plan', cl.plan || ''], ['Pages', projects.length], ['Sites per page (plan)', limit || ''],
      ['Backlink types in plan', methods.map(function (m) { return m.replace(/_/g, ' '); }).join(', ') || 'auto'],
      ['Live links', cn.live || 0], ['Attempts', cn.total || 0], ['Failed', cn.failed || 0], ['Last sync', S.now()]
    ] });
    var w = await S._g('POST', B + '/values:batchUpdate', { valueInputOption: 'RAW', data: writes }, interactive);
    if (!w.ok) return S._done(c, st, false, w.error, w.auth);
    st.sig = sig;
    var msg = 'Synced ' + S.now() + ' | ' + projects.length + ' page(s), ' + specs.length + ' tab(s)' + (fresh.length ? ', ' + fresh.length + ' new' : '') +
      (hidden ? ', ' + hidden + ' hidden by plan' : '') + (shown ? ', ' + shown + ' shown again' : '') +
      (newLinks ? ', ' + newLinks + ' new live link(s)' : '') + (errors ? ', ' + errors + ' problem(s) (see row 2 of the tab)' : '');
    return S._done(c, st, true, msg, false, { newLinks: newLinks, added: added });
  },

  _done: async function (c, st, ok, msg, auth, extra) {
    st.msg = msg; if (ok) st.last = Date.now();
    await SheetSync._put(c.email, st);
    var r = { ok: ok, msg: msg, auth: !!auth };
    if (!ok) r.error = msg;
    if (extra) Object.keys(extra).forEach(function (k) { r[k] = extra[k]; });
    return r;
  }
};
