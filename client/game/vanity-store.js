// The hot vanity shop's account, in the browser. Kept in localStorage (so solo works offline) and, when
// we're connected, kept in step with the server (which is the real keeper of it for online play).
import * as V from '../shared/vanity.js';

const KEY = 'doigo.vanity';
const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } };
let acct = V.norm(load());
let send = null, ver = 0, synced = false;
const subs = new Set();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(acct)); } catch {} };
const bump = () => { ver++; save(); for (const f of subs) try { f(acct); } catch {} };

export const vanity = {
  get: () => acct,
  version: () => ver,
  onChange(fn) { subs.add(fn); return () => subs.delete(fn); },
  /** How to reach the server (main.js hands this over once we've said hello). */
  setSender(fn) { send = fn; synced = false; },
  /** The server's copy arrived: merge it with ours, and the first time, send ours back so nothing is lost. */
  fromServer(a) {
    acct = V.merge(acct, a); bump();
    if (!synced && send) { synced = true; send({ t: 'vanitySync', account: acct }); }
  },
  unlock(cls) { const before = acct.classes.length; acct = V.unlockClass(acct, cls); if (acct.classes.length !== before) bump(); send?.({ t: 'vanityUnlock', cls }); },
  buy(id) { const r = V.buy(acct, id); if (r.error) return r.error; acct = r.a; bump(); send?.({ t: 'vanityBuy', id }); return null; },
  equip(cls, slot, id) { acct = V.equip(acct, cls, slot, id); bump(); send?.({ t: 'vanityEquip', cls, slot, id }); },
  god(opts) { acct = V.setGod(acct, opts); bump(); send?.({ t: 'vanityGod', ...opts }); },
  /** A finished solo run pays Style (online runs are paid by the server). */
  run(key, score, won) { acct = V.addRun(acct, `solo:${key}`, score, won); bump(); send?.({ t: 'vanityRun', key, score, won }); },
};
