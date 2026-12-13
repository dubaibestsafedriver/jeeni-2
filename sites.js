// Jeeni 2 "Backlink Sites" workspace (replaces the old client Google Sheet).
//   - One tab per backlink TYPE the client's plan allows (+ "All"). Types outside the plan are shown locked.
//   - Add websites into the tab of the type you want. Status, notes and the LIVE LINK(S) created for each site show next to it.
//   - Sites can be removed to free plan slots. Every removed site is kept in a local archive (with its live links) and can be exported.
// Removal uses the Bridge route /v1/sites_remove when the owner's Bridge has it. If the Bridge does not have it yet, the site is only
// hidden from this list (clearly stated in the panel), nothing breaks.
var Sites = {
  HINTS: {
    profile: 'The agent creates a profile on each site and puts your link in it.',
    directory: 'Business / web directories where your page is listed.',
    bookmark: 'Social bookmarking sites where your page is saved.',
    blog_comment: 'Relevant blogs where a useful comment with your link is posted.',
    forum_post: 'Forums where a helpful post with your link is made.',
    guest_post: 'Guest post targets (research only: the agent finds and checks them).',
    author_profile: 'Author / contributor profiles that link to your page.',
    community: 'Community sites and groups.',
    forum_profile: 'Forum member profiles with your link.',
    company_listing: 'Company / business listing sites.',
    web2: 'Web 2.0 blogs where a small article links to your page.'
  },
  host: function (u) { return String(u || '').replace(/^https?:\/\//i, '').replace(/^www\./i, '').split(/[\/?#]/)[0].toLowerCase(); },
  key: function (u, m) { return String(u || '').trim().toLowerCase().replace(/\/+$/, '') + '|' + String(m || '').trim().toLowerCase(); },
  norm: function (line) {
    var t = String(line || '').trim().replace(/\s+/g, '');
    if (!t) return '';
    if (!/^https?:\/\//i.test(t)) { if (/^[a-z0-9.-]+\.[a-z]{2,}([\/?#].*)?$/i.test(t)) t = 'https://' + t; else return null; }
    return /^https?:\/\/[^\/\s]+\.[a-z]{2,}/i.test(t) ? t : null;
  },

  create: function (env) {
    var S = env.S, arr = env.arr, D = env.D, client = env.client, K = Sites;
    var st = { rows: [], links: [], tab: 'all', fil: 'all', q: '', sel: {}, busy: false, proj: '', my: null, hidden: {}, archive: [], removeOk: null, sig: '', linksLive: null, loaded: false };
    var ps = env.projectSelect(function () { st.sel = {}; st.loaded = false; st.rows = []; st.sig = ''; st.fil = 'all'; draw(); load(true); });
    var quota = h('div', { class: 'quota' }), tabsEl = h('div', { class: 'tabsx' }), hintEl = h('p', { class: 'note' });
    var ta = h('textarea', { rows: 4, placeholder: 'One website per line, for example:\nhttps://example.com/submit\nexample.org' });
    var mSel = h('select', { 'aria-label': 'Backlink type for these sites' }), mWrap = h('div');
    var addBtn = h('button', { class: 'btn green', style: 'width:100%;margin-top:8px', text: 'Add websites' }), addMsg = h('p', { class: 'note' });
    var addTitle = h('h2', { text: 'Add websites' });
    var runN = h('input', { type: 'number', min: 1, value: 3, 'aria-label': 'Sites in this run' }), runDry = h('input', { type: 'checkbox', checked: true });
    var runBtn = h('button', { class: 'btn blue', style: 'width:100%;margin-top:8px', text: 'Run' }), runMsg = h('p', { class: 'note' }), runTitle = h('h2', { text: 'Run' });
    var fchips = h('div', { class: 'fchips' }), search = h('input', { type: 'search', placeholder: 'Search websites' });
    var listEl = h('div'), bulk = h('div', { class: 'bulk' }), note = h('p', { class: 'note' });

    /* ---------- local storage: hidden sites + archive of removed sites ---------- */
    function lsGet() {
      try {
        var kh = Auth.scoped('hiddenSites'), ka = Auth.scoped('archiveSites'), kr = Auth.scoped('removeCheck');
        return chrome.storage.local.get([kh, ka, kr]).then(function (r) {
          st.hidden = r[kh] || {}; st.archive = r[ka] || [];
          // "The Bridge has no remove route" is remembered for 10 minutes only, so an upgraded Bridge is noticed soon.
          var rc = r[kr]; st.removeOk = rc && (rc.ok === true || (rc.ok === false && Date.now() - rc.at < 600000)) ? rc.ok : null;
        });
      } catch (e) { return Promise.resolve(); }
    }
    function lsSet() {
      try {
        var o = {}; o[Auth.scoped('hiddenSites')] = st.hidden; o[Auth.scoped('archiveSites')] = st.archive.slice(-500);
        o[Auth.scoped('removeCheck')] = st.removeOk === null ? null : { ok: st.removeOk, at: st.removeAt || Date.now() };
        chrome.storage.local.set(o);
      } catch (e) { /* ignore */ }
    }
    function hid(r) { return !!(st.hidden[S.project] && st.hidden[S.project][K.key(r.url, r.method)]); }

    /* ---------- plan + data ---------- */
    function allowed() { return arr(D().methods).filter(function (m) { return m && m !== 'auto'; }); }
    function locked() {
      var all = arr(st.my && st.my.agent_methods).filter(function (m) { return m && m !== 'auto'; }), ok = allowed();
      return all.filter(function (m) { return ok.indexOf(m) < 0; });
    }
    function limit() { return Number(client().max_sites) || 0; }
    function visible() { return st.rows.filter(function (r) { return !hid(r); }); }
    function inTab(r) { return st.tab === 'all' || String(r.method || '').trim().toLowerCase() === st.tab; }
    function linksFor(r) {
      var h0 = K.host(r.url), m = String(r.method || '').toLowerCase();
      var out = arr(st.links).filter(function (l) {
        if (l.project && l.project !== S.project) return false;
        if (K.host(l.site || l.backlink_url) !== h0) return false;
        return !l.method || !m || String(l.method).toLowerCase() === m;
      }).map(function (l) { return l.backlink_url; }).filter(Boolean);
      [r.backlink_url, r.live_url, r.link].forEach(function (x) { if (x && out.indexOf(x) < 0) out.push(x); });
      return out;
    }
    function bucket(s) {
      s = String(s || 'pending').toLowerCase();
      if (/live|complete/.test(s)) return 'live';
      if (/fail|block|invalid/.test(s)) return 'failed';
      return 'pending';
    }

    function load(force) {
      if (!S.project || st.busy) return;
      if (!force && st.loaded && Date.now() - (st.at || 0) < 30000) return;       // a big list is loaded at most every 30 s (many clients share one agent PC)
      st.busy = true; var proj = S.project; st.at = Date.now();
      var jobs = [lsGet(), API.sitesList(proj)];
      Promise.all(jobs).then(function (res) {
        var r = res[1];
        st.busy = false;
        if (proj !== S.project) return;
        if (!r.ok) { note.textContent = r.error; return; }
        var rows = arr(r.data.rows), sig = JSON.stringify(rows);
        st.rows = rows; st.proj = proj; st.loaded = true;
        if (sig !== st.sig || force) { st.sig = sig; draw(); }
      });
      var live = (D().counts || {}).live || 0;
      if (force || st.linksLive === null || st.linksLive !== live) {
        st.linksLive = live;
        API.links().then(function (r) { if (r.ok) { st.links = arr(r.data.links); draw(); } });
      }
      if (!st.my) API.myProjects().then(function (r) { if (r.ok) { st.my = r.data; draw(); } });
    }

    /* ---------- drawing ---------- */
    function typeName(m) { return m === 'all' ? 'All types' : methodLabel(m); }
    function drawTabs() {
      var vis = visible(), tabs = ['all'].concat(allowed());
      clear(tabsEl);
      tabs.forEach(function (m) {
        var n = m === 'all' ? vis.length : vis.filter(function (r) { return String(r.method || '').trim().toLowerCase() === m; }).length;
        var b = h('button', { class: 'chipx' + (st.tab === m ? ' on' : ''), text: typeName(m) + ' (' + n + ')' });
        b.onclick = function () { st.tab = m; st.sel = {}; draw(); };
        tabsEl.appendChild(b);
      });
      locked().forEach(function (m) {
        var b = h('button', { class: 'chipx lock', text: '\uD83D\uDD12 ' + methodLabel(m), title: 'Not in your plan' });
        b.onclick = function () { toast(methodLabel(m) + ' is not in your plan. Ask the owner to upgrade you (WhatsApp in Settings).', 'err'); };
        tabsEl.appendChild(b);
      });
    }
    function drawQuota() {
      var used = st.rows.length, lim = limit(), p = lim ? Math.min(100, Math.round(used / lim * 100)) : 0;
      clear(quota);
      quota.appendChild(h('div', { class: 'qtxt', text: lim ? used + ' of ' + lim + ' site slots used on this page' + (used >= lim ? ' (full: remove old sites to add new ones)' : '') : used + ' site(s) on this page' }));
      if (lim) quota.appendChild(h('div', { class: 'qbar' + (p >= 100 ? ' full' : p >= 80 ? ' warn' : '') }, h('i', { style: 'width:' + p + '%' })));
    }
    function drawAdd() {
      var tab = st.tab, ok = allowed();
      addTitle.textContent = tab === 'all' ? 'Add websites' : 'Add websites to the ' + methodLabel(tab) + ' tab';
      hintEl.textContent = tab === 'all' ? 'Choose the backlink type below, or leave it on Auto so the agent chooses.' : (K.HINTS[tab] || '');
      mWrap.hidden = tab !== 'all';
      var list = ['auto'].concat(ok);
      if (JSON.stringify(list) !== mSel.dataset.list) { mSel.dataset.list = JSON.stringify(list); fillSelect(mSel, list, methodLabel, mSel.value || 'auto'); }
      var full = limit() && st.rows.length >= limit();
      addBtn.textContent = tab === 'all' ? 'Add websites' : 'Add to ' + methodLabel(tab);
      addBtn.disabled = !S.project || S.stale || S.locked;
      runTitle.textContent = tab === 'all' ? 'Run the agent' : 'Run ' + methodLabel(tab);
      runBtn.textContent = tab === 'all' ? 'Start (agent chooses the type)' : 'Start ' + methodLabel(tab);
      var c = client(), lk = !c.live_allowed;
      if (lk) runDry.checked = true;
      runDry.disabled = lk;
      if (c.max_run_limit) runN.max = c.max_run_limit;
      runBtn.disabled = !S.project || S.stale || S.locked;
      addMsg.className = 'note' + (full ? ' warnTxt' : '');
    }
    function drawFilters(rows) {
      var c = { all: rows.length, pending: 0, live: 0, failed: 0 };
      rows.forEach(function (r) { c[bucket(r.status)]++; });
      var removed = st.archive.filter(function (a) { return a.project === S.project; }).length + 0;
      clear(fchips);
      [['all', 'All'], ['pending', 'Pending'], ['live', 'Live'], ['failed', 'Failed']].forEach(function (f) {
        var b = h('button', { class: 'chipx sm' + (st.fil === f[0] ? ' on' : ''), text: f[1] + ' ' + c[f[0]] });
        b.onclick = function () { st.fil = f[0]; draw(); };
        fchips.appendChild(b);
      });
      var rb = h('button', { class: 'chipx sm' + (st.fil === 'removed' ? ' on' : ''), text: 'Removed ' + removed });
      rb.onclick = function () { st.fil = 'removed'; draw(); };
      fchips.appendChild(rb);
    }
    function linkChips(links) {
      var box = h('div', { class: 'lks' });
      links.slice(0, 2).forEach(function (u) {
        var s = safeUrl(u); if (!s) return;
        var path = ''; try { path = new URL(s).pathname; } catch (e) { path = ''; }
        box.appendChild(h('a', { class: 'lk', href: s, target: '_blank', rel: 'noopener noreferrer', text: '\uD83D\uDD17 ' + K.host(s) + (path.length > 1 ? path.substring(0, 28) : '') }));
        box.appendChild(h('button', { class: 'mini', text: 'Copy', onclick: function () { navigator.clipboard.writeText(u).then(function () { toast('Link copied', 'ok'); }, function () { toast('Could not copy', 'err'); }); } }));
      });
      if (links.length > 2) box.appendChild(h('span', { class: 'note', text: '+' + (links.length - 2) + ' more in Results' }));
      return box;
    }
    function draw() {
      drawTabs(); drawQuota(); drawAdd();
      var tabRows = visible().filter(inTab);
      drawFilters(tabRows);
      clear(listEl); clear(bulk);
      if (st.fil === 'removed') { drawRemoved(); return; }
      var q = st.q.trim().toLowerCase();
      var rows = tabRows.filter(function (r) { return (st.fil === 'all' || bucket(r.status) === st.fil) && (!q || (String(r.url) + ' ' + String(r.note)).toLowerCase().indexOf(q) >= 0); });
      if (!st.loaded) listEl.appendChild(h('p', { class: 'muted', text: 'Loading...' }));
      else if (!rows.length) listEl.appendChild(h('p', { class: 'muted', text: tabRows.length ? 'No site matches this filter.' : (st.tab === 'all' ? 'No websites yet. Add your first websites above.' : 'No ' + methodLabel(st.tab) + ' websites yet. Add them above.') }));
      rows.forEach(function (r) {
        var key = K.key(r.url, r.method), u = safeUrl(r.url), links = linksFor(r), busy = /running/i.test(String(r.status));
        var cb = h('input', { type: 'checkbox', checked: !!st.sel[key], disabled: busy, 'aria-label': 'Select' });
        cb.onchange = function () { if (cb.checked) st.sel[key] = r; else delete st.sel[key]; drawBulk(rows); };
        var top = h('div', { class: 'top2' }, cb, u ? h('a', { href: u, target: '_blank', rel: 'noopener noreferrer', class: 'surl', text: K.host(r.url) + (String(r.url).replace(/^https?:\/\/[^\/]+/i, '').length > 1 ? '/\u2026' : ''), title: r.url }) : h('span', { class: 'surl', text: r.url }),
          st.tab === 'all' && r.method ? h('span', { class: 'tp', text: methodLabel(r.method) }) : null,
          h('span', { class: statusClass(r.status), text: r.status || 'pending' }));
        var card = h('div', { class: 'srow' + (links.length ? ' hasLive' : '') }, top);
        if (r.note) card.appendChild(h('div', { class: 'snote', text: Notes.en(r.note) }));
        if (links.length) card.appendChild(linkChips(links));
        else if (bucket(r.status) === 'live') card.appendChild(h('div', { class: 'snote', text: 'Live: see the link in the Results tab.' }));
        if (!busy) card.appendChild(h('button', { class: 'mini rm', text: 'Remove', onclick: function () { removeItems([r]); } }));
        listEl.appendChild(card);
      });
      drawBulk(rows);
      note.textContent = 'Status, notes and live links are filled in by the agent.';
    }
    function drawBulk(rows) {
      clear(bulk);
      var sel = Object.keys(st.sel).map(function (k) { return st.sel[k]; });
      var done = visible().filter(inTab).filter(function (r) { return bucket(r.status) === 'live'; });
      var failed = visible().filter(inTab).filter(function (r) { return bucket(r.status) === 'failed'; });
      var all = h('button', { class: 'mini', text: 'Select all shown', onclick: function () { rows.forEach(function (r) { if (!/running/i.test(String(r.status))) st.sel[K.key(r.url, r.method)] = r; }); draw(); } });
      var rmSel = h('button', { class: 'mini bad', text: 'Remove selected (' + sel.length + ')', disabled: !sel.length, onclick: function () { removeItems(sel); } });
      var rmDone = h('button', { class: 'mini', text: 'Free space: remove ' + done.length + ' completed', disabled: !done.length, onclick: function () { removeItems(done, 'completed'); } });
      var rmFail = h('button', { class: 'mini', text: 'Remove ' + failed.length + ' failed', disabled: !failed.length, onclick: function () { removeItems(failed, 'failed'); } });
      var ex = h('button', { class: 'mini', text: 'Export CSV', onclick: exportCsv });
      [all, rmSel, rmDone, rmFail, ex].forEach(function (b) { bulk.appendChild(b); });
    }
    function drawRemoved() {
      var mine = st.archive.filter(function (a) { return a.project === S.project; }).slice().reverse();
      if (!mine.length) listEl.appendChild(h('p', { class: 'muted', text: 'Nothing removed yet. Removed sites are kept here, with their live links, so nothing is lost.' }));
      mine.slice(0, 100).forEach(function (a) {
        var card = h('div', { class: 'srow' }, h('div', { class: 'top2' }, h('span', { class: 'surl', text: K.host(a.url), title: a.url }), a.method ? h('span', { class: 'tp', text: methodLabel(a.method) }) : null, h('span', { class: statusClass(a.status), text: a.status || '-' })),
          h('div', { class: 'snote', text: 'Removed ' + a.at.substring(0, 10) + (a.server ? '' : ' (hidden from the list only)') }));
        if (arr(a.links).length) card.appendChild(linkChips(a.links));
        card.appendChild(h('button', { class: 'mini rm', text: 'Put back', onclick: function () { restore(a); } }));
        listEl.appendChild(card);
      });
      bulk.appendChild(h('button', { class: 'mini', text: 'Export removed (CSV)', onclick: function () {
        Charts.downloadCsv('removed-sites-' + Charts.dayKey(new Date()) + '.csv', ['Removed on', 'Website', 'Type', 'Status', 'Live links'],
          mine.map(function (a) { return [a.at.substring(0, 10), a.url, a.method, a.status, arr(a.links).join(' ')]; }));
      } }));
    }

    /* ---------- actions ---------- */
    function exportCsv() {
      var rows = visible().filter(inTab);
      if (!rows.length) { toast('Nothing to export', 'err'); return; }
      Charts.downloadCsv('sites-' + (st.tab === 'all' ? 'all' : st.tab) + '-' + Charts.dayKey(new Date()) + '.csv', ['Website', 'Type', 'Status', 'Note', 'Live links'],
        rows.map(function (r) { return [r.url, r.method || '', r.status || '', Notes.en(r.note), linksFor(r).join(' ')]; }));
      toast(rows.length + ' site(s) exported', 'ok');
    }
    function snapshot(r, server) {
      return { project: S.project, url: r.url, method: r.method || '', status: r.status || '', note: Notes.en(r.note), links: linksFor(r), at: new Date().toISOString(), server: !!server };
    }
    function removeItems(items, what) {
      if (!items.length || !S.project) return;
      var n = items.length;
      if (!confirm('Remove ' + n + (what ? ' ' + what : '') + ' site(s) from "' + S.project + '"?\n\nThey are saved in the "Removed" list (with their live links), and your live backlinks stay live. This frees space for new sites.')) return;
      toast('Removing...');
      var snaps = items.map(function (r) { return snapshot(r, false); });
      var done = function (server) {
        snaps.forEach(function (s) { s.server = server; st.archive.push(s); });
        if (!server) {
          var h0 = st.hidden[S.project] = st.hidden[S.project] || {};
          items.forEach(function (r) { h0[K.key(r.url, r.method)] = Date.now(); });
        }
        st.sel = {}; lsSet();
        toast(server ? n + ' site(s) removed. Slots freed.' : n + ' site(s) hidden from this list. The Bridge cannot free plan slots yet: ask the owner to enable "remove".', server ? 'ok' : 'err');
        load(true);
      };
      if (st.removeOk === false) { done(false); return; }
      var batches = [], bi;
      for (bi = 0; bi < items.length; bi += 200) batches.push(items.slice(bi, bi + 200));
      var chain = Promise.resolve({ ok: true });
      batches.forEach(function (b) { chain = chain.then(function (acc) { return acc.ok ? API.sitesRemove(S.project, b) : acc; }); });
      chain.then(function (r) {
        if (r.ok) { st.removeOk = true; st.removeAt = Date.now(); done(true); }
        else if (r.code === 404 || r.code === 405) { st.removeOk = false; st.removeAt = Date.now(); done(false); }
        else toast(r.error, 'err');
      });
    }
    function restore(a) {
      if (!a.server) {
        var h0 = st.hidden[a.project] || {}; delete h0[K.key(a.url, a.method)];
        st.archive = st.archive.filter(function (x) { return x !== a; }); lsSet(); toast('Put back in the list', 'ok'); draw(); return;
      }
      API.sitesSync(a.project, [a.url + (a.method ? ' | ' + a.method : '')]).then(function (r) {
        if (!r.ok) { toast(r.error, 'err'); return; }
        var bad = arr(r.data.results).filter(function (x) { return x.status === 'invalid' || x.status === 'limit'; });
        if (bad.length) { toast(Notes.en(bad[0].note || bad[0].status), 'err'); return; }
        st.archive = st.archive.filter(function (x) { return x !== a; }); lsSet(); toast('Added again', 'ok'); load(true);
      });
    }
    addBtn.onclick = function () {
      var lines = ta.value.split(/\r?\n/), good = [], badLines = 0, dup = 0, seen = {};
      var m = st.tab === 'all' ? (mSel.value === 'auto' ? '' : mSel.value) : st.tab;
      st.rows.forEach(function (r) { seen[K.key(r.url, r.method)] = true; });
      lines.forEach(function (l) {
        if (!l.trim()) return;
        var u = K.norm(l);
        if (!u) { badLines++; return; }
        var k = K.key(u, m);
        if (seen[k]) { dup++; return; }
        seen[k] = true; good.push(u);
      });
      if (!good.length) { addMsg.textContent = badLines ? badLines + ' line(s) are not valid websites. Write them like https://example.com' : (dup ? 'These sites are already in the list.' : 'Type at least one website first.'); toast(addMsg.textContent, 'err'); return; }
      var lim = limit(), room = lim ? Math.max(0, lim - st.rows.length) : good.length, cut = 0;
      if (lim && !room) { addMsg.textContent = 'Your page is full (' + lim + ' sites). Remove completed or failed sites to free space.'; toast(addMsg.textContent, 'err'); return; }
      if (good.length > room) { cut = good.length - room; good = good.slice(0, room); }
      addBtn.disabled = true;
      var lines2 = good.map(function (u) { return u + (m ? ' | ' + m : ''); }), parts = [];
      for (var ci = 0; ci < lines2.length; ci += 300) parts.push(lines2.slice(ci, ci + 300));
      var chain = Promise.resolve({ ok: true, data: { added: 0, results: [] } });
      parts.forEach(function (part) {
        chain = chain.then(function (acc) {
          if (!acc.ok) return acc;
          return API.sitesSync(S.project, part).then(function (r) {
            if (!r.ok) return r;
            return { ok: true, data: { added: (acc.data.added || 0) + (r.data.added || 0), results: arr(acc.data.results).concat(arr(r.data.results)) } };
          });
        });
      });
      chain.then(function (r) {
        addBtn.disabled = false;
        if (!r.ok) { addMsg.textContent = r.error; toast(r.error, 'err'); return; }
        var bad = arr(r.data.results).filter(function (x) { return x.status === 'invalid' || x.status === 'limit'; });
        addMsg.textContent = (r.data.added || 0) + ' new site(s) added' + (m ? ' to ' + methodLabel(m) : '') + '.' + (dup ? ' ' + dup + ' already existed.' : '') + (badLines ? ' ' + badLines + ' invalid line(s) skipped.' : '') +
          (cut ? ' ' + cut + ' not added: plan limit reached.' : '') + (bad.length ? ' ' + bad.length + ' not accepted: ' + Notes.en(bad[0].note) : '');
        toast(addMsg.textContent, bad.length || cut ? 'err' : 'ok');
        if (!bad.length) ta.value = '';
        load(true);
      });
    };
    runBtn.onclick = function () {
      if (!S.project) return;
      var n = Math.max(1, parseInt(runN.value, 10) || 1), mx = client().max_run_limit, m = st.tab === 'all' ? 'auto' : st.tab;
      if (mx && n > mx) { n = mx; runN.value = mx; toast('Your plan allows up to ' + mx + ' sites per run. Using ' + mx + '.'); }
      if (!runDry.checked && !confirm('Start a LIVE run?\n\n' + S.project + ' | ' + methodLabel(m) + ' | ' + n + ' site(s)\nReal submissions will be made.')) return;
      runBtn.disabled = true; toast('Sending...');
      API.startSmart(S.project, runDry.checked, n, m).then(function (r) {
        runBtn.disabled = false;
        runMsg.textContent = r.ok ? 'The agent accepted the Start command.' + (r.data && r.data.note ? ' ' + Notes.en(r.data.note) : '') : r.error;
        toast(runMsg.textContent, r.ok ? 'ok' : 'err');
        env.refresh();
      });
    };
    search.addEventListener('input', function () { st.q = search.value; draw(); });

    var el = h('div', null,
      h('div', { class: 'box' }, h('h2', { text: 'Backlink Sites' }), h('label', { text: 'Page / project' }), ps.el, quota, tabsEl),
      h('div', { class: 'box' }, addTitle, hintEl, (function () { mWrap.appendChild(h('label', { text: 'Backlink type' })); mWrap.appendChild(mSel); return mWrap; })(), h('label', { text: 'Websites' }), ta, addBtn, addMsg),
      h('div', { class: 'box' }, runTitle, h('div', { class: 'row' }, h('div', null, h('label', { text: 'Sites in this run' }), runN), h('div', null, h('label', { text: ' ' }), h('label', { class: 'chk' }, runDry, 'Test mode'))), runBtn, runMsg),
      h('div', { class: 'box' }, h('h2', { text: 'Your websites' }), fchips, search, bulk, listEl, note));
    return {
      el: el,
      open: function () { lsGet().then(function () { load(true); }); },
      update: function () { ps.sync(); if (st.tab !== 'all' && allowed().indexOf(st.tab) < 0) st.tab = 'all'; drawTabs(); drawAdd(); drawQuota(); },
      poll: function () { load(false); },
      onOffline: function () { /* keep the last list on screen */ }
    };
  }
};
