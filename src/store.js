// Where characters live: the Owlbear room when embedded in one, else this browser.
import OBR from '@owlbear-rodeo/sdk';
import { deflateSync, inflateSync, strToU8, strFromU8 } from 'fflate';
import { sheetOf, val, info } from './rules.js';

export const ID = 'com.illuminoid.swn-play-sheet';
const CHAR = ID + '/char/', LINK = ID + '/character', ROLL = ID + '/roll';
const BUBBLES = 'com.owlbear-rodeo-bubbles-extension/metadata'; // Stat Bubbles reads HP and AC from here
// Both trackers list any image token carrying { count, active } here, and ignore each other's key.
const TRACKERS = [
  ['rodeo.owlbear.initiative-tracker/metadata', {}], // Owlbear's Initiative Tracker
  ['com.pretty-initiative/metadata', { group: 0 }], // Pretty Sordid; group 0 is the players' side
];
const ROOM_LIMIT = 16000; // bytes for a whole room, shared with every other extension

const b64 = (u) => { let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
const un64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export const pack = (ch) => b64(deflateSync(strToU8(JSON.stringify(ch)), { level: 9 }));
export const unpack = (s) => JSON.parse(strFromU8(inflateSync(un64(s))));

export const local = {
  get(k, d) { try { const v = localStorage.getItem('swn-play/' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('swn-play/' + k, JSON.stringify(v)); return true; } catch { return false; } },
};

export const inRoom = OBR.isAvailable;

export function localStore() {
  const chars = local.get('chars', {});
  return {
    kind: 'browser', role: 'SOLO', player: '',
    keys: { log: 'log', mine: 'mine/solo' },
    load: async () => chars,
    save(ch) { chars[ch.id] = ch; if (!local.set('chars', chars)) throw new Error('This browser is not keeping data. Use Back up before you close the page.'); },
    remove(id) { delete chars[id]; local.set('chars', chars); },
    roll() {}, onChars() {}, onRoll() {}, onRole() {},
  };
}

export async function roomStore() {
  await new Promise((r) => OBR.onReady(r));
  const [role, player] = await Promise.all([OBR.player.getRole(), OBR.player.getName()]);
  const pending = new Map(), sent = new Map(), cache = new Map();
  let timer, onError = () => {}, flushing = Promise.resolve();
  const read = (meta) => {
    const out = {};
    for (const [k, v] of Object.entries(meta)) {
      if (!k.startsWith(CHAR) || typeof v !== 'string') continue;
      const id = k.slice(CHAR.length);
      if (cache.get(id)?.raw !== v) try { cache.set(id, { raw: v, ch: unpack(v) }); } catch { continue; }
      out[id] = cache.get(id).ch;
    }
    return out;
  };
  const flush = () => (flushing = flushing.then(async () => {
    if (!pending.size) return;
    const update = {}, batch = new Map(pending);
    for (const [id, ch] of batch) update[CHAR + id] = ch ? pack(ch) : undefined;
    try {
      const next = { ...(await OBR.room.getMetadata()), ...update };
      if (strToU8(JSON.stringify(next)).length > ROOM_LIMIT) throw new Error('This Owlbear room is out of storage, so the change was not shared. Remove a character you no longer play, or clear another extension\u2019s data.');
      await OBR.room.setMetadata(update);
      // Only now is it saved. Anything changed meanwhile stays pending for the next flush.
      for (const [id, ch] of batch) { if (ch) sent.set(id, update[CHAR + id]); if (pending.get(id) === ch) pending.delete(id); }
      for (const [, ch] of batch) if (ch) tokens(ch).catch(() => {});
    } catch (e) { onError(e?.message || e?.error?.message || 'Owlbear did not accept the change. It is kept here and sent again with your next change.'); }
  }));
  // Copies hit points and AC onto any token linked to this character.
  const tokens = async (ch) => {
    if (!(await OBR.scene.isReady())) return;
    const linked = await OBR.scene.items.getItems((i) => i.metadata[LINK] === ch.id);
    if (linked.length) await OBR.scene.items.updateItems(linked, (list) => list.forEach((i) => { i.metadata[BUBBLES] = bubble(i, ch); }));
  };
  const bubble = (i, ch) => { const s = sheetOf(ch); return { ...(i.metadata[BUBBLES] || {}), health: val(s, 'hp.current'), 'max health': val(s, 'hp.max'), 'armor class': val(s, 'ac.advanced') }; };
  return {
    kind: 'room', role, player,
    // The roll history and last-opened character stay in this browser, apart for each room.
    keys: { log: 'log/' + OBR.room.id, mine: 'mine/' + OBR.room.id },
    load: async () => read(await OBR.room.getMetadata()),
    save(ch) { pending.set(ch.id, ch); clearTimeout(timer); timer = setTimeout(flush, 350); },
    remove(id) { pending.set(id, null); clearTimeout(timer); flush(); },
    flush: () => { clearTimeout(timer); return flush(); },
    onError(f) { onError = f; },
    onChars(f) {
      OBR.room.onMetadataChange((m) => {
        const chars = read(m);
        for (const [id, ch] of pending) { if (ch) chars[id] = ch; else delete chars[id]; }
        f(chars);
      });
    },
    onRole(f) { OBR.player.onChange((p) => f(p.role)); },
    roll(r) { OBR.broadcast.sendMessage(ROLL, r, { destination: 'ALL' }).catch(() => {}); },
    onRoll(f) { OBR.broadcast.onMessage(ROLL, (e) => f(e.data)); },
    // Puts a roll on this character's linked tokens. Returns how many, or null with no scene open.
    async initiative(id, total) {
      if (!(await OBR.scene.isReady())) return null;
      const linked = await OBR.scene.items.getItems((i) => i.type === 'IMAGE' && i.metadata[LINK] === id);
      // Whose turn it is belongs to the tracker, so a token already in the order keeps its place there.
      if (linked.length) await OBR.scene.items.updateItems(linked, (list) => list.forEach((i) => {
        for (const [key, first] of TRACKERS) i.metadata[key] = { active: false, ...first, ...(i.metadata[key] || {}), count: String(total) };
      }));
      return linked.length;
    },
    async link(ch) {
      const picked = await OBR.player.getSelection();
      if (!picked?.length) throw new Error('Select a token on the map first, then press Link token.');
      const found = await OBR.scene.items.getItems(picked);
      await OBR.scene.items.updateItems(found, (list) => list.forEach((i) => { i.metadata[LINK] = ch.id; i.metadata[BUBBLES] = bubble(i, ch); }));
      return found.length;
    },
  };
}
export const displayName = (ch) => info(ch).name || 'Unnamed';
