// Runs for everyone in the room, so rolls show up even with the sheet closed.
import OBR from '@owlbear-rodeo/sdk';
import { lookKey, fitPanel } from './looks.js';
const ROLL = 'com.illuminoid.swn-play-sheet/roll';
OBR.onReady(() => {
  // Sized before it is first opened, so the panel does not jump.
  if (lookKey() !== 'classic') fitPanel(OBR).catch(() => {});
  OBR.broadcast.onMessage(ROLL, ({ data: r }) => {
    if (!r || typeof r.who !== 'string') return;
    const s = (x) => String(x ?? '').slice(0, 160);
    OBR.notification.show(`${s(r.who)}: ${s(r.title)} ${s(r.total)}${r.extra ? ' \u00b7 ' + s(r.extra) : ''}`, 'DEFAULT').catch(() => {});
  });
});
