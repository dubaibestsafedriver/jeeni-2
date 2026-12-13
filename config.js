// The only place to change addresses. This file holds NO secrets: the client's email and key are typed by the client at login.
//
// BRIDGE_URL   : fallback address of the Bridge (used when no remote config is set, or while it cannot be reached).
// CONFIG_URL   : OPTIONAL link to a small signed file (config.json, made with tools/make-config.js). When it is set, the
//                extension reads the CURRENT Bridge address from it, so a changed ngrok address never needs an extension update.
//                Leave it '' to keep using BRIDGE_URL only.
// CONFIG_PUBLIC_KEY : public half of the owner's signing key. The extension accepts a remote address ONLY if the file is
//                signed with the matching private key (which only the owner has). A hacked file host cannot redirect clients.
var BAP_CONFIG = {
  BRIDGE_URL: 'https://uneasily-refurnish-vowed.ngrok-free.dev',
  CONFIG_URL: '',
  CONFIG_PUBLIC_KEY: {"kty":"EC","x":"bx7nHY0qc2TJpXOkro2KCXrJS9O10DiFzGWnhmPiGP0","y":"MyrOBnuEt9u5aRRR5KnGe1wOEEqLa6bBej9ptlfLw84","crv":"P-256"},
  CONFIG_TTL_MS: 600000,
  POLL_MS: 10000,
  TIMEOUT_MS: 25000,
  SHEET_SYNC_MIN: 2,
  WHATSAPP: '923037554732'
};
