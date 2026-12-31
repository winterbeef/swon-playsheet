import { addItem, P, X, SKILLS, PSY, ATTRS, cap, catalog, item, itemName, itemText, info, setInfo, sheetOf, val, num, change, run, attackTotals, options, CREDIT, NOTICE } from './rules.js';
import * as adv from './advance.js';
import { WORLDS, worldKey, vars, planet } from './world.js';
import { inRoom, localStore, roomStore, displayName } from './store.js';
import { local } from './local.js';
import { LOOKS, lookKey, wear } from './looks.js';

const app = document.getElementById('app');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const rich = (s) => esc(s).replace(/\*+([^*]+)\*+/g, '<strong>$1</strong>').split(/\n\s*\n/).map((p) => `<p>${p}</p>`).join('');
const DEFAULT_ATTR = { administer: 'int', connect: 'cha', exert: 'str', fix: 'int', heal: 'int', know: 'int', lead: 'cha', notice: 'wis', perform: 'cha', pilot: 'dex', program: 'int', punch: 'str', shoot: 'dex', sneak: 'dex', stab: 'str', survive: 'wis', talk: 'cha', trade: 'cha', work: 'int' };
const TABS = [['play', 'Play', 'M12 2.5 20.5 7.3v9.4L12 21.5 3.5 16.7V7.3ZM12 7l5 8.5H7Z'], ['skills', 'Skills', 'M4 20v-5M9.3 20V10M14.7 20v-7M20 20V4'], ['gear', 'Gear', 'M5 9h14v11H5ZM9 9V5h6v4M5 14h14'], ['about', 'Character', 'M12 3a7 7 0 0 1 7 7v3a7 7 0 0 1-14 0v-3a7 7 0 0 1 7-7ZM8 9.5h8v3a4 4 0 0 1-8 0Z'], ['log', 'Rolls', 'M4 6h2M10 6h10M4 12h2M10 12h10M4 18h2M10 18h10'], ['party', 'Party', 'M8 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM2 20c0-4 2.5-6 6-6s6 2 6 6M16 11a3 3 0 1 0-1-5.8M17 14c3 .3 5 2.3 5 6']];
const icon = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const world = (ch) => worldKey(ch.id, info(ch).world);
const litOf = (s) => Math.max(0, val(s, 'hp.current')) / Math.max(1, val(s, 'hp.max'));
// Remembers the last phase drawn for each character, so a change in HP moves the shadow once.
const phase = {};
function orb(ch, s, cls) { const lit = litOf(s), k = ch.id + cls, from = phase[k] ?? lit; phase[k] = lit; return planet(world(ch), lit, { from, cls }); }

let store, chars = {}, cur = null;
const ui = { tab: 'play', skill: null, mod: 0, ac: '', atkMod: 0, burst: {}, situ: {}, log: [], result: null, msg: null, report: null, undo: [], find: '', open: new Set(), quiet: false, role: 'SOLO', adding: false, dialog: null };
const me = () => chars[cur];
const D = (f) => P + f;
const isGM = () => ui.role === 'GM';
const has = (ch, id) => ch.features.some((f) => f.item === P + id || Object.values(f.choices || {}).flat().some((c) => c.option === P + id));

/* ---------- changing a character ---------- */
function commit(ch, note) {
  ui.undo.push({ ch: chars[ch.id], id: ch.id }); if (ui.undo.length > 40) ui.undo.shift();
  chars[ch.id] = ch;
  try { store.save(ch); if (note) say(note, true); } catch (e) { say(e.message); }
  render();
}
const apply = (changes, note, ch = me()) => commit(change(ch, changes), note);
const set = (f, value) => ({ type: 'set', field: D(f), value });
function say(text, undo = false) { ui.msg = { text, undo }; }

/* ---------- rolling ---------- */
const dice = (l) => l.items.map((i) => i.kind === 'dice' ? `${i.count}d${i.sides} (${i.faces.map((f) => f.kept === false ? `${f.value} dropped` : f.value).join(', ')})` : '').filter(Boolean).join(' + ');
const flat = (l) => l.items.reduce((n, i) => n + (i.kind === 'flat' ? i.value : 0), 0);
function show(r) {
  r.fresh = true;
  r.id = crypto.randomUUID?.() || String(Math.random()); r.at = Date.now(); r.who = displayName(chars[r.char]);
  ui.result = r; if (ui.msg) ui.msg = null; record(r);
  if (!ui.quiet) store.roll({ id: r.id, at: r.at, who: r.who, title: r.title, total: r.total, detail: r.detail, extra: r.extra });
}
function record(r) {
  if (!r || typeof r.id !== 'string' || ui.log.some((x) => x.id === r.id)) return;
  const s = (x, n) => String(x ?? '').slice(0, n);
  ui.log.unshift({ id: r.id, at: +r.at || Date.now(), who: s(r.who, 60), title: s(r.title, 80), total: s(r.total, 12), detail: s(r.detail, 300), extra: s(r.extra, 200) });
  ui.log.length = Math.min(ui.log.length, 60); local.set(store.keys.log, ui.log);
}
function rollSkill(skill, attribute, reroll) {
  let ch = me(); const mod = reroll ? reroll.mod : ui.mod;
  const r = run(ch, 'skill-check', { skill, attribute }, reroll ? reroll.situ : { ...ui.situ }), l = r.log[0];
  let total = l.total + mod, detail = `${dice(l)} ${num(flat(l) + mod)}`;
  if (reroll) { detail += `; first roll ${reroll.total}`; total = Math.max(total, reroll.total); ch = change(ch, [set('scene.expertReroll', true)]); commit(ch); }
  local.set('attr/' + skill, attribute);
  show({ char: ch.id, title: `${cap(skill)} (${attribute.toUpperCase()})${reroll ? ', rerolled' : ''}`, total, sides: 6, detail, extra: '', again: reroll ? null : { skill, attribute, total, mod, situ: { ...ui.situ } } });
  ui.mod = 0; ui.situ = {}; render();
}
function rollSave(save) {
  const r = run(me(), 'saving-throw', { save, modifier: ui.atkMod }, { ...ui.situ }), l = r.log[0], s = sheetOf(me());
  show({ char: cur, title: cap(save) + ' save', total: l.total, detail: `${dice(l)}${flat(l) ? ' ' + num(flat(l)) : ''} against ${val(s, 'saves.' + save)}`, extra: r.outcome.result === 'success' ? 'Success' : 'Failure', sides: 20, bad: r.outcome.result !== 'success' });
  ui.atkMod = 0; ui.situ = {}; render();
}
function rollInit() {
  const r = run(me(), 'initiative'), l = r.log[0], rolls = l.rolls?.map((x) => x.total).join(' and ');
  show({ char: cur, title: 'Initiative', total: l.total, sides: 8, detail: rolls ? `best of ${rolls}` : `${dice(l)} ${num(flat(l))}`, extra: '' }); render();
  if (store.initiative && !ui.quiet) track(me(), l.total);
}
async function track(ch, total) {
  let text;
  try {
    // Say it once: a table without a tracker does not need telling on every roll.
    if (await store.initiative(ch.id, total) === 0 && !ui.unlinked) { ui.unlinked = true; text = `${displayName(ch)} has no linked token on this map, so the roll did not reach an initiative tracker. Link one under Character.`; }
  } catch { text = `Owlbear did not let you change ${displayName(ch)}\u2019s token, so enter ${total} in the initiative tracker by hand.`; }
  if (text) { say(text); renderQuietly(); }
}
function attack(entry) {
  const ch = me(), s = sheetOf(ch), e = weapons(ch, s).find((w) => w.id === entry), f = item(e.item, ch).fields;
  const known = ui.ac !== '', ac = known ? Math.max(0, parseInt(ui.ac, 10) || 0) : 0;
  const burst = f.burst && ui.burst[entry];
  const r = run(ch, 'attack', { targetAc: ac, modifier: ui.atkMod, ...(f.burst ? { burst: !!burst } : {}) }, { ...ui.situ }, entry);
  const [hit, dmg] = [r.log.find((l) => l.step === 'roll'), r.log.find((l) => l.step === 'damage' || l.step === 'missDamage')];
  const face = hit.faces[0], c = s.copies[entry] || {}, any = val(s, 'shock.anyAc') && f.skill !== 'shoot';
  const shock = c.shock > 0 ? `${c.shock} Shock on a miss${any ? '' : ` vs AC ${f.shockAc} or less`}` : '';
  const crit = face === 20 ? 'Natural 20, always hits. ' : face === 1 ? 'Natural 1, always misses. ' : '';
  let extra, bad = face === 1;
  if (!known) extra = face === 1 ? crit + shock : `${crit}${dmg ? dmg.total + ' damage' : ''}${shock ? ', ' + shock : ''}`;
  else {
    const landed = face !== 1 && (face === 20 || r.outcome.result === 'hit');
    // The engine compares totals only, so settle a natural 1 or 20 here.
    if (landed) { let n = r.outcome.data?.damage; if (r.outcome.result !== 'hit') n = run(ch, 'attack', { targetAc: 0, ...(f.burst ? { burst: !!burst } : {}) }, {}, entry).outcome.data.damage; extra = `${crit}Hits AC ${ac} for ${n} damage`; }
    else { bad = true; const sh = c.shock > 0 && (any || ac <= f.shockAc) ? c.shock : 0; extra = `${crit}Misses AC ${ac}${sh ? `, ${sh} Shock damage` : ''}`; }
  }
  if (r.ch !== ch) commit(r.ch);
  show({ char: ch.id, title: itemName(e.item, ch) + (burst ? ', burst' : ''), total: hit.total, sides: 20, bad, detail: `${dice(hit)} ${num(flat(hit))} to hit${dmg && !known ? `; ${dice(dmg)} ${num(flat(dmg))} damage` : ''}`, extra });
  ui.atkMod = 0; ui.situ = {}; render();
}

