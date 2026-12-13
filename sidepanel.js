(function () {
  'use strict';
  var S = { links: [], data: null, view: 'dash', timer: null, loading: false, fails: 0, project: '', stale: false, locked: false, viewObj: null, apprKey: '', needKey: '', waitKey: '' };

  var NAV = [
    { k: 'dash', i: 'home', t: 'Dashboard' },
    { k: 'sites', i: 'globe', t: 'Backlink Sites' },
    { k: 'run', i: 'play', t: 'Run Campaign' },
    { k: 'agents', i: 'robot', t: 'Agents' },
    { k: 'live', i: 'pulse', t: 'Live Progress' },
    { k: 'results', i: 'link', t: 'Results' },
    { k: 'rank', i: 'chart', t: 'Rank Tracker (soon)', off: true },
    { k: 'appr', i: 'help', t: 'Needs You' },
    { k: 'ai', i: 'spark', t: 'AI Keys' },
    { k: 'pages', i: 'doc', t: 'My Pages' },
    { k: 'help', i: 'help', t: 'Help' },
    { k: 'set', i: 'gear', t: 'Settings' }
  ];

  function setProject(p) { if (S.project === p) return; S.project = p; try { chrome.storage.local.set({ project: p }); } catch (e) { /* ignore */ } }
  var D = function () { return S.data || {}; };
  var arr = function (v) { return Array.isArray(v) ? v : []; };
  var client = function () { return D().client || {}; };

  /* ---------- start / login / logout ---------- */
  async function init() {
    document.documentElement.setAttribute('data-theme', await getTheme());
    $('helpBtn').appendChild(icon('help')); $('helpBtn').onclick = function () { go('help'); };
    $('stopBtn').onclick = stopNow;
    $('themeBtn').appendChild(icon('sun'));
    $('themeBtn').onclick = toggleTheme;
    $('waLogin').href = 'https://wa.me/' + BAP_CONFIG.WHATSAPP + '?text=' + encodeURIComponent('Hello, I am a Jeeni 2 client and need help logging in.');
    $('waLogin').textContent = 'Help on WhatsApp';
    $('loginForm').addEventListener('submit', onLogin);
    document.addEventListener('visibilitychange', function () { if (!document.hidden && Auth.cred) refresh(); });
    buildNav();
    Remote.load(false);
    try { S.project = (await chrome.storage.local.get('project')).project || ''; } catch (e) { /* ignore */ }
    if (await Auth.load()) enterApp(); else showLogin();
  }

  function showLogin(msg) {
    clearTimeout(S.timer);
    S.data = null; S.locked = false;
    $('appView').hidden = true; $('loginView').hidden = false;
    $('key').value = '';
    $('loginMsg').textContent = msg || ''; $('loginMsg').className = 'msg';
    $('loginBtn').disabled = false;
  }

  async function onLogin(ev) {
    ev.preventDefault();
    var email = Auth.cleanEmail($('email').value), key = Auth.cleanKey($('key').value);
    var m = $('loginMsg');
    m.className = 'msg';
    if (!Auth.validEmail(email)) { m.textContent = 'Enter a valid email address.'; return; }
    if (!key) { m.textContent = 'Enter your secret key.'; return; }
    $('loginBtn').disabled = true; m.textContent = 'Checking...';
    Auth.cred = { email: email, key: key };           // in memory only until the Bridge accepts it
    var r = await API.summary();
    $('loginBtn').disabled = false;
    if (!r.ok) {
      Auth.cred = null;
      m.textContent = r.code === 401 ? 'Wrong email or key. Please check both and try again.' : r.error;
      return;
    }
    var c = r.data.client || {};
    if (c.plan === 'owner') {
      Auth.cred = null;
      m.textContent = 'This extension is for clients only. Owners use the Admin Center in the Sheet.';
      return;
    }
    await Auth.save(email, key, $('remember').checked);
    $('key').value = '';
    S.data = r.data;
    enterApp(true);
    // New client: the Google Sheet is created right after the first login, nothing else to do.
    if (SheetSync.configured()) {
      SheetSync.get().then(function (st) {
        if (st && st.id) return;
        toast('Creating your Google Sheet...');
        SheetSync.connect().then(function (res) {
          if (res.ok) { toast('Your Google Sheet is ready', 'ok'); if (res.url) { try { chrome.tabs.create({ url: res.url }); } catch (e) { /* ignore */ } } }
          else toast((res.error || 'Could not create the Sheet') + ' You can try again in Settings.', 'err');
        });
      });
    }
  }

  async function logout(msg) {
    await Auth.clear();
    try { chrome.action.setBadgeText({ text: '' }); } catch (e) { /* ignore */ }
    S.data = null; S.project = '';
    Pages.reset();                                  // the next client must start with nothing from this one
    showLogin(msg);
  }

  function enterApp(haveData) {
    $('loginView').hidden = true; $('appView').hidden = false;
    S.fails = 0;
    go('dash');
    if (haveData) onData(); else { setConn('Connecting', 'pill off'); refresh(); }
    if (haveData) schedule();
  }

  /* ---------- theme ---------- */
  async function getTheme() { try { var t = (await chrome.storage.local.get('theme')).theme; return t === 'dark' || t === 'light' ? t : 'auto'; } catch (e) { return 'auto'; } }
  async function toggleTheme() {
    var cur = document.documentElement.getAttribute('data-theme');
    var dark = cur === 'dark' || (cur === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
    var next = dark ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try { await chrome.storage.local.set({ theme: next }); } catch (e) { /* ignore */ }
  }

  /* ---------- polling: one request every 10 s, only while the panel is visible ---------- */
  async function refresh() {
    clearTimeout(S.timer);
    if (S.loading || !Auth.cred) return;
    if (document.hidden) { schedule(); return; }
    S.loading = true;
    var r = await API.summary();
    S.loading = false;
    if (!Auth.cred) return;
    if (r.ok) {
      var c = r.data.client || {};
      if (c.plan === 'owner') { logout('This extension is for clients only.'); return; }
      S.fails = 0; S.stale = false; S.locked = false; S.data = r.data; onData();
    } else onError(r);
    if (Auth.cred) schedule();
  }
  function schedule() { clearTimeout(S.timer); S.timer = setTimeout(refresh, BAP_CONFIG.POLL_MS * Math.min(1 + S.fails, 6)); }

  function onError(r) {
    if (r.code === 401) { logout('Your email or key is no longer valid. Please log in again.'); return; }
    if (r.code === 429) { S.fails = Math.min(S.fails + 1, 3); toast('The agent is busy. Retrying in a moment.'); return; }     // slowed down on purpose: not an outage
    S.lastError = String(r.error || '') + ' [' + new Date().toISOString().substring(11, 19) + ']';
    S.fails++; S.stale = true;
    if (r.code === 403) S.locked = true;                  // access ended: the Bridge refuses everything
    setConn(S.locked ? 'Locked' : 'Offline', 'pill off');
    var b = $('banner'); b.textContent = (Remote.notice() ? Remote.notice() + ' ' : '') + r.error; b.className = 'banner off';
    $('main').classList.add('stale');
    if (S.viewObj && S.viewObj.onOffline) S.viewObj.onOffline();
  }

  function setConn(t, c) { $('conn').textContent = t; $('conn').className = c; }
  function helpCount() { var d = D(); return arr(d.needs).length + arr(d.waiting).length + arr(d.approvals).length; }

  function onData() {
    var d = D(), c = client(), help = helpCount();
    setConn('Online', 'pill on');
    $('main').classList.remove('stale');
    $('who').textContent = c.name || '';
    $('planPill').textContent = c.plan ? c.plan : '';
    var waiting = help + arr(d.jobs).filter(function (j) { return j.waiting; }).length;
    var b = $('banner');
    b.className = 'banner' + (waiting ? ' alert' : '');
    b.textContent = waiting ? 'The agent needs you: open the Needs You tab' : d.running ? 'Agent is running' : 'Ready to run';
    var projects = arr(d.projects);
    if (projects.indexOf(S.project) < 0) setProject(projects[0] || '');
    try { chrome.storage.local.get('projects').then(function (r) { if (JSON.stringify(r.projects || []) !== JSON.stringify(projects)) chrome.storage.local.set({ projects: projects }); }); } catch (e) { /* ignore */ }
    var notice = Remote.notice();
    if (notice && !waiting) { b.textContent = notice; b.className = 'banner alert'; }
    var bd = $('nav').querySelector('[data-k="appr"] .badge');
    if (bd) { bd.hidden = !help; bd.textContent = help; }
    if (S.viewObj && S.viewObj.update) S.viewObj.update();
    if (S.viewObj && S.viewObj.poll) S.viewObj.poll();
  }

  /* ---------- navigation ---------- */
  function buildNav() {
    var nav = $('nav');
    NAV.forEach(function (n) {
      var b = h('button', { 'data-k': n.k, title: n.t, disabled: !!n.off }, icon(n.i), h('span', { text: n.t.replace(' (soon)', '') }));
      if (n.k === 'appr') b.appendChild(h('span', { class: 'badge', hidden: true, text: '0' }));
      if (!n.off) b.onclick = function () { go(n.k); };
      nav.appendChild(b);
    });
  }

  function go(k) {
    S.view = k;
    Array.prototype.forEach.call($('nav').children, function (b) { b.className = b.getAttribute('data-k') === k ? 'on' : ''; });
    var root = clear($('main'));
    root.scrollTop = 0;
    S.viewObj = VIEWS[k]();
    root.appendChild(S.viewObj.el);
    if (S.viewObj.open) S.viewObj.open();
    if (S.data) { if (S.viewObj.update) S.viewObj.update(); if (S.viewObj.poll) S.viewObj.poll(); }
  }

  /* ---------- shared pieces ---------- */
  function projectSelect(onchange) {
    var sel = h('select', { 'aria-label': 'Website / project' });
    sel.onchange = function () { setProject(sel.value); if (onchange) onchange(); };
    function sync() {
      var list = arr(D().projects);
      if (JSON.stringify(list) !== sel.dataset.list) { sel.dataset.list = JSON.stringify(list); fillSelect(sel, list, null, S.project); }
      if (list.indexOf(S.project) >= 0) sel.value = S.project;
    }
    return { el: sel, sync: sync };
  }
  function methodList() { return arr(D().methods).length ? D().methods : ['auto']; }
  function planLines() {
    var c = client();
    var out = ['Sites per page: ' + c.max_sites, 'Sites per run: ' + c.max_run_limit];
    if (c.max_parallel) out.push('Sites at the same time: ' + c.max_parallel);
    if (c.max_pages) out.push('Pages: ' + c.max_pages);
    if (!c.live_allowed) out.push('Test mode only');
    if (typeof c.days_left === 'number') out.push('Access: ' + (c.days_left >= 1 ? Math.ceil(c.days_left) + ' day(s) left' : 'less than 1 day left'));
    return out;
  }
  function simpleList(ul, lines, empty) {
    clear(ul);
    (lines.length ? lines : [empty]).forEach(function (t) { ul.appendChild(h('li', { text: t })); });
  }
  function sitesTable(rows) {
    var body = h('tbody');
    if (!rows.length) body.appendChild(h('tr', null, h('td', { colspan: 3, class: 'muted', text: 'No websites yet' })));
    rows.forEach(function (r) {
      var u = safeUrl(r.url);
      body.appendChild(h('tr', null,
        h('td', null, u ? h('a', { href: u, target: '_blank', rel: 'noopener noreferrer', text: r.url }) : r.url),
        h('td', null, h('span', { class: statusClass(r.status), text: r.status || 'pending' })),
        h('td', { text: Notes.en(r.note) })));
    });
    return h('table', null, h('thead', null, h('tr', null, h('th', { text: 'Website' }), h('th', { text: 'Status' }), h('th', { text: 'Note' }))), body);
  }
  function countStatuses(rows) {
    var c = { done: 0, failed: 0, pending: 0, other: 0 };
    rows.forEach(function (r) {
      var s = String(r.status || 'pending').toLowerCase();
      if (/live|complete/.test(s)) c.done++; else if (/fail|block|invalid/.test(s)) c.failed++; else if (/pend|partial|limit|running|dry/.test(s)) c.pending++; else c.other++;
    });
    return c;
  }

  /* ---------- views ---------- */
  var VIEWS = {};

  VIEWS.dash = function () {
    var cards = {};
    function card(cls, label) { var b = h('b', { text: '-' }); cards[label] = b; return h('div', { class: 'card ' + cls }, b, h('span', { class: 'lb', text: label })); }
    var extra = h('p', { class: 'note' }), pct = h('span', { text: '-' }), donut = h('div', { class: 'donut' }, pct), prog = h('p', { class: 'note', text: '-' });
    var jobs = h('ul', { class: 'list' }), recent = h('ul', { class: 'list' }), problems = h('div', { class: 'box', hidden: true });
    var info = h('div', { class: 'note' });
    var onb = h('div', { class: 'box onb', hidden: true });
    var chDay = h('div'), chMethod = h('div'), chAnchor = h('div'), anchorBox = h('div', { class: 'box', hidden: true }, h('h2', { text: 'Anchor text mix' }), chAnchor);
    var ob = { loaded: false, ai: false, sites: null, my: null, siteReq: '', sheet: null }, lastLive = null, busyLinks = false;

    function loadOnb() {
      API.myProjects().then(function (r) {
        if (!r.ok) return;
        ob.my = r.data; ob.loaded = true;
        var k = r.data.ai_keys || {};
        ob.ai = Object.keys(k).some(function (n) { return k[n] && k[n].set; });
        drawOnb(); drawAnchor();
      });
      loadSites();
      SheetSync.get().then(function (st) { ob.sheet = !!(st && st.id); drawOnb(); });
    }
    function loadSites() {
      if (!S.project || ob.siteReq === S.project) return;      // project is only known after the first summary arrives
      var proj = ob.siteReq = S.project;
      API.sitesList(proj).then(function (r) {
        if (r.ok && proj === S.project) { ob.sites = arr(r.data.rows).length; drawOnb(); } else if (!r.ok) ob.siteReq = '';
      });
    }
    function drawOnb() {
      var d = D(), steps = [
        { t: 'Add your AI key', ok: ob.ai, go: 'ai', b: 'AI Keys' },
        { t: 'Create your page (website details)', ok: arr(d.projects).length > 0, go: 'pages', b: 'My Pages' },
        { t: 'Add websites for the agent', ok: ob.sites > 0, go: 'sites', b: 'Websites' },
        { t: 'Do a test run', ok: ((d.counts || {}).total || 0) > 0, go: 'run', b: 'Run' }
      ];
      if (SheetSync.configured()) steps.splice(2, 0, { t: 'Connect your own Google Sheet', ok: !!ob.sheet, go: 'set', b: 'Connect' });
      var left = steps.filter(function (s) { return !s.ok; }).length;
      onb.hidden = !ob.loaded || !left;
      if (onb.hidden) return;
      clear(onb).appendChild(h('h2', { text: 'Get started (' + (steps.length - left) + '/' + steps.length + ')' }));
      steps.forEach(function (s) {
        var row = h('div', { class: 'step' + (s.ok ? ' done' : '') }, h('span', { class: 'tick', text: s.ok ? '\u2713' : '' }), h('span', { class: 'st', text: s.t }));
        if (!s.ok) row.appendChild(h('button', { class: 'mini', text: s.b, onclick: function () { go(s.go); } }));
        onb.appendChild(row);
      });
    }
    function loadLinks() {
      if (busyLinks) return; busyLinks = true;
      API.links().then(function (r) {
        busyLinks = false;
        if (!r.ok) return;
        S.links = arr(r.data.links); drawCharts();
      });
    }
    function drawCharts() {
      var links = S.links || [], day = Charts.byDay(links, 14);
      clear(chDay).appendChild(day.el); chDay.appendChild(h('p', { class: 'note', text: day.total + ' live link(s) in the last 14 days' }));
      var by = {};
      links.forEach(function (l) { var m = methodLabel(l.method || 'other'); by[m] = (by[m] || 0) + 1; });
      var items = Object.keys(by).map(function (k) { return { label: k, value: by[k] }; }).sort(function (a, b) { return b.value - a.value; }).slice(0, 6);
      clear(chMethod);
      if (items.length) chMethod.appendChild(Charts.hbars(items)); else chMethod.appendChild(h('p', { class: 'note', text: 'No live links yet' }));
    }
    function drawAnchor() {
      var p = ob.my ? arr(ob.my.projects).filter(function (x) { return x.name === S.project; })[0] : null, mix = p && p.anchor_mix;
      anchorBox.hidden = !mix;
      if (!mix) return;
      var names = { brand: 'Brand', url: 'URL', generic: 'Generic', partial: 'Brand+keyword', exact: 'Exact' };
      clear(chAnchor).appendChild(Charts.stack(Object.keys(names).map(function (k) { return { label: names[k], value: Number(mix[k]) || 0 }; })));
    }

    var el = h('div', null,
      h('div', { class: 'stats' }, card('blue', 'Attempts'), card('green', 'Live Links'), card('purple', 'Active Agents'), card('amber', 'Pending Tasks')),
      extra,
      onb,
      problems,
      h('div', { class: 'box' }, h('h2', { text: 'Quick Actions' }), h('div', { class: 'row' },
        h('button', { class: 'btn green', onclick: function () { go('sites'); }, text: 'Add websites' }),
        h('button', { class: 'btn blue', onclick: function () { go('agents'); }, text: 'Agents' }))),
      h('div', { class: 'box' }, h('h2', { text: 'Live Progress' }), h('div', { class: 'live' }, donut, prog), jobs),
      h('div', { class: 'box' }, h('h2', { text: 'Live links, last 14 days' }), chDay),
      h('div', { class: 'box' }, h('h2', { text: 'Backlink types' }), chMethod),
      anchorBox,
      h('div', { class: 'box' }, h('h2', { text: 'Rank Tracker' }), h('div', { class: 'soon', text: 'Rank Tracker is not connected yet. It will appear here when real data is available.' })),
      h('div', { class: 'box' }, h('h2', { text: 'Recent Activity' }), recent),
      h('div', { class: 'box' }, h('h2', { text: 'Your plan' }), info));
    return {
      el: el,
      open: function () { loadOnb(); loadLinks(); },
      update: function () {
        var d = D(), cn = d.counts || {}, p = d.progress || {};
        cards['Attempts'].textContent = cn.total || 0; cards['Live Links'].textContent = cn.live || 0;
        cards['Active Agents'].textContent = d.active_agents || 0; cards['Pending Tasks'].textContent = d.pending || 0;
        extra.textContent = 'Failed: ' + (cn.failed || 0) + (d.usage && d.usage.budget ? ' | AI calls today: ' + (d.usage.today || 0) + '/' + d.usage.budget : '') +
          (d.safety && d.safety.dry_run ? ' | Test mode is ON on the PC' : '');
        var pc = p.total ? Math.round(p.finished / p.total * 100) : 0;
        donut.style.background = p.total ? 'conic-gradient(#7c3aed, #db2777 ' + pc + '%, var(--line) 0)' : '';
        pct.textContent = p.total ? pc + '%' : '-';
        prog.textContent = p.total ? p.finished + ' / ' + p.total + ' (' + pc + '%)' : 'No task is running';
        simpleList(jobs, arr(d.jobs).slice(0, 4).map(jobLine), 'No browser window is running');
        simpleList(recent, arr(d.recent).slice(0, 6).map(function (r) { return r.site + ' | ' + r.status + ' | ' + r.date; }), 'No results yet');
        var pr = arr(d.problems);
        problems.hidden = !pr.length;
        clear(problems); if (pr.length) { problems.appendChild(h('h2', { text: 'Problems' })); pr.forEach(function (x) { problems.appendChild(h('p', { class: 'note', text: typeof x === 'string' ? x : needText(x) })); }); }
        clear(info); info.appendChild(h('b', { text: (client().plan || '') + ' plan' })); planLines().forEach(function (l) { info.appendChild(h('div', { text: l })); });
        var live = cn.live || 0;
        if (lastLive !== null && live !== lastLive) loadLinks();      // a new live link appeared
        lastLive = live;
        loadSites(); drawOnb(); drawAnchor();
      }
    };
  };

  function jobLine(j) { return (j.agent || 'Agent') + ' | ' + j.domain + ' | ' + j.secs + 's' + (j.thought ? ' | ' + j.thought : ''); }
  function needText(n) { if (n === null || n === undefined) return ''; if (typeof n !== 'object') return String(n); return n.q || n.reason || n.message || JSON.stringify(n); }

  // STOP: one press, no question. Pauses ALL of this client's websites on the agent PC (other clients are never touched).
  function stopNow() {
    var b = $('stopBtn');
    if (!Auth.cred || b.disabled) return;
    b.disabled = true; b.textContent = 'Stopping...';
    toast('Stopping your agents...');
    API.stop().then(function (r) {
      b.disabled = false;
      if (r.ok) {
        b.textContent = 'Stopped'; b.classList.add('done');
        toast('Stopped. Your agents will not take new work. Press Start to run again.', 'ok');
        setTimeout(function () { b.textContent = 'STOP'; b.classList.remove('done'); }, 6000);
      } else { b.textContent = 'STOP'; toast('Could not stop: ' + r.error + ' Press STOP again.', 'err'); }
      refresh();
    });
  }

  /* ---------- Help: contact the owner, with the details the owner needs ---------- */
  function diagnostics() {
    var c = client(), d = D(), p = S.project || '-';
    return ['Client: ' + (c.name || '-') + (Auth.cred ? ' <' + Auth.cred.email + '>' : ''), 'Plan: ' + (c.plan || '-'), 'Page: ' + p,
      'Extension: ' + (function () { try { return chrome.runtime.getManifest().version; } catch (e) { return '?'; } })(),
      'Connection: ' + (S.locked ? 'locked' : S.stale ? 'offline' : 'online') + (S.lastError ? ' | last error: ' + S.lastError : ''),
      'Agents running: ' + arr(d.agents).filter(function (a) { return a.running; }).length + ' | Live: ' + ((d.counts || {}).live || 0) + ' | Failed: ' + ((d.counts || {}).failed || 0),
      'Time: ' + new Date().toISOString().substring(0, 16).replace('T', ' ') + ' UTC'].join('\n');
  }
  VIEWS.help = function () {
    var cat = h('select', { 'aria-label': 'What is the problem?' }), msg = h('textarea', { rows: 4, placeholder: 'Describe the problem in a few words (optional)' });
    ['The agent does not start', 'The agent does not stop', 'My websites were not added', 'A backlink is missing or wrong', 'Login or key problem', 'My plan / upgrade', 'Something else'].forEach(function (t) { cat.appendChild(h('option', { text: t })); });
    var wa = h('a', { class: 'btn green', target: '_blank', rel: 'noopener noreferrer', style: 'display:block;text-align:center;text-decoration:none', text: 'Contact the owner on WhatsApp' });
    function link() {
      var text = 'Hello, I am a Jeeni 2 client and need help.\nProblem: ' + cat.value + (msg.value.trim() ? '\n' + msg.value.trim() : '') + '\n\n' + diagnostics();
      wa.href = 'https://wa.me/' + BAP_CONFIG.WHATSAPP + '?text=' + encodeURIComponent(text.substring(0, 1500));
    }
    cat.onchange = link; msg.oninput = link; link();
    var copy = h('button', { class: 'btn ghost', style: 'width:100%;margin-top:8px', text: 'Copy my details (to paste anywhere)' });
    copy.onclick = function () { navigator.clipboard.writeText(diagnostics()).then(function () { toast('Details copied', 'ok'); }, function () { toast('Could not copy', 'err'); }); };
    var stop = h('button', { class: 'btn red', style: 'width:100%', text: 'STOP all my agents now' });
    stop.onclick = stopNow;
    var el = h('div', null,
      h('div', { class: 'box' }, h('h2', { text: 'Need help?' }),
        h('p', { class: 'note', text: 'Tell the owner what went wrong. Your name, plan, page and the last error are added to the message automatically, so you do not have to explain everything.' }),
        h('label', { text: 'What is the problem?' }), cat, h('label', { text: 'Details' }), msg, h('div', { style: 'height:8px' }), wa, copy),
      h('div', { class: 'box' }, h('h2', { text: 'Quick fixes' }),
        h('ul', { class: 'faq' },
          h('li', { text: 'Agent will not start: check that "My Pages" shows a green tick, you added an AI key, and you added websites in Backlink Sites.' }),
          h('li', { text: 'It says offline: the agent PC or its connection may be off. Wait a minute, or tell the owner.' }),
          h('li', { text: 'To stop work at once, press the red STOP button at the top (or here). Press Start in Backlink Sites to run again.' })),
        stop));
    return { el: el, update: link };
  };

  VIEWS.run = function () {
    var ps = projectSelect(function () { upd(); });
    var limit = h('input', { type: 'number', min: 1, value: 3, 'aria-label': 'Sites in this run' });
    var method = h('select', { 'aria-label': 'Backlink type' });
    var dry = h('input', { type: 'checkbox', checked: true });
    var pageurl = h('p', { class: 'note' }), paused = h('p', { class: 'note' }), result = h('p', { class: 'note' });
    var bStart = h('button', { class: 'btn green', text: 'Start' }), bPause = h('button', { class: 'btn amber', text: 'Pause' }), bResume = h('button', { class: 'btn blue', text: 'Resume' });
    var bAll = h('button', { class: 'btn red', style: 'width:100%;margin-top:8px', text: 'STOP all my agents now' });
    var projList = h('ul', { class: 'list' });

    function act(btn, fn, okText) {
      btn.disabled = true; toast('Sending...');
      fn().then(function (r) {
        toast(r.ok ? okText(r) : r.error, r.ok ? 'ok' : 'err');
        result.textContent = r.ok ? okText(r) : r.error;
        refresh();
      });
    }
    bStart.onclick = function () {
      if (!S.project) return;
      var n = Math.max(1, parseInt(limit.value, 10) || 1), mx = client().max_run_limit;
      if (mx && n > mx) { n = mx; limit.value = mx; toast('Your plan allows up to ' + mx + ' sites per run. Using ' + mx + '.'); }
      var lines = [S.project + ' | ' + (dry.checked ? 'TEST MODE (no real submissions)' : 'LIVE (real submissions)') + ' | ' + n + ' site(s)'];
      if (!dry.checked && !confirm('Start a LIVE run?\n\n' + lines[0])) return;
      act(bStart, function () { return API.startSmart(S.project, dry.checked, n, method.value); },
        function (r) { return 'The agent accepted the Start command.' + (r.data && r.data.note ? ' ' + Notes.en(r.data.note) : ''); });
    };
    bPause.onclick = function () { act(bPause, function () { return API.website(S.project, 'pause'); }, function () { return 'This website is paused.'; }); };
    bResume.onclick = function () { act(bResume, function () { return API.website(S.project, 'resume'); }, function () { return 'This website is resumed.'; }); };
    bAll.onclick = function () {
      stopNow();                                       // no question asked: a stop must be instant (it never affects other clients)
    };

    function upd() {
      var d = D(), c = client();
      ps.sync();
      var ml = methodList();
      if (JSON.stringify(ml) !== method.dataset.list) { method.dataset.list = JSON.stringify(ml); fillSelect(method, ml, methodLabel, method.value || 'auto'); if (ml.indexOf(method.value) < 0) method.value = ml[0]; }
      // No live permission: test mode is forced (the Bridge enforces this as well).
      var locked = !c.live_allowed;
      if (locked) dry.checked = true;
      dry.disabled = locked;
      if (c.max_run_limit) limit.max = c.max_run_limit;
      var u = d.pages ? d.pages[S.project] : '';
      pageurl.textContent = u ? 'Backlinks are built for: ' + u : '';
      var isPaused = arr(d.agents).some(function (a) { return a.project === S.project && a.website_paused; });
      paused.textContent = isPaused ? 'This website is paused' : '';
      var off = !S.project || S.stale || S.locked;
      [bStart, bPause, bResume, bAll].forEach(function (b) { b.disabled = off; });
      clear(projList);
      if (!arr(d.projects).length) projList.appendChild(h('li', { text: 'No projects' }));
      arr(d.projects).forEach(function (name) {
        var mine = arr(d.agents).filter(function (a) { return a.project === name; });
        var run = mine.reduce(function (s, a) { return s + (a.running || 0); }, 0), q = mine.reduce(function (s, a) { return s + (a.queued || 0); }, 0);
        var li = h('li', { class: 'pick' + (name === S.project ? ' on' : '') }, h('b', { text: name }),
          h('div', { class: 'note', text: 'running ' + run + ', queued ' + q + (mine.some(function (a) { return a.website_paused; }) ? ' | paused' : '') }));
        li.onclick = function () { setProject(name); upd(); };
        projList.appendChild(li);
      });
    }
    var el = h('div', null,
      h('div', { class: 'box' }, h('h2', { text: 'Run Campaign' }),
        h('label', { text: 'Website / project' }), ps.el,
        pageurl,
        h('div', { class: 'row' }, h('div', null, h('label', { text: 'Sites in this run' }), limit), h('div', null, h('label', { text: 'Backlink type' }), method)),
        h('label', { class: 'chk' }, dry, 'Test mode (dry run)'),
        paused,
        h('div', { class: 'three' }, bStart, bPause, bResume), bAll, result),
      h('div', { class: 'box' }, h('h2', { text: 'Websites & Projects' }), h('p', { class: 'note', text: 'Tap a project to select it, then press Start above.' }), projList));
    return { el: el, update: upd };
  };

  VIEWS.agents = function () {
    var ag = h('ul', { class: 'list' }), jb = h('ul', { class: 'list' });
    return {
      el: h('div', null, h('div', { class: 'box' }, h('h2', { text: 'Agents' }), ag), h('div', { class: 'box' }, h('h2', { text: 'Browser Windows' }), jb)),
      update: function () {
        var d = D();
        simpleList(ag, arr(d.agents).map(function (a) { return a.name + ' | ' + (a.project || '-') + ' | ' + (a.state || '-') + ' | running ' + (a.running || 0) + ', queued ' + (a.queued || 0); }), 'No agents');
        simpleList(jb, arr(d.jobs).map(jobLine), 'No browser window is running');
      }
    };
  };

  // Backlink Sites: the client's workspace (tabs per backlink type of the plan, add sites, live links, remove). See sites.js.
  VIEWS.sites = function () { return Sites.create({ S: S, arr: arr, D: D, client: client, projectSelect: projectSelect, refresh: refresh }); };

  VIEWS.live = function () {
    var ps = projectSelect(function () { load(); });
    var pct = h('span', { text: '-' }), donut = h('div', { class: 'donut' }, pct), prog = h('p', { class: 'note', text: '-' });
    var jobs = h('ul', { class: 'list' }), out = h('div'), counts = h('p', { class: 'note' }), busy = false;
    function load() {
      if (!S.project || busy) return;
      busy = true; var proj = S.project;
      API.sitesList(proj).then(function (r) {
        busy = false;
        if (proj !== S.project || !r.ok) return;
        var rows = arr(r.data.rows), c = countStatuses(rows);
        counts.textContent = 'Completed ' + c.done + ' | Failed ' + c.failed + ' | Pending ' + c.pending;
        clear(out).appendChild(sitesTable(rows));
      });
    }
    return {
      el: h('div', null,
        h('div', { class: 'box' }, h('h2', { text: 'Live Progress' }), h('div', { class: 'live' }, donut, prog), jobs),
        h('div', { class: 'box' }, h('h2', { text: 'Status by website' }), ps.el, counts, out)),
      update: function () {
        var p = D().progress || {}, v = p.total ? Math.round(p.finished / p.total * 100) : 0;
        donut.style.background = p.total ? 'conic-gradient(#7c3aed, #db2777 ' + v + '%, var(--line) 0)' : '';
        pct.textContent = p.total ? v + '%' : '-';
        prog.textContent = p.total ? p.finished + ' / ' + p.total + ' (' + v + '%)' : 'No task is running';
        simpleList(jobs, arr(D().jobs).map(jobLine), 'No browser window is running');
        ps.sync();
      },
      open: function () { load(); },
      poll: function () { load(); }
    };
  };

  VIEWS.results = function () {
    var PAGE = 25, page = 0, all = [], shown = [], lastLive = null;
    var body = h('tbody'), note = h('p', { class: 'note' }), pager = h('div', { class: 'pager' });
    var filter = h('input', { type: 'search', placeholder: 'Filter by site, link, type or page' });
    var method = h('select', { 'aria-label': 'Backlink type' }), from = h('input', { type: 'date', 'aria-label': 'From date' }), to = h('input', { type: 'date', 'aria-label': 'To date' });

    function apply(resetPage) {
      if (resetPage) page = 0;
      var q = filter.value.trim().toLowerCase(), m = method.value;
      var f = from.value ? new Date(from.value + 'T00:00:00') : null, t = to.value ? new Date(to.value + 'T23:59:59') : null;
      shown = all.filter(function (l) {
        if (q && (String(l.site) + ' ' + l.backlink_url + ' ' + l.method + ' ' + l.project).toLowerCase().indexOf(q) < 0) return false;
        if (m && String(l.method || '') !== m) return false;
        if (f || t) { var d = Charts.parseDate(l.date); if (!d || (f && d < f) || (t && d > t)) return false; }
        return true;
      }).reverse();                                              // newest first
      draw();
    }
    function draw() {
      var pages = Math.max(1, Math.ceil(shown.length / PAGE));
      if (page >= pages) page = pages - 1;
      clear(body);
      if (!shown.length) body.appendChild(h('tr', null, h('td', { colspan: 4, class: 'muted', text: all.length ? 'No match' : 'No live links yet' })));
      shown.slice(page * PAGE, page * PAGE + PAGE).forEach(function (l) {
        var u = safeUrl(l.backlink_url), cp = null;
        if (u) cp = h('button', { class: 'mini', text: 'Copy', title: 'Copy link', onclick: function () {
          navigator.clipboard.writeText(l.backlink_url).then(function () { toast('Link copied', 'ok'); }, function () { toast('Could not copy', 'err'); });
        } });
        body.appendChild(h('tr', null, h('td', { text: l.date || '' }), h('td', { text: l.site || '' }),
          h('td', null, u ? h('a', { href: u, target: '_blank', rel: 'noopener noreferrer', text: l.backlink_url }) : (l.backlink_url || ''), cp),
          h('td', { text: (l.method || '') + (l.project ? ' | ' + l.project : '') })));
      });
      note.textContent = shown.length === all.length ? all.length + ' live link(s)' : shown.length + ' of ' + all.length + ' live link(s)';
      clear(pager);
      if (pages > 1) {
        pager.appendChild(h('button', { class: 'mini', text: 'Prev', disabled: page === 0, onclick: function () { page--; draw(); } }));
        pager.appendChild(h('span', { class: 'note', text: 'Page ' + (page + 1) + ' / ' + pages }));
        pager.appendChild(h('button', { class: 'mini', text: 'Next', disabled: page >= pages - 1, onclick: function () { page++; draw(); } }));
      }
    }
    function load() {
      API.links().then(function (r) {
        if (!r.ok) { note.textContent = r.error; return; }
        all = arr(r.data.links);
        var seen = {}; all.forEach(function (l) { if (l.method) seen[l.method] = 1; });
        var list = [''].concat(Object.keys(seen).sort());
        fillSelect(method, list, function (v) { return v ? methodLabel(v) : 'All types'; }, method.value);
        apply(false);
      });
    }
    function exportCsv() {
      if (!shown.length) { toast('Nothing to export', 'err'); return; }
      Charts.downloadCsv('backlinks-' + Charts.dayKey(new Date()) + '.csv', ['Date', 'Website', 'Live link', 'Type', 'Page'],
        shown.map(function (l) { return [l.date, l.site, l.backlink_url, l.method, l.project]; }));
      toast(shown.length + ' link(s) exported', 'ok');
    }
    filter.addEventListener('input', function () { apply(true); });
    [method, from, to].forEach(function (n) { n.addEventListener('change', function () { apply(true); }); });
    var recent = h('ul', { class: 'list' });
    return {
      el: h('div', null,
        h('div', { class: 'box' }, h('h2', { text: 'Backlink Results' }), filter,
          h('div', { class: 'row3' }, h('div', null, h('label', { text: 'Type' }), method), h('div', null, h('label', { text: 'From' }), from), h('div', null, h('label', { text: 'To' }), to)),
          note,
          h('table', null, h('thead', null, h('tr', null, h('th', { text: 'Date' }), h('th', { text: 'Website' }), h('th', { text: 'Live link' }), h('th', { text: 'Type / page' }))), body),
          pager,
          h('div', { class: 'row', style: 'margin-top:8px' }, h('button', { class: 'btn ghost', onclick: load, text: 'Refresh' }), h('button', { class: 'btn blue', onclick: exportCsv, text: 'Export CSV' }))),
        h('div', { class: 'box' }, h('h2', { text: 'Latest attempts' }), recent)),
      update: function () {
        var rec = arr(D().recent);
        clear(recent);
        if (!rec.length) recent.appendChild(h('li', { text: 'No results yet' }));
        rec.forEach(function (r) { recent.appendChild(h('li', null, r.site + ' ', h('span', { class: statusClass(r.status), text: r.status || '-' }), ' ' + (r.date || ''))); });
        var live = (D().counts || {}).live || 0;
        if (lastLive !== null && live !== lastLive) load();     // a new live link appeared
        lastLive = live;
      },
      open: function () { load(); }
    };
  };

  // Captcha / questions / approvals. Rebuilt only when the set changes, so typed text is not lost.
  VIEWS.appr = function () {
    var root = h('div'), key = '';
    function fieldList(n) {
      var out = [];
      arr(n.fields).forEach(function (f) {
        var k, label, secret = false;
        if (typeof f === 'string') { k = f; label = f; } else { k = f.key || f.name || f.id || f.field || f.label || ''; label = f.label || f.prompt || k; secret = !!(f.secret || f.password) || f.type === 'password'; }
        if (!k) return;
        if (/pass/i.test(k + ' ' + label)) secret = true;
        out.push({ key: k, label: label, secret: secret });
      });
      return out;
    }
    function send(btn, fn, okText) { btn.disabled = true; toast('Sending...'); fn().then(function (r) { toast(r.ok ? okText : r.error, r.ok ? 'ok' : 'err'); key = ''; if (!r.ok) btn.disabled = false; refresh(); }); }
    function build() {
      var d = D(), w = arr(d.waiting), n = arr(d.needs), a = arr(d.approvals);
      var nk = JSON.stringify([w.map(function (x) { return x.id + x.reason; }), n.map(function (x) { return x.id + x.q; }), a.map(function (x) { return x.job + ':' + x.id; })]);
      if (nk === key) return;
      key = nk; clear(root);
      if (!w.length && !n.length && !a.length) { root.appendChild(h('div', { class: 'box' }, h('h2', { text: 'Help / Approvals' }), h('p', { class: 'note', text: 'Nothing needs your help right now.' }))); return; }
      if (w.length) {
        var bw = h('div', { class: 'box' }, h('h2', { text: 'Captcha / help needed (' + w.length + ')' }), h('p', { class: 'note', text: 'Solve it yourself in the Chrome window on the agent PC, then press "Done".' }));
        w.forEach(function (x) {
          var b = h('button', { class: 'btn green', style: 'margin-top:6px', text: 'Done, continue' });
          b.onclick = function () { send(b, function () { return API.cont(x.id); }, 'Agent notified'); };
          bw.appendChild(h('div', { class: 'appr' }, h('b', { text: x.reason || x.id }), h('div', { class: 'note', text: 'Window: ' + x.id }), b));
        });
        root.appendChild(bw);
      }
      if (n.length) {
        var bn = h('div', { class: 'box' }, h('h2', { text: 'The agent has a question for you (' + n.length + ')' }));
        n.forEach(function (x) {
          var card = h('div', { class: 'appr' }, h('b', { text: (x.domain ? x.domain + ': ' : '') + needText(x) })), inputs = [];
          var fs = fieldList(x); if (!fs.length) fs = [{ key: 'answer', label: 'Answer', secret: false }];
          fs.forEach(function (f) { var i = h('input', { type: f.secret ? 'password' : 'text', autocomplete: 'off' }); card.appendChild(h('label', { text: f.label })); card.appendChild(i); inputs.push([f.key, i]); });
          var b = h('button', { class: 'btn green', style: 'margin-top:8px', text: 'Send answer' });
          b.onclick = function () {
            var values = {}, any = false;
            inputs.forEach(function (p) { values[p[0]] = p[1].value; if (p[1].value) any = true; });
            if (!any) { toast('Type your answer first', 'err'); return; }
            send(b, function () { return API.answer(x.id, values); }, 'Answer sent');
            inputs.forEach(function (p) { p[1].value = ''; });
          };
          card.appendChild(b); bn.appendChild(card);
        });
        root.appendChild(bn);
      }
      if (a.length) {
        var ba = h('div', { class: 'box' }, h('h2', { text: 'Approvals and answers (' + a.length + ')' }));
        a.forEach(function (x) {
          var card = h('div', { class: 'appr' }, h('b', { text: x.reason || 'Sensitive action' }));
          [['Site', x.site], ['Action', x.action], ['What', x.target], ['Page', x.url]].forEach(function (r) { if (r[1]) card.appendChild(h('div', { text: r[0] + ': ' + r[1] })); });
          var draft = null;
          if (x.draft !== null && x.draft !== undefined) { draft = h('textarea', { rows: 5 }); draft.value = x.draft; card.appendChild(draft); }
          var yes = h('button', { class: 'btn green', text: draft ? 'Send answer' : 'Approve' }), no = h('button', { class: 'btn red', text: 'Reject' });
          [[yes, true], [no, false]].forEach(function (p) {
            p[0].onclick = function () { yes.disabled = no.disabled = true; send(p[0], function () { return API.approve(x.job, x.id, p[1], draft ? draft.value : ''); }, (p[1] ? 'Approved' : 'Rejected')); };
          });
          card.appendChild(h('div', { class: 'row', style: 'margin-top:8px' }, yes, no)); ba.appendChild(card);
        });
        root.appendChild(ba);
      }
    }
    return { el: root, update: build };
  };

  VIEWS.ai = function () { return Pages.aiView(); };
  VIEWS.pages = function () { return Pages.pagesView(); };

  VIEWS.set = function () {
    var info = h('div');
    var wa = h('a', { class: 'btn ghost', target: '_blank', rel: 'noopener noreferrer', text: 'Help / upgrade on WhatsApp' });
    var nChk = h('input', { type: 'checkbox', checked: true });
    try { chrome.storage.local.get('notify').then(function (r) { nChk.checked = r.notify !== false; }); } catch (e) { /* ignore */ }
    nChk.onchange = function () { try { chrome.storage.local.set({ notify: nChk.checked }); } catch (e) { /* ignore */ } };
    var sheetBox = h('div', { class: 'box' });
    function drawSheet() {
      clear(sheetBox).appendChild(h('h2', { text: 'Optional: Google Sheet backup' }));
      if (!SheetSync.configured()) { sheetBox.hidden = true; return; }      // optional extra: the workspace in this panel does not need it
      SheetSync.get().then(function (st) {
        var msg = h('p', { class: 'note' });
        if (!st || !st.id) {
          sheetBox.appendChild(h('p', { class: 'note', text: 'One click creates a new Google Sheet in YOUR Google Drive. Your pages get their own tabs, you type websites in column A, and Status, Notes and Live Links fill in by themselves. Only the file Jeeni 2 creates is visible to the extension, nothing else in your Drive.' }));
          var b = h('button', { class: 'btn green', style: 'width:100%', text: 'Create my Google Sheet' });
          b.onclick = function () {
            b.disabled = true; msg.textContent = 'Opening Google sign-in...';
            SheetSync.connect().then(function (r) {
              b.disabled = false;
              if (!r.ok) { msg.textContent = r.error || 'Could not create the Sheet'; toast(msg.textContent, 'err'); return; }
              toast('Your Google Sheet is ready', 'ok');
              if (r.url) { try { chrome.tabs.create({ url: r.url }); } catch (e) { window.open(r.url, '_blank'); } }
              drawSheet();
            });
          };
          sheetBox.appendChild(b); sheetBox.appendChild(msg);
          return;
        }
        var u = safeUrl(st.url);
        sheetBox.appendChild(h('p', { class: 'note', text: st.msg || 'Connected.' }));
        var row = h('div', { class: 'row' });
        if (u) row.appendChild(h('a', { class: 'btn green', href: u, target: '_blank', rel: 'noopener noreferrer', text: 'Open Sheet' }));
        var sy = h('button', { class: 'btn blue', text: 'Sync now' });
        sy.onclick = function () {
          sy.disabled = true; msg.textContent = 'Syncing...';
          SheetSync.run(true).then(function (r) { sy.disabled = false; toast(r.ok ? (r.skipped ? 'A sync is already running' : 'Sheet synced') : r.error, r.ok ? 'ok' : 'err'); drawSheet(); });
        };
        row.appendChild(sy);
        sheetBox.appendChild(row);
        sheetBox.appendChild(h('p', { class: 'note', text: 'Auto-sync every ' + (BAP_CONFIG.SHEET_SYNC_MIN || 2) + ' minutes while Chrome is open: websites you type go to the agent, status and live links come back.' }));
        var dc = h('button', { class: 'btn ghost', style: 'width:100%', text: 'Disconnect (the file stays in your Drive)' });
        dc.onclick = function () { SheetSync.disconnect().then(drawSheet); };
        sheetBox.appendChild(dc); sheetBox.appendChild(msg);
      });
    }
    drawSheet();
    var ver = '1.4.3'; try { ver = chrome.runtime.getManifest().version; } catch (e) { /* ignore */ }
    return {
      el: h('div', null,
        h('div', { class: 'box' }, h('h2', { text: 'Account' }), info),
        sheetBox,
        h('div', { class: 'box' }, h('h2', { text: 'Notifications' }),
          h('label', { class: 'chk' }, nChk, 'Alert me when the agent needs me (captcha, question, approval)'),
          h('p', { class: 'note', text: 'The toolbar icon shows a red number and Chrome shows a desktop notification, even when this panel is closed. The agent is checked once a minute while you are logged in.' }),
          h('p', { class: 'note', text: 'Tip: right-click any page or link and choose "Add to Jeeni 2" to add it to the selected project.' })),
        h('div', { class: 'box' }, h('h2', { text: 'Session' }),
          h('p', { class: 'note', text: 'Logged in as ' + (Auth.cred ? Auth.cred.email : '') + '. The secret key is kept only in this browser and is checked by the server on every request.' }),
          h('button', { class: 'btn red', style: 'width:100%', onclick: function () { logout(); }, text: 'Log out' }),
          wa,
          h('p', { class: 'note', text: 'Version ' + ver }))),
      update: function () {
        var c = client();
        clear(info); info.appendChild(h('b', { text: (c.name || '') + ' (' + (c.plan || '') + ')' }));
        planLines().forEach(function (l) { info.appendChild(h('div', { text: l })); });
        wa.href = 'https://wa.me/' + BAP_CONFIG.WHATSAPP + '?text=' + encodeURIComponent('Hello, I am a Jeeni 2 client.\nName: ' + (c.name || '') + '\nPlan: ' + (c.plan || '') + '\nI need help / a plan upgrade.');
      }
    };
  };

  window.BAPApp = { refresh: refresh, data: D, client: client, state: S, go: go, setProject: setProject };
  init();
})();
