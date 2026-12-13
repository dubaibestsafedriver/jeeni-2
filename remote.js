// Reads the CURRENT Bridge address from a signed config file (see config.js). Works in the side panel and in the background worker.
// Safety: the file is accepted only if its ECDSA P-256 signature matches BAP_CONFIG.CONFIG_PUBLIC_KEY.
var Remote = {
  cfg: null,
  _b64: function (s) {
    var bin = atob(String(s).replace(/-/g, '+').replace(/_/g, '/')), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  },
  _verify: async function (text) {
    var j = JSON.parse(text);
    if (!j || typeof j.payload !== 'string' || typeof j.sig !== 'string') throw new Error('bad config format');
    var key = await crypto.subtle.importKey('jwk', BAP_CONFIG.CONFIG_PUBLIC_KEY, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    var ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, Remote._b64(j.sig), new TextEncoder().encode(j.payload));
    if (!ok) throw new Error('bad signature');
    var p = JSON.parse(j.payload);
    if (!/^https:\/\/[A-Za-z0-9.-]+(:\d+)?$/.test(String(p.bridge_url || ''))) throw new Error('bad bridge_url');
    return p;
  },
  // force=true skips the cache (used right after a connection failure).
  load: async function (force) {
    if (!BAP_CONFIG.CONFIG_URL) return null;
    var cached = null;
    try { cached = (await chrome.storage.local.get('remote')).remote || null; } catch (e) { cached = null; }
    if (cached && cached.cfg && !Remote.cfg) Remote.cfg = cached.cfg;
    if (!force && cached && cached.cfg && Date.now() - cached.at < BAP_CONFIG.CONFIG_TTL_MS) { Remote.cfg = cached.cfg; return Remote.cfg; }
    var ctl = new AbortController(), t = setTimeout(function () { ctl.abort(); }, 8000);
    try {
      var url = BAP_CONFIG.CONFIG_URL + (BAP_CONFIG.CONFIG_URL.indexOf('?') < 0 ? '?' : '&') + 't=' + Date.now();
      var res = await fetch(url, { cache: 'no-store', signal: ctl.signal, redirect: 'follow' });
      if (!res.ok) throw new Error('http ' + res.status);
      var cfg = await Remote._verify(await res.text());
      Remote.cfg = cfg;
      try { await chrome.storage.local.set({ remote: { at: Date.now(), cfg: cfg } }); } catch (e) { /* ignore */ }
    } catch (e) {
      // keep the last good copy; never trust an unsigned file
      if (cached && cached.cfg) { Remote.cfg = cached.cfg; try { await chrome.storage.local.set({ remote: { at: Date.now() - BAP_CONFIG.CONFIG_TTL_MS + 60000, cfg: cached.cfg } }); } catch (e2) { /* ignore */ } }
    } finally { clearTimeout(t); }
    return Remote.cfg;
  },
  bridge: async function () {
    var c = await Remote.load(false);
    return String((c && c.bridge_url) || BAP_CONFIG.BRIDGE_URL).replace(/\/+$/, '');
  },
  // Message the owner wants every client to see (maintenance, update needed). '' when there is none.
  notice: function () {
    var c = Remote.cfg;
    if (!c) return '';
    try {
      var need = String(c.min_version || '').split('.').map(Number), have = chrome.runtime.getManifest().version.split('.').map(Number);
      for (var i = 0; i < 3; i++) { if ((have[i] || 0) < (need[i] || 0)) return 'A new version of Jeeni 2 is required. Please update the extension.'; if ((have[i] || 0) > (need[i] || 0)) break; }
    } catch (e) { /* ignore */ }
    return String(c.notice || '');
  }
};
