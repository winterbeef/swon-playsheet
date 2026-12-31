// How the sheet is dressed. Each person picks their own, and the choice stays in their browser.
// Every look but Classic is a folder in themes/, whose style.css loads on top of the usual one.
import { local } from './local.js';
import fieldTerminal from '../themes/field-terminal/look.js';

export const LOOKS = {
  classic: { name: 'Classic', width: 430, height: 760 }, // the panel size in manifest.json
  'field-terminal': fieldTerminal,
};
export const lookKey = () => { const k = local.get('look'); return Object.hasOwn(LOOKS, k) ? k : 'classic'; };

// Owlbear opens the panel at Classic's size, so any other look asks for its own.
export async function fitPanel({ action }, k = lookKey()) {
  await Promise.all([action.setWidth(LOOKS[k].width), action.setHeight(LOOKS[k].height)]);
}

let link = null, latest = 0;
// Swaps the styles once the new ones have arrived, so the sheet is never seen half dressed.
export async function wear(k) {
  const turn = ++latest;
  let next = null;
  if (k !== 'classic') {
    next = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: `./themes/${k}/style.css` });
    try { await new Promise((ok, no) => { next.onload = ok; next.onerror = no; document.head.append(next); }); }
    catch { next.remove(); throw new Error(`The ${LOOKS[k].name} look did not load. Check your connection and try again.`); }
  }
  if (turn !== latest) { next?.remove(); return false; }
  link?.remove(); link = next;
  return true;
}
