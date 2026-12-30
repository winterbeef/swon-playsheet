// Reads the text of an exported character PDF and turns it into a character file.
import { P, SKILLS, PSY, ATTRS, attackTotals, blank, catalog, change, conjured, sheetOf, val, item, setInfo } from './rules.js';

// Text items to lines: same baseline is one line, wide gaps become two spaces.
export async function pdfText(data) {
  const [lib, worker] = await Promise.all([import('pdfjs-dist/legacy/build/pdf.mjs'), import('pdfjs-dist/legacy/build/pdf.worker.mjs')]);
  globalThis.pdfjsWorker = worker;
  const task = lib.getDocument({ data, isEvalSupported: false });
  const doc = await task.promise;
  const out = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const { items } = await (await doc.getPage(n)).getTextContent();
    const rows = [];
    for (const i of items) {
      if (!i.str) continue;
      const [x, y] = [i.transform[4], i.transform[5]];
      let row = rows.find((r) => Math.abs(r.y - y) < 3);
      if (!row) rows.push((row = { y, parts: [] }));
      row.parts.push({ x, w: i.width, s: i.str });
    }
    rows.sort((a, b) => b.y - a.y);
    for (const r of rows) {
      r.parts.sort((a, b) => a.x - b.x);
      let line = '', end = null;
      for (const p of r.parts) {
        if (end !== null) line += p.x - end > 8 ? '  ' : p.x - end > 1 && !line.endsWith(' ') ? ' ' : '';
        line += p.s; end = p.x + p.w;
      }
      if (line.trim()) out.push(line.trim());
    }
  }
  await task.destroy();
  return out.join('\n').normalize('NFKC');
}

const key = (s) => s.toLowerCase().replace(/\btl (\d)/g, 'tl$1').replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean).sort().join(' ');
const slug = (s) => s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'item';
const index = new Map(catalog.map((c) => [c.type + '/' + key(c.name), c.id]));
index.set('armor/shield', P + 'armor.shield'); // the export's name for the primitive shield
const find = (types, name) => { for (const t of types) { const id = index.get(t + '/' + key(name)); if (id) return id; } };
const flat = (s) => (s || '').replace(/\s+/g, ' ').trim();
// Splits on commas outside parentheses.
const list = (s) => { const t = flat(s); return !t || t === '-' ? [] : t.split(/,\s*(?![^(]*\))/).map((x) => x.trim()).filter(Boolean); };
const between = (t, a, b) => { const m = t.match(new RegExp(a + '([\\s\\S]*?)(?=' + b + ')')); return m ? m[1] : ''; };
const int = (t, re) => { const m = t.match(re); return m ? parseInt(m[1].replace(/[^\d-]/g, ''), 10) : undefined; };

