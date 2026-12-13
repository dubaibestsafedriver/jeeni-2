// Background worker (v1.3.0). Four jobs:
// 1) Toolbar icon opens the side panel.
// 2) Once a minute (only while a client is logged in) ask the Bridge if the agent needs help; show a red badge number
//    on the toolbar icon and a desktop notification when something NEW needs the client (captcha / question / approval).
// 3) Right-click menu "Add to Jeeni 2": a submenu lists the client's pages, so the site always goes into the page the client picks.
// 4) Every few minutes keep the client's own Google Sheet in sync (only after the client pressed "Connect Google Sheet").
// Nothing is sent anywhere except the Bridge address in config.js, and only with the client's own email + key.
importScripts('config.js', 'notes.js', 'remote.js', 'auth.js', 'api.js', 'sheet.js');

var ALARM = 'bap-poll';
var MENU = 'bap-add-site';
var SHEET_ALARM = 'bap-sheet';
var SUB = 'bap-add::';

function setup() {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(function () {});
  chrome.alarms.get(ALARM, function (a) {
    if (!a) chrome.alarms.create(ALARM, { periodInMinutes: 1, delayInMinutes: 0.5 });
  });
  chrome.alarms.get(SHEET_ALARM, function (a) {
    if (!a) chrome.alarms.create(SHEET_ALARM, { periodInMinutes: BAP_CONFIG.SHEET_SYNC_MIN || 2, delayInMinutes: 1 });
  });
}

/* ---------- right-click menu: one entry per page ---------- */
function shortName(p) { var s = String(p), i = s.indexOf('__'); return i >= 0 ? s.split('__').slice(1).join('__') : s; }

async function rebuildMenu() {
  var list = [];
  try { list = (await chrome.storage.local.get('projects')).projects || []; } catch (e) { list = []; }
  await new Promise(function (r) { chrome.contextMenus.removeAll(r); });
  var ctx = ['page', 'link'];
  if (list.length <= 1) {
    chrome.contextMenus.create({ id: MENU, title: list.length ? 'Add to Jeeni 2 (' + shortName(list[0]) + ')' : 'Add to Jeeni 2', contexts: ctx });
    return;
  }
  chrome.contextMenus.create({ id: MENU, title: 'Add to Jeeni 2', contexts: ctx });
  list.slice(0, 20).forEach(function (p, i) {
    chrome.contextMenus.create({ id: SUB + i, parentId: MENU, title: shortName(p), contexts: ctx });
  });
}

chrome.storage.onChanged.addListener(function (ch, area) {
  if (area === 'local' && ch.projects) rebuildMenu();
});

chrome.runtime.onInstalled.addListener(function () { setup(); rebuildMenu(); });
chrome.runtime.onStartup.addListener(function () { setup(); rebuildMenu(); });
setup();

/* ---------- badge + notifications ---------- */
function setBadge(n) {
  try {
    chrome.action.setBadgeText({ text: n > 0 ? String(n) : '' });
    chrome.action.setBadgeBackgroundColor({ color: '#dc2626' });
  } catch (e) { /* ignore */ }
}

function helpIds(d) {
  var a = function (v) { return Array.isArray(v) ? v : []; };
  return a(d.waiting).map(function (x) { return 'w:' + x.id; })
    .concat(a(d.needs).map(function (x) { return 'n:' + x.id; }))
    .concat(a(d.approvals).map(function (x) { return 'a:' + x.job + ':' + x.id; }));
}

async function rememberProjects(list) {
  if (!Array.isArray(list)) return;
  try {
    var old = (await chrome.storage.local.get('projects')).projects || [];
    if (JSON.stringify(old) !== JSON.stringify(list)) await chrome.storage.local.set({ projects: list });   // triggers rebuildMenu()
  } catch (e) { /* ignore */ }
}

