// Session handling. The Bridge checks email + key on EVERY request; this file only remembers what the client typed.
// "Remember" ON  -> chrome.storage.local  (kept after the browser closes)
// "Remember" OFF -> chrome.storage.session (kept in memory only, cleared when the browser closes)
// Note: neither is an encrypted vault. The real protection is the Bridge key + email check on the server.
var Auth = {
  cred: null,
  async load() {
    try {
      var s = await chrome.storage.session.get('cred');
      if (s.cred && s.cred.key) { this.cred = s.cred; return this.cred; }
      var l = await chrome.storage.local.get('cred');
      if (l.cred && l.cred.key) { this.cred = l.cred; return this.cred; }
    } catch (e) { /* storage unavailable */ }
    this.cred = null;
    return null;
  },
  async save(email, key, remember) {
    await this.clear();
    this.cred = { email: email, key: key };
    try { await (remember ? chrome.storage.local : chrome.storage.session).set({ cred: this.cred }); } catch (e) { /* keep in memory only */ }
  },
  // Leftovers that belong to ONE client (page names, selected page, notification memory). Removed on every logout / login,
  // so the next client on the same browser never sees the previous client's pages (not even in the right-click menu).
  async wipeAccountData() {
    try {
      await chrome.storage.local.remove(['projects', 'project']);
      await chrome.storage.session.remove(['seen', 'sheetBusy']);
    } catch (e) { /* ignore */ }
  },
  // Storage key for data that is kept per client (hidden/removed sites): the client's email is part of the key.
  scoped(name) { return name + ':' + String((this.cred && this.cred.email) || '').toLowerCase(); },
  async clear() {
    this.cred = null;
    try { await chrome.storage.session.remove('cred'); await chrome.storage.local.remove('cred'); } catch (e) { /* ignore */ }
    await this.wipeAccountData();
  },
  cleanEmail(v) { return String(v || '').replace(/[\s​-‍﻿]/g, '').toLowerCase(); },
  cleanKey(v) { return String(v || '').replace(/[\s​-‍﻿]/g, ''); },
  validEmail(v) { return /^[a-z0-9._%+'-]{1,64}@[a-z0-9.-]{1,190}\.[a-z]{2,24}$/.test(v); }
};