export function parse(text) {
  const t = text.replace(/\u2019/g, "'").replace(/\r/g, '');
  if (!/Class:/.test(t) || !/\bSTR\s+\d+/.test(t)) throw new Error('This does not look like a Stars Without Number character export. It needs readable text, not a scan.');
  const c = { name: t.split('\n')[0].trim() };
  const label = (a, b) => flat((t.match(new RegExp(a + ':\\s*(.*?)\\s*(?:' + b + ':|\\n)')) || [])[1]);
  c.class = label('Class', 'Level'); c.level = int(t, /Level:\s*(\d+)/) || 1;
  c.origin = label('Origin', 'Background'); c.background = label('Background', 'Zzz');
  c.homeworld = label('Homeworld', 'Languages'); c.languages = label('Languages', 'Zzz');
  c.goal = flat(between(t, '\\nGoal:', '\\nSTR\\b')).replace(/^-$/, '');
  c.attrs = Object.fromEntries(ATTRS.map((a) => [a, int(t, new RegExp('\\b' + a.toUpperCase() + '\\s+(\\d+)'))]));
  c.hp = int(t, /\bHP\s+(\d+)/);
  c.credits = int(t, /Credits:\s*\$?([\d,]+)/) || 0;
  c.printed = {
    'Physical save': int(t, /\bPhysical\s+(\d+)/), 'Evasion save': int(t, /\bEvasion\s+(\d+)/), 'Mental save': int(t, /\bMental\s+(\d+)/),
    'AC vs low-tech': int(t, /AC\s+(\d+)\s+vs TL3/), 'AC vs advanced': int(t, /AC\s+(\d+)\s+vs TL4/),
    'Attack bonus': int(t, /Base Attack\s+\+?(\d+)/), 'Strain max': int(t, /System Strain max\s+(\d+)/),
    'Move': int(t, /\bMove\s+(\d+)m/), 'Effort': int(t, /\nEffort:\s*(\d+)/),
    'Readied items': int(t, /Readied Items:\s*(\d+)/), 'Stowed items': int(t, /Stowed Items:\s*(\d+)/),
  };
  const levelled = (s) => list(s).map((x) => { const m = x.match(/^(.*?)-(\d)$/); return m ? { name: m[1].trim(), level: +m[2] } : { name: x, level: 1 }; });
  c.skills = levelled(between(t, '\\nSkills:', '\\nFoci:'));
  c.foci = levelled(between(t, '\\nFoci:', '\\n(?:[A-Z][A-Za-z& ]+:|Equipment\\b)'));
  c.disciplines = [];
  const psy = flat(between(t, '\\nPsychic Disciplines & Techniques:', '\\n(?:Effort:|Equipment\\b)'));
  for (const m of psy.matchAll(/([A-Z][a-z]+)-(\d)\s*(?:\(([^)]*)\))?/g)) c.disciplines.push({ name: m[1].toLowerCase(), level: +m[2], techniques: levelled(m[3]).map((x) => x.name) });
  const qty = (s) => list(s).map((x) => { const m = x.match(/^(\d+)\s*x\s+(.*)$/); return m ? { name: m[2], quantity: +m[1] } : { name: x, quantity: 1 }; });
  c.gear = [
    ...qty(between(t, '\\n\\s*Readied:', '\\n\\s*Stowed:')).map((g) => ({ ...g, where: 'readied' })),
    ...qty(between(t, '\\n\\s*Stowed:', '\\n\\s*Cached:')).map((g) => ({ ...g, where: 'stowed' })),
    ...qty(between(t, '\\n\\s*Cached:', '\\n\\s*Credits:')).map((g) => ({ ...g, where: 'cached' })),
  ];
  c.weapons = {};
  const wpn = between(t, '\\n(?:Ranged Weapons|Melee Weapons)', '\\nFoci\\n').replace(/\nMelee Weapons(?=\n)/, '').replace(/\n(?!\s*[A-Z][^:\n]*: [+-]\d+ to hit)/g, ' ');
  for (const line of wpn.split('\n')) {
    const m = line.match(/^\s*(.+?): ([+-]\d+) to hit, (\d+d\d+)([+-]\d+)? dmg(.*)$/);
    if (!m) continue;
    const shock = m[5].match(/Shock (\d+)pts\/AC(\d+)/), rng = m[5].match(/rng (\d+)\/(\d+)/), mag = m[5].match(/mag (\d+)/);
    c.weapons[m[1].trim()] = { hit: +m[2], dice: m[3], bonus: +(m[4] || 0), shock: shock && +shock[1], shockAc: shock && +shock[2], range: rng && +rng[1], maxRange: rng && +rng[2], magazine: mag && +mag[1], burst: /burst fire/.test(m[5]), tl: +(m[5].match(/TL (\d)/) || [])[1] || 0 };
  }
  c.focusText = between(t, '\\nFoci\\n', '\\n(?:Psychic Disciplines & Techniques|Equipment Descriptions)\\n');
  c.gearText = between(t + '\nSkills\n', '\\nEquipment Descriptions\\n', '\\nSkills\\n');
  c.notes = (t.split(/\nNotes\n/)[1] || '').trim();
  return c;
}