async function pollOnce() {
  var cred = await Auth.load();
  if (!cred) { setBadge(0); try { await chrome.storage.session.remove('seen'); } catch (e) {} return; }
  var r = await API.summary();
  if (!r.ok) { if (r.code === 401) setBadge(0); return; }
  var d = r.data || {};
  if ((d.client || {}).plan === 'owner') { setBadge(0); return; }
  rememberProjects(d.projects);
  var ids = helpIds(d);
  setBadge(ids.length);
  var seen = [];
  try { seen = (await chrome.storage.session.get('seen')).seen || []; await chrome.storage.session.set({ seen: ids }); } catch (e) {}
  var st = await chrome.storage.local.get('notify');
  if (st.notify === false) return;
  var fresh = ids.filter(function (x) { return seen.indexOf(x) < 0; });
  if (fresh.length) {
    chrome.notifications.create('bap-help', {
      type: 'basic', iconUrl: 'icons/icon128.png', priority: 2, requireInteraction: true,
      title: 'Jeeni 2 needs you',
      message: ids.length + ' item(s) waiting (captcha, question or approval). Click to open the panel.'
    });
  }
}

chrome.alarms.onAlarm.addListener(function (a) {
  if (a.name === ALARM) pollOnce();
  if (a.name === SHEET_ALARM) syncSheetQuietly();
});

// Keeps the client's Google Sheet in sync. Silent: never opens a sign-in window (the client connects once from Settings).
async function syncSheetQuietly() {
  try {
    var cred = await Auth.load();
    if (!cred || !SheetSync.configured()) return;
    var st = await SheetSync.get();
    if (!st || !st.id) return;
    await SheetSync.run(false);
  } catch (e) { /* try again at the next alarm */ }
}

chrome.notifications.onClicked.addListener(async function (id) {
  chrome.notifications.clear(id);
  try { var w = await chrome.windows.getLastFocused(); await chrome.sidePanel.open({ windowId: w.id }); } catch (e) { /* user can click the toolbar icon */ }
});

/* ---------- right-click: add a site ---------- */
function say(text) {
  chrome.notifications.create('bap-add-' + Date.now(), { type: 'basic', iconUrl: 'icons/icon128.png', title: 'Jeeni 2', message: text });
}

chrome.contextMenus.onClicked.addListener(async function (info) {
  var id = String(info.menuItemId || '');
  if (id !== MENU && id.indexOf(SUB) !== 0) return;
  var url = info.linkUrl || info.pageUrl || '';
  if (!/^https?:\/\//i.test(url)) { say('Only http or https pages can be added.'); return; }
  var cred = await Auth.load();
  if (!cred) { say('Please log in first: click the Jeeni 2 icon in the toolbar.'); return; }
  var list = [];
  try { list = (await chrome.storage.local.get('projects')).projects || []; } catch (e) {}
  var project = '';
  if (id.indexOf(SUB) === 0) project = list[Number(id.slice(SUB.length))] || '';
  else if (list.length === 1) project = list[0];
  if (!project) {
    var s = await API.summary();                    // the menu list was not saved yet: ask the agent, but never guess between several pages
    if (s.ok && Array.isArray(s.data.projects)) { await rememberProjects(s.data.projects); if (s.data.projects.length === 1) project = s.data.projects[0]; }
  }
  if (!project) { say(list.length > 1 ? 'Right-click again and choose the page from the Jeeni 2 menu.' : 'No page found. Create one in the My Pages tab first.'); return; }
  var host = url; try { host = new URL(url).hostname; } catch (e) {}
  var r = await API.sitesSync(project, [url]);
  if (!r.ok) { say('Could not add ' + host + ': ' + r.error); return; }
  var bad = (Array.isArray(r.data.results) ? r.data.results : []).filter(function (x) { return x.status === 'invalid' || x.status === 'limit'; });
  if (bad.length) say(host + ' was not accepted: ' + Notes.en(bad[0].note || bad[0].status));
  else if (r.data.added > 0) { say(host + ' added to "' + shortName(project) + '".'); syncSheetQuietly(); }
  else say(host + ' is already in "' + shortName(project) + '".');
});
