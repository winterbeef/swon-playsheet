// Every character has a world. Its colours run the whole sheet, and its phase shows hit points:
// full planet at full HP, a crescent when badly hurt, an eclipse at zero.
export const WORLDS = {
  ember: { name: 'Ember giant', hue: 318, sky: ['#25103f', '#8a3370'], land: ['#ff8f62', '#ffc79a', '#d4506a', '#ffe2bd'], glow: '#ffb892', look: 'bands' },
  dune: { name: 'Dune world', hue: 205, sky: ['#062a38', '#22818a'], land: ['#e8b150', '#f8dc94', '#b9702f', '#fff0c4'], glow: '#f5cf79', look: 'craters' },
  frost: { name: 'Ice world', hue: 22, sky: ['#3d0f1a', '#b04a31'], land: ['#b4dfea', '#f1fbff', '#7fb4cb', '#d6f0f6'], glow: '#bfe9f3', look: 'seas' },
  halo: { name: 'Ringed giant', hue: 268, sky: ['#111d5c', '#4272cf'], land: ['#f3a4b7', '#ffd6dc', '#c96a93', '#ffeef0'], glow: '#ffbfcd', look: 'ring' },
  dusk: { name: 'Violet world', hue: 95, sky: ['#2a2b0c', '#978430'], land: ['#a98be0', '#d3c0ff', '#7355b5', '#ece3ff'], glow: '#d2c0ff', look: 'seas' },
  verdant: { name: 'Jade giant', hue: 352, sky: ['#3f0b30', '#ad3c68'], land: ['#83d3b5', '#c9f3df', '#3f9c86', '#eafff5'], glow: '#aeeed3', look: 'bands' },
};
const KEYS = Object.keys(WORLDS);
const hash = (s) => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
export const worldKey = (id, chosen) => (WORLDS[chosen] ? chosen : KEYS[hash(id) % KEYS.length]);
export const vars = (k) => { const w = WORLDS[k]; return { '--h': w.hue, '--sky1': w.sky[0], '--sky2': w.sky[1], '--glow': w.glow }; };

const R = 40;
// The unlit part, as a polygon with a fixed number of points so that one phase can animate into another.
function shade(lit) {
  const k = 2 * lit - 1, a = [], b = [];
  for (let i = 0; i <= 20; i++) { const t = -Math.PI / 2 + (Math.PI * i) / 20, x = Math.cos(t) * R * 1.02, y = (Math.sin(t) * R * 1.02).toFixed(1); a.push(`${x.toFixed(1)} ${y}`); b.unshift(`${(x * k).toFixed(1)} ${y}`); }
  return 'M' + [...a, ...b].join('L') + 'Z';
}
const wave = (y, h, s) => `M-44 ${y}C-22 ${y - s} -12 ${y + s} 4 ${y}S30 ${y - s} 44 ${y + 1}V${y + h}C28 ${y + h + s} 12 ${y + h - s} -6 ${y + h}S-30 ${y + h + s} -44 ${y + h - 1}Z`;
const surface = {
  bands: ([, l, d, w]) => `<path fill="${d}" d="${wave(-34, 6, 2)}${wave(-9, 8, 3)}${wave(22, 5, 2)}"/><path fill="${l}" d="${wave(-24, 9, 3)}${wave(5, 6, 2)}${wave(30, 5, 2)}"/><path fill="${w}" d="${wave(-20, 2, 2)}${wave(8, 1.5, 2)}"/><ellipse cx="-13" cy="15" rx="9" ry="4.5" fill="${d}"/><ellipse cx="-13" cy="15" rx="5.5" ry="2.5" fill="${w}"/>`,
  craters: ([, l, d, w]) => `<path fill="${l}" d="${wave(-38, 14, 4)}${wave(12, 9, 4)}"/><path fill="${d}" opacity=".55" d="${wave(-14, 5, 4)}${wave(27, 7, 3)}"/>` + [[-18, -16, 7], [4, 5, 5], [-24, 10, 3.5], [12, -22, 4], [-4, 26, 4.5], [20, 14, 3], [-6, -4, 2]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${d}"/><circle cx="${x + r * 0.2}" cy="${y + r * 0.22}" r="${r * 0.78}" fill="${w}" opacity=".5"/>`).join(''),
  seas: ([, l, d, w]) => `<path fill="${d}" d="M-42 -10C-30 -20 -24 -8 -14 -12S-2 -28 8 -20 2 -4 -6 0 -20 2 -24 10 -38 8 -42 4ZM2 8C10 2 22 6 24 14S14 30 4 28 -8 14 2 8ZM16 -34C24 -32 34 -22 30 -16S18 -18 14 -24 10 -34 16 -34Z"/><path fill="${l}" d="M-30 -30C-14 -44 14 -44 26 -32 12 -28 6 -34 -4 -30S-20 -24 -30 -30ZM-24 32C-10 26 6 36 22 32 10 44 -14 44 -24 32Z"/><path fill="none" stroke="${w}" stroke-width="2" stroke-linecap="round" d="M-34 18C-24 14 -18 20 -8 17M10 -8C18 -11 24 -5 34 -8M-20 -20C-14 -23 -8 -20 -2 -22"/>`,
};
surface.ring = surface.bands;
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
let n = 0;
export function planet(key, lit, { from = lit, cls = '' } = {}) {
  const w = WORLDS[key], id = 'pl' + ++n, f = Math.max(0, Math.min(1, lit)), ring = w.look === 'ring', d = shade(f);
  const arc = (half) => ring ? `<g transform="rotate(-20)"><path fill="none" stroke="${w.land[1]}" stroke-width="4" d="M-58 0A58 13 0 0 ${half} 58 0"/><path fill="none" stroke="${w.land[2]}" stroke-width="1.5" d="M-52 0A52 10.5 0 0 ${half} 52 0"/></g>` : '';
  return `<svg class="planet ${cls}" viewBox="${ring ? '-61 -50 122 100' : '-50 -50 100 100'}" aria-hidden="true"><defs><clipPath id="${id}"><circle r="${R}"/></clipPath><radialGradient id="${id}g" cx=".3" cy=".3" r=".78"><stop offset=".45" stop-color="${w.sky[0]}" stop-opacity="0"/><stop offset="1" stop-color="${w.sky[0]}" stop-opacity=".62"/></radialGradient></defs>
  ${arc(1)}<g clip-path="url(#${id})"><circle r="${R}" fill="${w.land[0]}"/><g transform="rotate(-20)">${surface[w.look](w.land)}</g><circle r="${R}" fill="url(#${id}g)"/><path transform="rotate(28)" d="${d}" fill="${w.sky[0]}" fill-opacity=".93">${from !== lit && !still() ? `<animate attributeName="d" from="${shade(from)}" to="${d}" dur=".7s" calcMode="spline" keyTimes="0;1" keySplines=".2 .7 .2 1"/>` : ''}</path></g>
  <circle r="${R}" fill="none" stroke="${w.land[1]}" stroke-opacity="${f === 0 ? 0.9 : 0.35}" stroke-width="${f === 0 ? 1.4 : 0.6}"/>${arc(0)}</svg>`;
}