// The paragraph under a name in a description section.
function describe(section, name, names) {
  const at = section.indexOf(name.replace(/^.*\n/, '') + ':');
  if (at < 0) return '';
  let end = section.length;
  for (const n of names) if (n !== name) { const i = section.indexOf('\n' + n + ':', at + 1); if (i > 0 && i < end) end = i; }
  return flat(section.slice(at + name.length + 1, end)).slice(0, 3000);
}

export function toCharacter(c, id) {
  let ch = blank(id);
  const missing = [];
  const home = { defaultLanguage: 'en', content: [], i18n: { en: {} } };
  const custom = (type, name, fields, text) => {
    const bare = type + '.' + slug(name);
    if (!home.content.some((x) => x.id === bare)) {
      home.content.push({ id: bare, type, fields });
      home.i18n.en[bare + '.name'] = name;
      if (text) home.i18n.en[bare + '.description'] = text;
      missing.push(name);
    }
    return 'homebrew:' + bare;
  };
  const v = ch.values;
  v[P + 'level'] = c.level; v[P + 'credits.current'] = c.credits;
  for (const a of ATTRS) if (c.attrs[a]) v[P + `attributes.${a}.score`] = c.attrs[a];
  for (const s of c.skills) { const k = s.name.toLowerCase(); if (SKILLS.includes(k)) v[P + `skills.${k}.level`] = s.level; else missing.push(s.name); }
  for (const d of c.disciplines) if (PSY.includes(d.name)) v[P + `skills.${d.name}.level`] = d.level;
  let n = 0;
  const cls = c.class.match(/Expert|Psychic|Warrior|Adventurer/)?.[0];
  if (/Adventurer|Partial|\//.test(c.class)) {
    const parts = ['Expert', 'Psychic', 'Warrior'].filter((x) => c.class.includes(x));
    ch.features.push({ id: 'class', item: P + 'classes.adventurer', ...(parts.length === 2 ? { choices: { partials: parts.map((p) => ({ option: P + 'partial-classes.' + p.toLowerCase() })) } } : {}) });
  } else if (cls) ch.features.push({ id: 'class', item: P + 'classes.' + cls.toLowerCase() });
  else missing.push('Class: ' + c.class);
  const bg = find(['background'], c.background);
  if (bg) ch.features.push({ id: 'background', item: bg });
  const focusNames = c.foci.map((f) => f.name);
  for (const f of c.foci) {
    const m = f.name.match(/^(.*?)\s*\((.+)\)$/);
    let fid = find(['focus'], f.name) || (m && find(['focus'], m[1])), choices;
    if (fid && m && fid.endsWith('.specialist')) choices = { skill: [{ option: m[2].toLowerCase() }] };
    if (!fid) fid = custom('focus', f.name, { kind: 'special', maxLevel: Math.max(2, f.level) }, describe(c.focusText, f.name, focusNames));
    ch.features.push({ id: 'focus-' + ++n, item: fid, state: { level: f.level }, ...(choices ? { choices } : {}) });
  }
  for (const d of c.disciplines) for (const name of d.techniques) {
    const tid = find(['technique'], name);
    if (!tid) { missing.push(name); continue; }
    if (!item(tid).fields.core) ch.features.push({ id: 'tech-' + ++n, item: tid });
  }
  const gearNames = Object.keys(c.weapons).concat(c.gear.map((g) => g.name));
  const mod = (a) => { const s = c.attrs[a]; return s <= 3 ? -2 : s <= 7 ? -1 : s <= 13 ? 0 : s <= 17 ? 1 : 2; };
  for (const g of c.gear) {
    let gid = find(['weapon', 'armor', 'gear', 'cyberware'], g.name);
    if (!gid) {
      const text = describe(c.gearText, g.name, gearNames), enc = +(text.match(/\(enc\. (\d+)/) || [])[1] || 0, w = c.weapons[g.name];
      if (w) {
        const skill = w.range ? 'shoot' : 'stab', attribute = w.range ? 'dex' : 'str-dex', m = w.range ? mod('dex') : Math.max(mod('str'), mod('dex'));
        const bonus = w.bonus - m, f = { damage: w.dice + (bonus ? (bonus > 0 ? ' + ' : ' - ') + Math.abs(bonus) : ''), skill, attribute, enc, techLevel: w.tl, burst: w.burst, advanced: !!w.range || w.tl >= 4 };
        if (w.range) Object.assign(f, { range: w.range, maxRange: w.maxRange });
        if (w.magazine) f.magazine = w.magazine;
        if (w.shock) Object.assign(f, { shock: Math.max(0, w.shock - m), shockAc: w.shockAc });
        gid = custom('weapon', g.name, f, text);
      } else gid = custom('gear', g.name, { category: 'field', enc, bundle: +(text.match(/\(enc\. \d+ for (\d+)/) || [])[1] || 1 }, text);
    }
    if (item(gid)?.type === 'cyberware') { ch.features.push({ id: 'cyber-' + ++n, item: gid }); continue; }
    const made = conjured(gid);
    ch.inventory.push({ id: 'gear-' + ++n, item: gid, quantity: g.quantity, equipped: made || g.where === 'readied', ...(g.where === 'cached' ? { state: { stored: true } } : {}) });
  }
  if (home.content.length) ch.homebrew = home;
  // Maximum hit points are stored as the rolled part; class and focus bonuses are added by the rules.
  let s = sheetOf(ch);
  const rolled = Math.max(1, (c.hp || 1) - (val(s, 'hp.perLevel') || 0) * c.level);
  ch = change(ch, [{ type: 'set', field: P + 'hp.rolled', value: rolled }]);
  ch = change(ch, [{ type: 'set', field: P + 'hp.current', value: c.hp || 1 }]);
  ch = setInfo(ch, { name: c.name, origin: c.origin, homeworld: c.homeworld, languages: c.languages, goal: c.goal, notes: c.notes });
  return { ch, missing, checks: compare(c, ch) };
}

// Every number printed on the PDF against the one the rules give.
export function compare(c, ch) {
  const s = sheetOf(ch), v = (f) => val(s, f), out = [];
  const put = (what, pdf, rules) => { if (pdf !== undefined && rules !== undefined) out.push({ what, pdf, rules, same: pdf === rules }); };
  const p = c.printed;
  put('Physical save', p['Physical save'], v('saves.physical')); put('Evasion save', p['Evasion save'], v('saves.evasion')); put('Mental save', p['Mental save'], v('saves.mental'));
  put('AC vs low-tech', p['AC vs low-tech'], v('ac.value')); put('AC vs advanced', p['AC vs advanced'], v('ac.advanced'));
  put('Attack bonus', p['Attack bonus'], v('combat.attackBonus')); put('Strain max', p['Strain max'], v('strain.max')); put('Move', p.Move, v('movement'));
  put('Hit points', c.hp, v('hp.max')); if (p.Effort !== undefined) put('Effort', p.Effort, v('effort.max'));
  put('Readied items', p['Readied items'], v('encumbrance.readied')); put('Stowed items', p['Stowed items'], v('encumbrance.stowed'));
  const seen = new Set();
  for (const e of ch.inventory) {
    const name = c.gear.find((g) => key(g.name) === key(nameOf(e, ch)))?.name, w = c.weapons[name], q = s.copies[e.id];
    if (!w || !q || q.hit === undefined || seen.has(name)) continue;
    const base = String(item(e.item, ch).fields.damage), all = attackTotals(ch, e.id), flatPart = +((base.match(/([+-])\s*(\d+)$/) || []).slice(1).join('') || 0);
    seen.add(name);
    put(name + ' to hit', w.hit, all?.hit ?? q.hit); put(name + ' damage bonus', w.bonus, all?.damage ?? q.damage + flatPart);
    if (w.shock) put(name + ' Shock', w.shock, q.shock);
  }
  return out;
}
const nameOf = (e, ch) => catalog.find((c) => c.id === e.item)?.name || ch.homebrew?.i18n?.en?.[e.item.slice(9) + '.name'] || '';