/* ---------- views ---------- */
function weapons(ch, s) {
  const std = (s.standardCopies || []).filter((c) => !c.saved && item(c.item, ch)?.type === 'weapon').map((c) => ({ id: c.entry, item: c.item, equipped: true, standard: true }));
  return [...ch.inventory.filter((e) => item(e.item, ch)?.type === 'weapon' && !e.state?.stored), ...std];
}
const btn = (a, label, v = '', cls = '', more = '') => `<button type="button" data-a="${a}" data-v="${esc(v)}" class="${cls}" ${more}>${label}</button>`;
const situational = (s, names) => names.filter((n) => s.situational.includes(P + n[0])).map(([n, t]) => `<label class="chip"><input type="checkbox" id="situ-${n}" data-c="situ" data-v="${P + n}" ${ui.situ[P + n] ? 'checked' : ''}>${t}</label>`).join('');
const stepper = (id, label, value, a) => `<div class="stepper"><span>${label}</span>${btn(a, '\u2212', -1, 'sq', `aria-label="${label} down" id="${id}-dn"`)}<b>${num(value)}</b>${btn(a, '+', 1, 'sq', `aria-label="${label} up" id="${id}-up"`)}</div>`;

function header(ch, s) {
  const hp = val(s, 'hp.current'), max = val(s, 'hp.max'), ac = val(s, 'ac.advanced'), low = val(s, 'ac.value'), name = displayName(ch);
  const cls = ch.features.filter((f) => item(f.item, ch)?.type === 'class').map((f) => itemName(f.item, ch))[0] || '';
  const list = Object.values(chars).sort((a, b) => displayName(a).localeCompare(displayName(b)));
  const size = name.length > 24 ? 'long' : name.length > 13 ? 'mid' : '';
  return `<header>${orb(ch, s, 'hero')}<div class="who ${size}"><select id="who" data-c="who" aria-label="Character">${list.map((c) => `<option value="${esc(c.id)}" ${c.id === cur ? 'selected' : ''}>${esc(displayName(c))}</option>`).join('')}<option value="+">Add a character…</option></select><span>${esc(cls)}, level ${val(s, 'level')}</span></div>
  <div class="vitals"><button type="button" data-a="hp" data-v="${esc(cur)}" id="hp" aria-label="Hit points ${hp} of ${max}. Change"><span class="big">${hp}<small> / ${max}</small></span><span class="lab">${hp === 0 ? 'Down, heal' : 'Change hit points'}</span></button>
  <div class="strip"><div><span class="lab">AC${low !== ac ? `, low-tech ${low}` : ''}</span><b>${ac}</b></div><div><span class="lab">Move</span><b>${val(s, 'movement')}<small> m</small></b></div>
  <div class="strain"><div><span class="lab">Strain</span><b>${val(s, 'strain.total')}<small> / ${val(s, 'strain.max')}</small></b></div>${btn('strain', '\u2212', -1, 'sq', 'aria-label="Remove System Strain" id="st-dn"')}${btn('strain', '+', 1, 'sq', 'aria-label="Add System Strain" id="st-up"')}</div></div></div></header>`;
}
function playTab(ch, s) {
  const c = s.copies, list = weapons(ch, s).filter((e) => e.equipped);
  const saves = ['physical', 'evasion', 'mental'].map((k) => btn('save', `<b>${val(s, 'saves.' + k)}+</b><span>${cap(k)}</span>`, k, 'tile', `id="save-${k}" aria-label="Roll ${cap(k)} save, ${val(s, 'saves.' + k)} or higher"`)).join('') + btn('init', '<b>1d8</b><span>Initiative</span>', '', 'tile', 'id="init" aria-label="Roll initiative"');
  const atk = list.map((e) => {
    const f = item(e.item, ch).fields, q = c[e.id] || {}, loaded = f.magazine ? (e.state?.loaded ?? f.magazine) : null;
    const all = attackTotals(ch, e.id), hit = all ? all.hit : q.hit;
    const dmg = String(f.damage).replace(/\s*([+-])\s*(\d+)$/, (m, g, n) => { const t = +(g + n) + q.damage; return t ? num(t) : ''; });
    const shown = all ? all.dice + (all.damage ? num(all.damage) : '') : /[+\u2212]\d+$/.test(dmg) || /[+-]\s*\d+$/.test(f.damage) ? dmg : dmg + (q.damage ? num(q.damage) : '');
    return `<div class="atk">${btn('attack', num(hit), e.id, 'main', `id="atk-${esc(e.id)}" aria-label="Attack with ${esc(itemName(e.item, ch))}, ${num(hit)}" ${loaded === 0 ? 'disabled' : ''}`)}
    <div><h3>${esc(itemName(e.item, ch))}</h3><span class="soft">${shown} damage${q.shock ? `, Shock ${q.shock}${val(s, 'shock.anyAc') && f.skill !== 'shoot' ? '' : ` vs AC ${f.shockAc}`}` : ''}${f.range ? `, ${f.range}/${f.maxRange} m` : ''}</span></div>
    ${f.magazine ? `<div class="ammo"><div><div class="ticks" aria-hidden="true">${Array.from({ length: Math.min(f.magazine, 40) }, (_, i) => `<i class="${i < Math.ceil(loaded * Math.min(1, 40 / f.magazine)) ? 'on' : ''}"></i>`).join('')}</div><span class="soft">${loaded} of ${f.magazine} shots</span></div>${f.burst ? `<label class="chip"><input type="checkbox" id="burst-${esc(e.id)}" data-c="burst" data-v="${esc(e.id)}" ${ui.burst[e.id] && loaded >= 3 ? 'checked' : ''} ${loaded < 3 ? 'disabled' : ''}>Burst</label>` : ''}${btn('reload', 'Reload', e.id, '', `id="rl-${esc(e.id)}" ${loaded === f.magazine ? 'disabled' : ''}`)}</div>` : ''}</div>`;
  }).join('');
  const flags = [has(ch, 'classes.expert') || has(ch, 'partial-classes.expert') ? ['scene.expertReroll', 'Expert reroll used this scene'] : 0, has(ch, 'classes.warrior') ? ['scene.warriorLuck', 'Warrior\u2019s luck used this scene'] : 0].filter(Boolean)
    .map(([f, t]) => `<label class="chip"><input type="checkbox" id="fl-${f}" data-c="flag" data-v="${f}" ${val(s, f) ? 'checked' : ''}>${t}</label>`).join('');
  const psi = effort(ch, s);
  return `${report()}<div class="cols"><section><h2>Saves and initiative</h2><div class="grid g4">${saves}</div>${situational(s, [['telepathy', 'Save is against telepathy (+3 to Mental)']].filter((x) => canUse(x[0])))}${flags}${psi ? '' : '</section><section>'}
  <h2>Attacks</h2><div class="aim"><label class="f">Target AC<input id="ac" data-c="ac" inputmode="numeric" maxlength="2" placeholder="Unknown" value="${esc(ui.ac)}"></label>${stepper('am', 'Modifier', ui.atkMod, 'atkmod')}</div>
  <div class="list">${atk || '<p class="soft">No readied weapons. Ready one under Gear.</p>'}</div>${psi ? `</section><section>${psi}` : ''}
  <h2>When the action stops</h2><div class="grid g2">${btn('scene', 'End scene', '', '', 'id="scene"')}${btn('rest', 'Night\u2019s rest', '', '', 'id="rest"')}</div></section></div>`;
}
function effort(ch, s) {
  const max = val(s, 'effort.max') || 0; if (!max) return '';
  const free = val(s, 'effort.available'), sc = val(s, 'effort.scene'), day = val(s, 'effort.day'), act = val(s, 'effort.active');
  const held = [sc && `${sc} until scene ends`, day && `${day} until rested`, act && `${act} held on techniques`].filter(Boolean).join(', ');
  const techs = (s.activations || []).map((a, i) => ({ a, i, it: item(a.item, ch) })).filter((t) => t.it?.type === 'technique')
    .sort((x, y) => x.it.fields.discipline.localeCompare(y.it.fields.discipline) || x.it.fields.level - y.it.fields.level);
  const rows = techs.map(({ a, it }) => {
    const acts = s.actions.map((x, i) => ({ x, i })).filter(({ x }) => /(sustain|release)-technique$/.test(x.action) && x.entry === a.entry && (a.via === 'copy' || x.source?.id === a.item || JSON.stringify(x.source || '').includes(a.item)));
    return `<details data-d="t-${esc(a.item)}" ${ui.open.has('t-' + a.item) ? 'open' : ''}><summary><span>${esc(itemName(a.item, ch))} <span class="soft">${cap(it.fields.discipline)} ${it.fields.level}</span></span></summary>${rich(itemText(a.item, ch))}${acts.length ? `<div class="row" style="margin-bottom:10px">${acts.map(({ x, i }) => btn('tech', /sustain/.test(x.action) ? 'Commit and hold' : 'Release', i)).join('')}</div>` : ''}</details>`;
  }).join('');
  const psk = PSY.filter((k) => val(s, `skills.${k}.level`) >= 0).map((k) => skillRow(s, k)).join('');
  return `<h2>Effort ${free} of ${max}</h2><div class="pool" aria-hidden="true">${Array.from({ length: max }, (_, i) => `<i class="${i < free ? 'on' : ''}"></i>`).join('')}</div>${held ? `<p class="soft">Committed: ${held}</p>` : ''}
  <div class="grid g3">${btn('effort', 'Scene', 'scene', '', `id="ef-s" aria-label="Commit Effort for the scene" ${free ? '' : 'disabled'}`)}${btn('effort', 'Day', 'day', '', `id="ef-d" aria-label="Commit Effort for the day" ${free ? '' : 'disabled'}`)}${btn('effortback', 'Take back', '', '', `id="ef-b" ${sc + day ? '' : 'disabled'}`)}</div><h2>Psychic skills</h2>${psk}<h2>Techniques</h2><div class="list">${rows}</div>`;
}
function skillRow(s, k) {
  const l = val(s, `skills.${k}.level`), d = val(s, `skills.${k}.dice`), open = ui.skill === k;
  return `<button type="button" class="skill ${l < 0 ? 'un' : ''}" id="sk-${k}" data-a="skill" data-v="${k}" aria-expanded="${open}"><span>${cap(k)}${d > 2 ? ` <span class="soft">${d}d6, best two</span>` : ''}</span><b>${num(l)}</b></button>${open ? `<div class="pick"><div class="grid g6">${ATTRS.map((a) => btn('roll', `<b>${num(l + val(s, `attributes.${a}.mod`) + ui.mod)}</b><span>${a.toUpperCase()}</span>`, k + ' ' + a, 'tile ' + ((local.get('attr/' + k) || DEFAULT_ATTR[k]) === a ? 'main' : ''), `id="r-${k}-${a}" aria-label="Roll ${cap(k)} with ${a.toUpperCase()}"`)).join('')}</div>${stepper('sm', 'Modifier', ui.mod, 'mod')}${situational(s, [k === 'program' && ['hacking', 'This is a hacking attempt'], ['negotiation', 'This is a negotiation (reroll 1s)'], k === 'shoot' && ['executionShot', 'Execution attack at range']].filter(Boolean).filter((x) => canUse(x[0])))}</div>` : ''}`;
}
// These boxes only change a roll for someone with the focus or cyberware behind them.
const NEEDS = { hacking: 'foci.hacker', negotiation: 'foci.diplomat', executionShot: 'foci.sniper', telepathy: 'cyberware.neurointruder-alert' };
const canUse = (n) => !NEEDS[n] || has(me(), NEEDS[n]);
function skillsTab(ch, s) {
  const lvl = (k) => val(s, `skills.${k}.level`), rows = (f) => SKILLS.filter(f).map((k) => skillRow(s, k)).join('');
  return `<div class="cols"><section><h2>Trained</h2>${rows((k) => lvl(k) >= 0)}</section><section><h2>Untrained</h2>${rows((k) => lvl(k) < 0)}</section></div>`;
}
const place = (e) => e.state?.stored ? 'stored' : e.equipped ? 'readied' : 'stowed';
function gearTab(ch, s) {
  const row = (e) => {
    const it = item(e.item, ch), q = e.quantity ?? 1, drug = s.actions.some((a) => a.action === P + 'use-drug' && a.entry === e.id), count = q !== 1 || (it.fields.bundle || 1) > 1 || it.fields.category === 'pharmaceutical';
    return `<div class="line"><span class="grow">${esc(itemName(e.item, ch))}${it.type === 'armor' ? ` <span class="soft">AC ${it.fields.ac}</span>` : ''}${drug ? '<br>' + btn('drug', 'Use on yourself', e.id, 'text', `id="dr-${esc(e.id)}"`) : ''}</span>${count ? `${btn('qty', '\u2212', e.id + ' -1', 'sq', `aria-label="One less" id="qd-${esc(e.id)}"`)}<b>${q}</b>${btn('qty', '+', e.id + ' 1', 'sq', `aria-label="One more" id="qu-${esc(e.id)}"`)}` : ''}<select id="pl-${esc(e.id)}" data-c="place" data-v="${esc(e.id)}" style="width:104px" aria-label="Where ${esc(itemName(e.item, ch))} is">${[['readied', 'Readied'], ['stowed', 'Stowed'], ['stored', 'Stored'], ['remove', 'Remove']].map(([v, t]) => `<option value="${v}" ${v === place(e) ? 'selected' : ''}>${t}</option>`).join('')}</select></div>`;
  };
  const part = (k, t) => { const l = ch.inventory.filter((e) => place(e) === k); return l.length ? `<h2>${t}</h2><div class="list">${l.map(row).join('')}</div>` : ''; };
  const load = ['', 'Lightly encumbered', 'Heavily encumbered', 'Carrying too much to move'][val(s, 'encumbrance.level')];
  return `<div class="cols"><section>${part('readied', `Readied, ${val(s, 'encumbrance.readied')} of ${val(s, 'encumbrance.readiedLimit')}`)}${part('stored', 'Stored elsewhere')}${load ? `<p class="warn">${load}</p>` : ''}</section><section>${part('stowed', `Stowed, ${val(s, 'encumbrance.stowed')} of ${val(s, 'encumbrance.stowedLimit')}`)}
  <h2>Credits</h2><input id="credits" aria-label="Credits" data-c="field" data-v="credits.current" type="number" min="0" inputmode="numeric" value="${val(s, 'credits.current')}">${adder(ch, ['weapon', 'armor', 'gear'], 'Add gear')}</section></div>`;
}
function adder(ch, types, title) {
  const q = ui.find.toLowerCase(), hits = q ? catalog.filter((c) => types.includes(c.type) && c.name.toLowerCase().includes(q)).slice(0, 12) : [];
  return `<h2>${title}</h2><input id="find" data-i="find" type="search" autocomplete="off" placeholder="Search the free rulebook" aria-label="${title}" value="${esc(ui.find)}"><div id="hits">${hits.map((h) => `<div class="line"><span class="grow">${esc(h.name)} <span class="soft">${h.type}</span></span>${btn('add', 'Add', h.id)}</div>`).join('') || (q ? '<p class="soft">Nothing by that name.</p>' : '')}</div>`;
}
function aboutTab(ch, s) {
  const i = info(ch), facts = [['Origin', i.origin], ['Background', ch.features.filter((f) => item(f.item, ch)?.type === 'background').map((f) => itemName(f.item, ch)).join()], ['Homeworld', i.homeworld], ['Languages', i.languages]].filter((x) => x[1]).map(([k, v]) => `<strong>${k}</strong> ${esc(v)}`).join('<br>');
  const feats = ch.features.filter((f) => ['class', 'focus', 'cyberware'].includes(item(f.item, ch)?.type)).map((f) => {
    const it = item(f.item, ch), pick = f.choices?.skill?.[0]?.option || f.choices?.discipline?.[0]?.option, k = 'f-' + f.id;
    return `<details data-d="${esc(k)}" ${ui.open.has(k) ? 'open' : ''}><summary><span>${esc(itemName(f.item, ch))}${pick ? ` (${esc(cap(String(pick)))})` : ''}${it.type === 'focus' ? ` <span class="soft">level ${f.state?.level || 1}</span>` : ''}</span></summary>${rich(itemText(f.item, ch) || 'No description in the free rules.')}<p>${it.type === 'focus' && (f.state?.level || 1) < (it.fields.maxLevel || 2) ? btn('focusup', 'Raise a level', f.id) : ''} ${it.type !== 'class' ? btn('drop', 'Remove', f.id, 'text') : ''}</p></details>`;
  }).join('');
  const n = (f, label, v, min, max) => `<label class="f">${label}<input type="number" id="e-${f}" data-c="field" data-v="${f}" min="${min}" max="${max}" value="${v}"></label>`;
  const open = (k) => `data-d="${k}" ${ui.open.has(k) ? 'open' : ''}`;
  return `<div class="cols"><section>${pending(s, ch)}${growth(ch, s)}<h2>${esc(i.goal ? 'Goal' : 'Details')}</h2>${i.goal ? `<p>${esc(i.goal)}</p>` : ''}<p>${facts}</p><h2>Class and foci</h2><div class="list">${feats}</div></section>
  <section><h2>World</h2><p class="soft">Sets the colours of this sheet. Its shadow grows as hit points fall.</p><div class="grid g6 worlds">${Object.entries(WORLDS).map(([k, w]) => btn('world', planet(k, 1), k, '', `id="w-${k}" aria-label="${w.name}" title="${w.name}" aria-pressed="${k === world(ch)}"`)).join('')}</div><h2>Look</h2><p class="soft">Changes the sheet for you alone, in this browser.${LOOKS[lookKey()].note ? ` ${LOOKS[lookKey()].note}` : ''}</p><select id="look" data-c="look" aria-label="Look">${Object.entries(LOOKS).map(([k, l]) => `<option value="${k}" ${k === lookKey() ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}</select><h2>Notes</h2><textarea id="notes" data-c="notes" rows="9" aria-label="Notes">${esc(i.notes)}</textarea>
  <details ${open('edit')}><summary>Edit numbers and level</summary><div class="grid g3" style="margin-bottom:10px">${n('level', 'Level', val(s, 'level'), 1, 20)}${n('hp.max', 'Max HP', val(s, 'hp.max'), 1, 200)}${n('xp.current', 'XP', val(s, 'xp.current'), 0, 999)}${ATTRS.map((a) => n(`attributes.${a}.score`, a.toUpperCase(), val(s, `attributes.${a}.score`), 3, 18)).join('')}</div>
  <p class="soft">Changing the level here changes nothing else. Level up, at the top of this tab, also rolls hit points and gives skill points.</p><p class="soft">Skills: \u22121 is untrained.</p><div class="grid g3" style="margin-bottom:12px">${[...SKILLS, ...(val(s, 'effort.max') ? PSY : [])].map((k) => n(`skills.${k}.level`, cap(k), val(s, `skills.${k}.level`), -1, 4)).join('')}</div>${adder(ch, ['focus', 'technique', 'cyberware'], 'Add a focus, technique or cyberware')}</details>
  <details ${open('data')}><summary>Backup, tokens and removal</summary><p class="grid">${store.link ? btn('link', 'Link selected token', '', 'main') : ''}${btn('copy', 'Copy backup')}${btn('del', ui.sure ? 'Press again to remove for good' : 'Remove this character', '', ui.sure ? 'warn' : '')}</p>${store.link ? '<p class="soft">A linked token carries this character\u2019s HP and AC, which the Stat Bubbles extension shows on the map. Initiative rolls go to Owlbear\u2019s Initiative Tracker or Pretty Sordid.</p>' : ''}<label class="f">Restore a backup<textarea id="restore" rows="2" placeholder="Paste it here"></textarea></label><p>${btn('restore', 'Restore')}</p></details></section></div>${credit()}`;
}
function growth(ch, s) {
  const level = val(s, 'level'), xp = val(s, 'xp.current'), next = val(s, 'xp.next'), ready = xp >= next, p = adv.points(s), saved = adv.credits(s), spend = Object.values(p).some(Boolean);
  const kinds = [[p.general, 'for anything'], [p.expert, 'for non-combat skills'], [p.psychic, 'for psychic skills and techniques'], [p.training, 'for the Psychic Training discipline']].filter((x) => x[0]).map(([n, t]) => `${n} ${t}`).join(', ');
  return `<h2>Level ${level}</h2>${level < 20 ? `<p class="soft">${xp} of ${next} XP for level ${level + 1}.${ready ? '' : ' Your GM can call for a level before then.'}</p>${btn('levelup', `Level up to ${level + 1}`, '', ready ? 'main' : '', 'id="levelup"')}` : ''}
  ${spend || saved.length ? `<h2>Skill points</h2><p>${kinds ? `To spend: ${kinds}.` : ''}${saved.length ? ` Saved toward ${saved.map(([k, n]) => `${cap(k)}: ${n}`).join(', ')}.` : ''}</p>${spend ? `<div class="grid ${p.general || p.psychic || p.training ? 'g2' : ''}">${btn('buyskill', 'Raise a skill', '', 'main', 'id="buyskill"')}${p.general ? btn('buyattr', 'Raise an attribute', '', '', 'id="buyattr"') : ''}${val(s, 'psionics.access') !== 'none' && (p.general || p.psychic || p.training) ? btn('buytech', 'Learn a technique', '', '', 'id="buytech"') : ''}</div>` : ''}` : ''}`;
}
const credit = () => `<footer><p>${esc(CREDIT)}</p><p>${esc(NOTICE)}</p></footer>`;
function pending(s, ch) {
  return (s.pending || []).map((p) => {
    const r = options(ch, p.path), list = Array.isArray(r) ? r : r.options || [], f = ch.features.find((x) => x.id === p.path.entry);
    return `<div class="card" style="margin-top:16px"><label class="f">Choose the ${esc(p.id || p.path.choice.at(-1))} for ${esc(f ? itemName(f.item, ch) : 'this character')}<select id="ch-${esc(p.path.entry || 'x')}" data-c="choose" data-v="${esc(JSON.stringify(p.path))}"><option value="">Not chosen yet</option>${list.map((o) => { const v = o.option ?? o.id ?? o.value; return `<option value="${esc(v)}">${esc(String(v).includes(':') ? itemName(v, ch) : cap(String(v)))}</option>`; }).join('')}</select></label></div>`;
  }).join('');
}
function report() {
  const r = ui.report; if (!r || r.id !== cur) return '';
  const off = r.checks.filter((c) => !c.same);
  return `<div class="card" style="margin-top:16px"><h3>${r.checks.length - off.length} of ${r.checks.length} numbers match the PDF</h3>${off.map((c) => `<p><span class="warn">${esc(c.what)}</span>: the PDF says ${c.pdf}, the rules give ${c.rules}.</p>`).join('')}${r.missing.length ? `<p class="soft">Kept as custom entries: ${esc(r.missing.join(', '))}.</p>` : ''}${r.kept ? '<p class="soft">This replaced the older sheet. Current HP and System Strain were kept.</p>' : ''}${btn('okreport', 'Done', '', 'text')}</div>`;
}
const logTab = () => `<h2>Rolls</h2>${ui.log.length ? `<div class="list log">${ui.log.map((r) => `<div class="line"><span class="n">${esc(r.total)}</span><span class="grow"><strong>${esc(r.who)}</strong> ${esc(r.title)}${r.extra ? `<br>${esc(r.extra)}` : ''}<br><span class="soft">${esc(r.detail)}</span></span><span class="soft">${new Date(r.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</span></div>`).join('')}</div>` : '<p class="soft">Nothing rolled yet.</p>'}`;
const style = (c) => Object.entries(vars(world(c))).map(([k, v]) => `${k}:${v}`).join(';');
function partyTab() {
  return `<h2>Party</h2>${isGM() ? `<label class="chip"><input type="checkbox" id="quiet" data-c="quiet" ${ui.quiet ? 'checked' : ''}>Keep my rolls private</label>` : ''}<div class="cols">${Object.values(chars).sort((a, b) => displayName(a).localeCompare(displayName(b))).map((c) => {
    const s = sheetOf(c), hp = val(s, 'hp.current'), max = val(s, 'hp.max'), e = val(s, 'effort.max');
    return `<div class="card mate" style="${style(c)}">${orb(c, s, 'mini')}<div><div class="row"><h3 class="grow">${esc(displayName(c))}</h3>${btn('open', 'Open', c.id, 'text')}</div><div class="row">${btn('hp', `<strong>${hp} / ${max} HP</strong>`, c.id, 'grow' + (hp === 0 ? ' warn' : ''))}<span class="grow">AC ${val(s, 'ac.advanced')}${val(s, 'ac.value') !== val(s, 'ac.advanced') ? ` (${val(s, 'ac.value')} low-tech)` : ''}</span></div><p class="soft" style="margin:8px 0 0">Physical ${val(s, 'saves.physical')}, Evasion ${val(s, 'saves.evasion')}, Mental ${val(s, 'saves.mental')}. Strain ${val(s, 'strain.total')}/${val(s, 'strain.max')}${e ? `. Effort ${val(s, 'effort.available')}/${e}` : ''}. Notice ${num(val(s, 'skills.notice.level') + val(s, 'attributes.wis.mod'))}</p></div></div>`;
  }).join('')}</div><h2>End the scene for everyone</h2><div class="grid g2">${btn('allscene', 'End scene')}${btn('allrest', 'Night\u2019s rest')}</div>`;
}
const PICK = 'ember';
function picker() {
  const list = Object.values(chars);
  return `<main class="arrive">${planet(PICK, .8, { cls: 'vast' })}<div class="empty"><h1>${list.length ? 'Who are you playing?' : 'Bring in a character'}</h1>${list.length ? `<div class="grid" style="margin-bottom:24px">${list.map((c) => btn('open', `${planet(world(c), litOf(sheetOf(c)), { cls: 'mini' })}<span>${esc(displayName(c))}</span>`, c.id, 'pickme', `style="${style(c)}"`)).join('')}</div>` : ''}<p>Choose the character PDF. The sheet reads the numbers from it and checks them against the rules.</p><label class="btn">${ui.busy ? 'Reading…' : 'Choose PDF'}<input type="file" id="file" data-c="file" accept=".pdf,application/pdf" multiple></label><p class="soft" style="margin-top:12px">${store.kind === 'room' ? 'Characters are saved in this Owlbear room, where everyone in it can open them.' : 'Characters are saved in this browser only.'}</p><details><summary>Restore a backup instead</summary><textarea id="restore" rows="3" aria-label="Backup text" placeholder="Paste it here"></textarea><p>${btn('restore', 'Restore')}</p></details>${credit()}</div></main>`;
}

/* ---------- drawing ---------- */
function strip(noRoll) {
  const r = noRoll ? null : ui.result, ch = r && chars[r.char], again = r?.again && ch && r.char === cur && (has(ch, 'classes.expert') || has(ch, 'partial-classes.expert')) && !PSY.includes(r.again.skill) && !val(sheetOf(ch), 'scene.expertReroll');
  return `${ui.msg ? `<div class="msg" role="status"><span>${esc(ui.msg.text)}</span>${ui.msg.undo ? btn('undo', 'Undo') : ''}${btn('nomsg', 'Close')}</div>` : ''}${r ? `<div class="result ${r.bad ? 'bad' : ''} ${r.fresh ? 'fresh' : ''}" role="status"><span class="die d${r.sides || 20}"><b>${esc(r.total)}</b></span><p><strong>${r.char === cur ? '' : esc(r.who) + ': '}${esc(r.title)}</strong>${r.extra ? `<br><strong>${esc(r.extra)}</strong>` : ''}<br>${esc(r.detail)}</p>${again ? btn('again', 'Reroll', '', '', 'id="again"') : btn('noresult', '\u00d7', '', 'x', 'id="noresult" aria-label="Clear this roll"')}</div>` : ''}`;
}
let drawn = '';
const paint = (k) => { for (const [p, v] of Object.entries(vars(k))) document.documentElement.style.setProperty(p, v); };
function render() {
  const f = document.activeElement, fid = f?.id, old = app.querySelector('main'), top = old?.scrollTop || 0, sel = f?.selectionStart;
  if (!me() || ui.adding) { paint(PICK); app.innerHTML = picker().replace('<main class="arrive">', `<main class="arrive">${Object.keys(chars).length && me() ? btn('back', 'Back', '', 'text') : ''}`) + strip(true); drawn = ''; return; }
  const ch = me(), s = sheetOf(ch); paint(world(ch));
  const many = isGM() || (store.kind !== 'room' && Object.keys(chars).length > 1);
  if (ui.tab === 'party' && !many) ui.tab = 'play';
  const body = { play: playTab, skills: skillsTab, gear: gearTab, about: aboutTab, log: logTab, party: partyTab }[ui.tab](ch, s);
  app.innerHTML = `${header(ch, s)}<main>${body}</main>${strip()}<nav>${TABS.filter((t) => t[0] !== 'party' || many).map(([k, t, d]) => btn('tab', `${icon(d)}<span>${t}</span>`, k, '', `id="tab-${k}" ${k === ui.tab ? 'aria-current="page"' : ''}`)).join('')}</nav>`;
  if (ui.result) ui.result.fresh = false;
  if (drawn === ui.tab + cur) app.querySelector('main').scrollTop = top;
  drawn = ui.tab + cur;
  if (fid) { const n = document.getElementById(fid); if (n) { n.focus({ preventScroll: true }); if (sel != null && n.type !== 'number') try { n.setSelectionRange(sel, sel); } catch {} } }
}
// Someone else's change must not wipe what is being typed here.
function renderQuietly() {
  const f = document.activeElement;
  if (f && app.contains(f) && /^(INPUT|TEXTAREA|SELECT)$/.test(f.tagName) && !/checkbox|file/.test(f.type)) { f.addEventListener('blur', () => setTimeout(render), { once: true }); return; }
  render();
}

/* ---------- hit point dialog ---------- */
function hpDialog(id) {
  let n = '';
  const d = document.createElement('dialog'); const s = sheetOf(chars[id]);
  d.setAttribute('aria-label', 'Change hit points');
  d.innerHTML = `<h3>${esc(displayName(chars[id]))}, ${val(s, 'hp.current')} of ${val(s, 'hp.max')} HP</h3><div class="amt" aria-live="polite">0</div><div class="grid g3">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((k) => `<button type="button" data-n="${k}">${k}</button>`).join('')}<button type="button" data-n="c">Clear</button><button type="button" data-n="0">0</button><button type="button" data-n="x">Cancel</button></div><div class="grid g2" style="margin-top:8px"><button type="button" class="main" data-n="dmg">Damage</button><button type="button" data-n="heal">Heal</button></div>`;
  const press = (k) => {
    if (/^\d$/.test(k)) n = String(+(n + k)).slice(0, 3);
    else if (k === 'c') n = '';
    else {
      d.close(); const v = +n || 0;
      if (k !== 'x' && v && chars[id]) { const r = run(chars[id], k === 'dmg' ? 'take-damage' : 'heal', { amount: v }); commit(r.ch, `${displayName(r.ch)} ${k === 'dmg' ? 'took' : 'healed'} ${v}.`); }
      return;
    }
    d.querySelector('.amt').textContent = n || '0';
  };
  d.addEventListener('click', (e) => { const b = e.target.closest('[data-n]'); if (b) press(b.dataset.n); });
  d.addEventListener('keydown', (e) => { if (/^\d$/.test(e.key)) press(e.key); if (e.key === 'Backspace') { n = n.slice(0, -1); d.querySelector('.amt').textContent = n || '0'; } });
  d.addEventListener('close', () => d.remove());
  document.body.append(d); d.showModal(); d.querySelector('[data-n="1"]').focus();
}

/* ---------- levels, foci and skill points ---------- */
// A list to choose one thing from, or a plain question without options. Gives the choice, or null.
function pick({ title, text = '', options, ok = 'Choose' }) {
  return new Promise((done) => {
    const d = document.createElement('dialog'); let out = null, group = null;
    d.className = 'choose'; d.setAttribute('aria-label', title);
    d.innerHTML = `<h3>${esc(title)}</h3>${text ? `<p class="soft">${esc(text)}</p>` : ''}${options ? `<div class="opts">${options.map((o) => `${o.group && o.group !== group ? `<h4>${esc(group = o.group)}</h4>` : ''}<label class="opt"><input type="radio" name="opt" value="${esc(o.id)}" ${o.off ? 'disabled' : ''}><span><b>${esc(o.name)}</b>${o.tag ? ` <span class="soft">${esc(o.tag)}</span>` : ''}${o.text ? `<span class="more">${rich(o.text)}</span>` : ''}</span></label>`).join('')}</div>` : ''}<div class="grid g2"><button type="button" data-k="no">Cancel</button><button type="button" class="main" data-k="ok" ${options ? 'disabled' : ''}>${esc(ok)}</button></div>`;
    const go = d.querySelector('[data-k=ok]');
    d.addEventListener('change', () => { go.disabled = false; });
    d.addEventListener('click', (e) => { const k = e.target.closest('[data-k]')?.dataset.k; if (!k) return; if (k === 'ok') out = options ? d.querySelector('input:checked').value : true; d.close(); });
    d.addEventListener('close', () => { d.remove(); done(out); });
    document.body.append(d); d.showModal(); (d.querySelector('input:enabled') || go).focus();
  });
}
// What the engine asks along the way: a focus's own pick, its bonus skill, or a free technique.
function asker(ch, title) {
  return (need) => {
    const s = sheetOf(ch), skillish = need.options.every((o) => !o.includes(':'));
    const text = need.step === 'technique' ? 'The new psychic skill level comes with a free technique.' : skillish ? 'You get this focus, and a free skill comes with it. Which one?' : 'Pick one.';
    return pick({ title, text, options: need.options.map((o) => skillish ? { id: o, name: cap(o), tag: bonus(s, o) } : { id: o, name: itemName(o, ch), tag: techTag(o, ch), text: itemText(o, ch) }) });
  };
}
const techTag = (id, ch) => { const f = item(id, ch)?.fields; return f?.discipline ? `${cap(f.discipline)} ${f.level}` : ''; };
function bonus(s, k) {
  const from = val(s, `skills.${k}.level`); let to = from, left = 3 + (val(s, `skills.${k}.credit`) || 0);
  while (to < 4 && left >= to + 2) { left -= to + 2; to++; }
  const now = from < 0 ? 'untrained' : from;
  return `${to > from ? `${now} becomes ${to}` : `stays at ${now}`}${left ? `, with ${left} skill point${left > 1 ? 's' : ''} left over ${to >= 4 ? 'to spend elsewhere' : `toward ${to + 1}`}` : ''}`;
}
// Says which skills a set of changes moved.
function moved(a, b) {
  const [s, t] = [sheetOf(a), sheetOf(b)];
  return [...SKILLS, ...PSY].map((k) => {
    const f = (x, y) => val(x, `skills.${k}.${y}`) || 0, l = f(t, 'level'), same = l === f(s, 'level'), c = f(t, 'credit');
    return same && c === f(s, 'credit') ? '' : ` ${cap(k)} ${same ? 'stays at' : 'is now'} ${l < 0 ? 'untrained' : l}${c ? `, with ${c} point${c > 1 ? 's' : ''} saved toward it` : ''}.`;
  }).join('');
}
// Someone else may have changed the character while a dialog was open, so the changes go on the latest copy.
function grow(id, level, changes, note, grant) {
  const ch = chars[id]; if (!ch) throw new Error('This character was removed.');
  if (val(sheetOf(ch), 'level') !== level) throw new Error('Someone changed this character\u2019s level meanwhile, so nothing was applied. Try again.');
  let next = change(ch, changes); if (grant) next = adv.noteGrant(next, grant);
  commit(next, note + moved(ch, next));
}
const raise = (ch, entry, note) => { const r = adv.raiseFocus(ch, entry); grow(ch.id, val(sheetOf(ch), 'level'), r.changes, note, r.grant); };
const skillsOf = (f, ch) => {
  const k = item(f.item, ch).fields.skill, chosen = f.choices?.skill?.[0]?.option || f.choices?.discipline?.[0]?.option;
  return { 'punch-or-stab': ['punch', 'stab'], 'any-combat': ['punch', 'shoot', 'stab'], chosen: chosen ? [chosen] : [], none: [] }[k] || (k ? [k] : []);
};
async function dropFeature(entry) {
  const ch = me(), f = ch.features.find((x) => x.id === entry), level = val(sheetOf(ch), 'level');
  if (item(f.item, ch)?.type !== 'focus') return apply([{ type: 'removeItem', entry }], 'Removed.');
  const name = itemName(f.item, ch); let grant = adv.grantOf(ch, entry);
  if (!grant || grant.unknown) {
    // Nothing says whether this focus raised a skill here, so ask before lowering one.
    const s = sheetOf(ch), list = skillsOf(f, ch).filter((k) => val(s, `skills.${k}.level`) >= 0 || val(s, `skills.${k}.credit`));
    if (list.length) {
      const k = await pick({ title: `Remove ${name}`, ok: 'Remove focus', text: 'The sheet has no record of which skill this focus raised. Lower one now?', options: [
        ...list.map((x) => ({ id: x, name: `Lower ${cap(x)}`, tag: drop(s, x) })), { id: 'none', name: 'Leave my skills alone' }] });
      if (!k) return;
      if (k !== 'none') grant = { ...grant, skill: k, points: 3 };
    }
  }
  const now = chars[ch.id]; if (!now?.features.some((x) => x.id === entry)) throw new Error('This focus is already gone.');
  if (val(sheetOf(now), 'level') !== level) throw new Error('Someone changed this character\u2019s level meanwhile, so nothing was applied. Try again.');
  const next = adv.dropGrant(change(now, adv.removeFocus(now, entry, grant)), entry);
  commit(next, `Removed ${name}.` + moved(now, next));
}
function drop(s, k) {
  const say1 = (l) => l < 0 ? 'untrained' : l, from = val(s, `skills.${k}.level`), to = adv.lowered(s, k, 3);
  return `${to.level === from ? `stays at ${say1(from)}` : `${say1(from)} becomes ${say1(to.level)}`}${to.credit ? `, with ${to.credit} skill point${to.credit > 1 ? 's' : ''} saved toward ${to.level + 1}` : ''}`;
}
async function addFocus(id) {
  const ch = me(), level = val(sheetOf(ch), 'level'), name = itemName(id), old = adv.held(ch, id);
  if (old) {
    if (adv.focusLevel(old) >= adv.maxLevel(id, ch)) throw new Error(`${name} is already at its highest level.`);
    return raise(ch, old.id, `${name} raised to level ${adv.focusLevel(old) + 1}.`);
  }
  const ask = asker(ch, name), skill = item(id).fields.skill; let how = null;
  if (skill !== 'none') {
    // Look ahead at what the engine would ask, so one question covers which skill and whether to raise it.
    let list = [skill]; await adv.gainFocus(ch, id, (need) => { list = need.options; return null; });
    const s = sheetOf(ch);
    how = await pick({ title: name, ok: 'Add focus', text: 'You get this focus either way. It also comes with a free skill.', options: [
      ...list.map((k) => k === 'chosen' ? { id: k, name: 'Raise its skill' } : { id: k, name: `Raise ${cap(k)}`, tag: bonus(s, k) }),
      { id: 'none', name: 'Don\u2019t raise a skill', tag: 'my numbers already include it' }] });
    if (!how) return;
  }
  const r = how === 'none' ? adv.plainFocus(ch, id) : await adv.gainFocus(ch, id, (need) => need.options.includes(how) ? how : ask(need));
  if (r) grow(ch.id, level, r.changes, `Added ${name}.`, r.grant);
}
async function levelUp() {
  const ch = me(), s = sheetOf(ch), level = val(s, 'level'), next = level + 1; let first = { changes: [] }, got = '';
  if (adv.FOCUS_LEVELS.includes(next)) {
    const up = ch.features.filter((f) => item(f.item, ch)?.type === 'focus' && adv.focusLevel(f) < adv.maxLevel(f.item, ch));
    const v = await pick({ title: `Level ${next}: choose a focus`, ok: 'Continue', options: [
      ...up.map((f) => { const p = f.choices?.skill?.[0]?.option || f.choices?.discipline?.[0]?.option; return { id: 'up ' + f.id, group: 'Raise one you have', name: itemName(f.item, ch) + (p ? ` (${cap(String(p))})` : ''), tag: `to level ${adv.focusLevel(f) + 1}`, text: itemText(f.item, ch) }; }),
      ...adv.openFoci(ch).map((id) => ({ id: 'new ' + id, group: 'Take a new one', name: itemName(id), text: itemText(id) }))] });
    if (!v) return;
    const id = v.slice(v.indexOf(' ') + 1);
    if (v.startsWith('up ')) { first = adv.raiseFocus(ch, id); const f = up.find((x) => x.id === id); got = ` ${itemName(f.item, ch)} is now level ${adv.focusLevel(f) + 1}.`; }
    else { first = await adv.gainFocus(ch, id, asker(ch, itemName(id))); got = ` Added ${itemName(id)}.`; }
    if (!first) return;
  }
  if (!await pick({ title: `Level up to ${next}`, ok: 'Level up', text: `Rolls ${next}d6 for new maximum hit points, which go up by at least 1, and gives this level\u2019s skill points to spend.` })) return;
  if (!chars[ch.id]) throw new Error('This character was removed.');
  const base = change(chars[ch.id], first.changes), r = await adv.levelUp(base), changes = [...first.changes, ...r.changes];
  const was = val(sheetOf(base), 'hp.max'), after = sheetOf(change(base, r.changes)), max = val(after, 'hp.max'), con = val(after, 'attributes.con.mod'), l = r.log[0];
  grow(ch.id, level, changes, `Now level ${next}.${got}`, first.grant);
  const { msg } = ui;
  show({ char: ch.id, title: `Level ${next}, maximum hit points`, total: max, sides: 6, detail: `${dice(l)}${con ? `, ${num(con)} on each` : ''}`, extra: `Was ${was}${max === was + 1 ? ', and always rises by at least 1' : ''}` });
  ui.msg = msg; render(); // the roll clears the message, and this one carries Undo
}
async function purchase(title, list, act, note) {
  const ch = me(), level = val(sheetOf(ch), 'level');
  const v = await pick({ title, ok: 'Spend', options: [...list.filter((o) => !o.off), ...list.filter((o) => o.off)] });
  const changes = v && await act(ch, v);
  if (changes) grow(ch.id, level, changes, note(v));
}
const cost = (o) => o.why || (o.cost ? `costs ${o.cost}` : 'paid from saved points');

/* ---------- import and backup ---------- */
async function importFiles(files) {
  ui.busy = true; render();
  const bad = []; let last;
  const { pdfText, parse, toCharacter } = await import('./pdf.js');
  for (const file of files) {
    try {
      const c = parse(await pdfText(new Uint8Array(await file.arrayBuffer())));
      const id = 'pc-' + (c.name.normalize('NFD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'unnamed');
      const old = chars[id], r = toCharacter(c, id);
      if (old) {
        const o = sheetOf(old); r.ch = change(r.ch, [set('hp.current', Math.min(val(o, 'hp.current'), val(sheetOf(r.ch), 'hp.max'))), set('strain.current', val(o, 'strain.current'))]);
      }
      const taken = Object.values(chars).filter((x) => x.id !== id).map(world), first = worldKey(id);
      r.ch = setInfo(r.ch, { world: old ? world(old) : taken.includes(first) ? Object.keys(WORLDS).find((k) => !taken.includes(k)) || first : first });
      ui.undo.push({ ch: old, id }); chars[id] = r.ch; store.save(r.ch);
      last = { id, checks: r.checks, missing: r.missing, kept: !!old };
    } catch (e) { bad.push(`${file.name}: ${e.message}`); }
  }
  ui.busy = false;
  if (last) { ui.report = last; ui.adding = false; ui.tab = 'play'; choose(last.id); }
  if (bad.length) say(bad.join(' '));
  render();
}
function restore() {
  const t = document.getElementById('restore').value.trim();
  try {
    const ch = JSON.parse(t); if (!ch.id || !Array.isArray(ch.features)) throw 0; sheetOf(ch); val(sheetOf(ch), 'hp.max');
    ui.adding = false; cur = ch.id; commit(ch, `Restored ${displayName(ch)}.`); choose(ch.id); render();
  } catch { say('That is not a backup from this sheet.'); render(); }
}
function choose(id) { cur = id; ui.sure = false; ui.adding = false; ui.skill = null; ui.mod = ui.atkMod = 0; ui.situ = {}; local.set(store.keys.mine, id); }

/* ---------- events ---------- */
const acts = {
  world: (v) => commit(setInfo(me(), { world: v })),
  tab: (v) => { ui.tab = v; ui.find = ''; ui.sure = false; render(); },
  open: (v) => { choose(v); ui.tab = 'play'; render(); }, back: () => { ui.adding = false; render(); },
  hp: (v) => hpDialog(v),
  strain: (v) => { const s = sheetOf(me()), n = val(s, 'strain.current') + +v; if (n < 0) return; if (val(s, 'strain.permanent') + n > val(s, 'strain.max')) { say('System Strain is at its limit, which is Constitution.'); return render(); } apply([set('strain.current', n)]); },
  save: rollSave, init: rollInit, attack,
  reload: (v) => { const r = run(me(), 'reload', {}, {}, v), spent = me().inventory.some((e, i) => e.quantity !== r.ch.inventory[i]?.quantity); commit(r.ch, spent ? 'Reloaded, one used.' : 'Reloaded. No matching ammo or cell in your gear to use up.'); },
  atkmod: (v) => { ui.atkMod += +v; render(); }, mod: (v) => { ui.mod += +v; render(); },
  skill: (v) => { ui.skill = ui.skill === v ? null : v; ui.mod = 0; ui.situ = {}; render(); },
  roll: (v) => rollSkill(...v.split(' ')),
  again: () => { const a = ui.result.again; rollSkill(a.skill, a.attribute, a); },
  scene: () => commit(run(me(), 'end-scene').ch, 'Scene ended. Scene Effort and once-a-scene abilities are back.'),
  rest: () => commit(run(me(), 'rest').ch, 'Rested. HP up by level, one System Strain gone, Effort back.'),
  allscene: () => all('end-scene', 'Scene ended for the party.'), allrest: () => all('rest', 'The party rested.'),
  effort: (v) => commit(run(me(), 'commit-effort', { until: v }).ch),
  effortback: () => { const s = sheetOf(me()), k = val(s, 'effort.scene') ? 'effort.scene' : 'effort.day'; apply([set(k, val(s, k) - 1)]); },
  tech: (v) => { const a = sheetOf(me()).actions[+v]; const r = run(me(), a.action.slice(P.length), {}, {}, a.source ? { entry: a.entry, source: a.source } : a.entry); commit(r.ch); },
  drug: (v) => { const r = run(me(), 'use-drug', {}, {}, v), h = r.log[0]; commit(r.ch, r.outcome.result === 'failed' ? 'It fails: System Strain would pass Constitution. The dose is spent.' : h ? `Healed ${h.total}.` : 'Dose used.'); },
  qty: (v) => { const i = v.lastIndexOf(' '), id = v.slice(0, i), e = me().inventory.find((x) => x.id === id); if ((e.quantity ?? 1) + +v.slice(i) >= 0) apply([{ type: 'adjustQuantity', entry: id, by: +v.slice(i) }]); },
  add: (v) => item(v).type === 'focus' ? addFocus(v) : apply([addItem(me(), v)], `Added ${itemName(v)}.`),
  drop: dropFeature,
  focusup: (v) => raise(me(), v, 'Focus raised.'),
  levelup: levelUp,
  buyskill: () => purchase('Raise a skill', adv.skillPrices(sheetOf(me())).map((o) => ({ id: o.id, name: cap(o.id), tag: o.from >= 4 ? o.why : `${num(o.from)} to ${num(o.from + 1)}, ${cost(o)}`, off: !!o.why })), (ch, v) => adv.raiseSkill(ch, v, asker(ch, cap(v))), () => 'Points spent.'),
  buyattr: () => purchase('Raise an attribute', adv.attributePrices(sheetOf(me())).map((o) => ({ id: o.id, name: o.id.toUpperCase(), tag: `${o.from} to ${o.from + 1}, ${cost(o)}`, off: !!o.why })), adv.raiseAttribute, (v) => `${v.toUpperCase()} raised by 1.`),
  buytech: () => { const list = adv.techniquePrices(me(), sheetOf(me()), catalog); if (!list.length) throw new Error('No technique left to learn at your psychic skill levels.'); return purchase('Learn a technique', list.map((o) => ({ id: o.id, name: o.name, tag: `${cap(o.discipline)} ${o.level}, ${cost(o)}`, text: itemText(o.id), off: !!o.why })), adv.learnTechnique, (v) => `Learned ${itemName(v)}.`); },
  link: async () => { const n = await store.link(me()); say(`Linked ${n} token${n === 1 ? '' : 's'}.`); render(); },
  copy: async () => { const t = JSON.stringify(me()); try { await navigator.clipboard.writeText(t); say('Backup copied. Paste it somewhere safe.'); } catch { const r = document.getElementById('restore'); r.value = t; r.select(); say('Copying is blocked here. The backup is selected in the box below, so copy it from there.'); app.querySelector('.msg')?.remove(); return; } render(); },
  del: () => { if (!ui.sure) { ui.sure = true; return render(); } const id = cur; ui.undo.push({ ch: chars[id], id }); say(`Removed ${displayName(chars[id])}.`, true); delete chars[id]; store.remove(id); cur = Object.keys(chars)[0] || null; ui.sure = false; ui.tab = 'play'; render(); },
  restore, okreport: () => { ui.report = null; render(); }, nomsg: () => { ui.msg = null; render(); }, noresult: () => { ui.result = null; render(); },
  undo: () => { const u = ui.undo.pop(); ui.msg = null; if (u) { if (u.ch) { chars[u.id] = u.ch; store.save(u.ch); cur ??= u.id; } else { delete chars[u.id]; store.remove(u.id); } } render(); },
};
function all(action, note) { for (const c of Object.values(chars)) { const ch = run(c, action).ch; chars[c.id] = ch; store.save(ch); } say(note); render(); }
const changes = {
  who: (e) => { if (e.value === '+') { ui.adding = true; } else choose(e.value); render(); },
  file: (e) => e.files.length && importFiles([...e.files]),
  situ: (e) => { ui.situ[e.dataset.v] = e.checked; }, burst: (e) => { ui.burst[e.dataset.v] = e.checked; }, quiet: (e) => { ui.quiet = e.checked; },
  ac: (e) => { ui.ac = e.value.replace(/\D/g, ''); e.value = ui.ac; },
  flag: (e) => apply([set(e.dataset.v, e.checked)]),
  look: async (e) => {
    const k = e.value;
    if (!await wear(k)) return;
    if (!local.set('look', k)) say('This browser is not keeping settings, so the look lasts until you close the sheet.');
    store.fit?.(k);
    render();
  },
  notes: (e) => commit(setInfo(me(), { notes: e.value.slice(0, 6000) })),
  choose: (e) => { if (e.value) apply([{ type: 'choose', path: JSON.parse(e.dataset.v), option: e.value }], 'Chosen.'); },
  place: (e) => {
    const id = e.dataset.v, v = e.value;
    if (v === 'remove') return apply([{ type: 'removeItem', entry: id }], 'Removed.');
    apply([{ type: 'setState', entry: id, key: 'stored', value: v === 'stored' }, { type: 'equip', entry: id, equipped: v === 'readied' }]);
  },
  field: (e) => {
    const f = e.dataset.v, s = sheetOf(me()); let v = parseInt(e.value, 10);
    if (Number.isNaN(v)) return render();
    v = Math.max(+e.min || (e.min === '' ? v : +e.min), e.max === '' ? v : Math.min(+e.max, v));
    if (f === 'hp.max') { const r = Math.max(1, v - (val(s, 'hp.perLevel') || 0) * val(s, 'level')); const ch = change(me(), [set('hp.rolled', r)]); return commit(change(ch, [set('hp.current', Math.min(val(s, 'hp.current'), val(sheetOf(ch), 'hp.max')))])); }
    apply([set(f, v)]);
  },
};
const guard = async (f) => { try { await f(); } catch (e) { say(e?.message || 'That did not work.'); render(); } };
app.addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (b && !b.disabled) guard(() => acts[b.dataset.a](b.dataset.v)); });
app.addEventListener('change', (e) => { const c = e.target.dataset?.c; if (c) guard(() => changes[c](e.target)); });
app.addEventListener('input', (e) => {
  if (e.target.id === 'ac') ui.ac = e.target.value.replace(/\D/g, '');
  if (e.target.id === 'find') { ui.find = e.target.value; render(); }
});
app.addEventListener('toggle', (e) => { const k = e.target.dataset?.d; if (k) ui.open[e.target.open ? 'add' : 'delete'](k); }, true);
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', (e) => { e.preventDefault(); const f = [...e.dataTransfer.files].filter((x) => /\.pdf$/i.test(x.name)); if (f.length) guard(() => importFiles(f)); });

async function start() {
  store = inRoom ? await roomStore() : localStore();
  ui.log = local.get(store.keys.log, []);
  chars = await store.load(); ui.role = store.role;
  if (!inRoom && !Object.keys(chars).length) {
    // A private copy may ship with a party beside it. The public build has none.
    try { const r = await fetch('./party.json'); if (r.ok) for (const c of await r.json()) chars[c.id] = c; } catch {}
  }
  if (lookKey() !== 'classic') {
    store.fit?.(lookKey());
    await wear(lookKey()).catch((e) => say(e.message));
  }
  const mine = local.get(store.keys.mine);
  cur = chars[mine] ? mine : inRoom ? null : Object.keys(chars)[0] || null;
  store.onChars((c) => { chars = c; if (cur && !chars[cur]) cur = null; renderQuietly(); });
  store.onRoll((r) => { record(r); if (ui.tab === 'log') renderQuietly(); });
  store.onRole((r) => { if (r !== ui.role) { ui.role = r; renderQuietly(); } });
  if (inRoom) {
    store.onError((t) => { say(t); renderQuietly(); });
    addEventListener('pagehide', () => store.flush()); document.addEventListener('visibilitychange', () => document.hidden && store.flush());
  }
  render();
}
start().catch((e) => { app.innerHTML = '<p class="boot">The sheet could not start. Reload to try again.</p>'; console.error(e); });
