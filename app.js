import * as db from './db.js';

// ---------- Konfiguration ----------

// Kategorien: neue Arten von Übungen hier ergänzen (Felder pro Satz).
const CATS = {
  strength: { label: 'Kraft', fields: [{ k: 'w', unit: 'kg' }, { k: 'r', unit: 'Wdh' }], sep: '×' },
  cardio: { label: 'Cardio', fields: [{ k: 'time', unit: 'min' }, { k: 'dist', unit: 'km' }, { k: 'speed', unit: 'km/h' }] },
};
const DAY_START_HOUR = 4;          // Ein Trainingstag geht von 04:00 bis 04:00.
const END_GAP_MS = 30 * 60 * 1000; // 30 min ohne Eintrag = Training beendet.
const DEFAULT_BACKUP_DAYS = 7;
const WEEKDAYS = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

// ---------- Zustand ----------

const S = {
  exercises: new Map(),
  workouts: new Map(),
  presets: new Map(),
  tickets: new Map(),
  meta: {},
  shownDate: null,       // Datum der aktuell angezeigten Heute-Seite
  backupSnoozed: false,  // Banner für diese Sitzung ausgeblendet
  openTools: new Set(),  // Karten, deren Bearbeiten-Leiste (⋯) offen ist
};

// ---------- Hilfsfunktionen ----------

const $ = (sel, root = document) => root.querySelector(sel);
const pad = (n) => String(n).padStart(2, '0');
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseYmd = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const logicalDate = (d = new Date()) => ymd(new Date(d.getTime() - DAY_START_HOUR * 3600e3));
const hm = (ms) => { const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const fmtNum = (n) => (n == null ? '' : String(n).replace('.', ','));
const parseNum = (s) => {
  const v = String(s).trim().replace(',', '.');
  if (v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const fmtDur = (ms) => {
  const min = Math.round(ms / 60000);
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${pad(min % 60)} min`;
};
const fmtDate = (s, withYear = false) => {
  const d = parseYmd(s);
  return `${WEEKDAYS[d.getDay()]} ${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${withYear ? d.getFullYear() : ''}`;
};
const filled = (set) => Object.entries(set).some(([k, v]) => k !== 't' && v != null);
const catOf = (exId) => CATS[S.exercises.get(exId)?.cat] || CATS.strength;
const exName = (exId) => S.exercises.get(exId)?.name ?? '(gelöschte Übung)';
const byName = (a, b) => a.name.localeCompare(b.name, 'de');

function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k in el) el[k] = v;
    else el.setAttribute(k, v);
  }
  for (const c of kids.flat()) {
    if (c == null || c === false) continue;
    el.append(c.nodeType ? c : document.createTextNode(c));
  }
  return el;
}

function toast(msg) {
  const t = h('div', { class: 'toast' }, msg);
  document.body.append(t);
  setTimeout(() => t.remove(), 2000);
}

function fmtSet(set, cat) {
  if (cat === CATS.strength) return `${fmtNum(set.w) || '–'}×${fmtNum(set.r) || '–'}`;
  return cat.fields.filter((f) => set[f.k] != null).map((f) => `${fmtNum(set[f.k])} ${f.unit}`).join(', ');
}

// ---------- Daten ----------

async function loadAll() {
  const [ex, wo, pr, meta, ti] = await Promise.all(['exercises', 'workouts', 'presets', 'meta', 'tickets'].map(db.getAll));
  S.tickets = new Map(ti.map((t) => [t.id, t]));
  S.exercises = new Map(ex.map((e) => [e.id, e]));
  S.workouts = new Map(wo.map((w) => [w.date, w]));
  S.presets = new Map(pr.map((p) => [p.id, p]));
  S.meta = Object.fromEntries(meta.map((m) => [m.key, m.value]));
}

function setMeta(key, value) {
  S.meta[key] = value;
  db.put('meta', { key, value });
}

function getWorkout(date) {
  return S.workouts.get(date) || { date, items: [] };
}

function saveWorkout(w) {
  if (!w.items.length) {
    S.workouts.delete(w.date);
    db.del('workouts', w.date);
  } else {
    S.workouts.set(w.date, w);
    db.put('workouts', w);
  }
}

function saveExercise(ex) {
  S.exercises.set(ex.id, ex);
  db.put('exercises', ex);
}

function savePreset(p) {
  S.presets.set(p.id, p);
  db.put('presets', p);
}

const hasSets = (w) => !!w && w.items.some((i) => i.sets.some(filled));

// Letzte Leistung einer Übung vor einem Datum.
function lastPerf(exId, beforeDate) {
  let best = null;
  for (const w of S.workouts.values()) {
    if (w.date >= beforeDate || (best && w.date <= best.date)) continue;
    const it = w.items.find((i) => i.exId === exId && i.sets.some(filled));
    if (it) best = { date: w.date, sets: it.sets.filter(filled), rest: it.rest };
  }
  return best;
}

function times(sets) {
  const ts = sets.map((s) => s.t).filter(Boolean);
  if (!ts.length) return null;
  return { start: Math.min(...ts), end: Math.max(...ts) };
}

function workoutTimes(w) {
  return times(w.items.flatMap((i) => i.sets));
}

function newItem(exId, rest) {
  const ex = S.exercises.get(exId);
  return { uid: uid(), exId, rest: rest ?? ex?.lastRest ?? null, sets: [{}] };
}

// ---------- Router ----------

function route(keepScroll = false) {
  const y = window.scrollY;
  const parts = (location.hash.slice(1) || '/').split('/').filter(Boolean);
  const main = $('#view');
  main.replaceChildren();
  // Sanfter Seitenwechsel nur bei echter Navigation, nicht bei Aktualisierungen.
  main.classList.remove('enter');
  if (!keepScroll) { void main.offsetWidth; main.classList.add('enter'); }
  let tab = 'today';
  S.shownDate = null;
  const today = logicalDate();

  if (!parts.length || (parts[0] === 'day' && parts[1] === today)) {
    S.shownDate = today;
    renderDay(main, today, true);
  } else if (parts[0] === 'day') {
    tab = 'cal';
    renderDay(main, parts[1], false);
  } else if (parts[0] === 'cal') {
    tab = 'cal';
    renderCal(main, parts[1]);
  } else if (parts[0] === 'presets') {
    tab = 'presets';
    if (parts[1]) renderPresetEdit(main, parts[1]);
    else renderPresets(main);
  } else if (parts[0] === 'tickets') {
    tab = 'tickets';
    renderTickets(main);
  } else if (parts[0] === 'exercises') {
    tab = 'more';
    renderExercises(main);
  } else {
    tab = 'more';
    renderMore(main);
  }
  document.querySelectorAll('.tabbar a').forEach((a) => a.classList.toggle('active', a.dataset.tab === tab));
  window.scrollTo(0, keepScroll ? y : 0);
}

const rerender = () => route(true);

// ---------- Trainingstag (Heute + Kalendertag) ----------

function renderDay(main, date, isToday) {
  const w = getWorkout(date);

  const statsEl = h('p', { class: 'stats' });
  const updateStats = () => {
    const t = workoutTimes(w);
    if (!t) { statsEl.textContent = isToday ? 'Noch keine Einträge' : ''; return; }
    const running = isToday && Date.now() - t.end < END_GAP_MS;
    statsEl.textContent = running
      ? `Start ${hm(t.start)} · läuft seit ${fmtDur(Date.now() - t.start)}`
      : t.end - t.start < 60000 ? `${hm(t.start)}` : `${hm(t.start)}–${hm(t.end)} · ${fmtDur(t.end - t.start)}`;
  };
  updateStats();

  const head = h('header', { class: 'page-head' },
    !isToday && h('a', { class: 'back', href: `#/cal/${date.slice(0, 7)}` }, '‹ Kalender'),
    h('h1', null, isToday ? `Heute · ${fmtDate(date)}` : fmtDate(date, true)),
    statsEl);
  main.append(head);

  if (isToday && backupDue()) main.append(backupBanner());

  const ctx = { w, isToday, updateStats };
  const list = h('div', { class: 'cards' }, w.items.map((item, idx) => exerciseCard(ctx, item, idx)));
  main.append(list);

  main.append(addExerciseForm((exId) => {
    w.items.push(newItem(exId));
    saveWorkout(w);
    rerender();
    focusFirstInput(`[data-uid="${w.items.at(-1).uid}"]`);
  }));

  const presets = [...S.presets.values()].sort(byName);
  if (!w.items.length) {
    if (presets.length) {
      main.append(h('section', { class: 'quick' },
        h('h2', null, 'Mit Preset starten'),
        h('div', { class: 'chips' }, presets.map((p) => h('button', { class: 'chip', onclick: () => applyPreset(w, p) }, p.name)))));
    }
  } else {
    const loadRow = h('div', { class: 'chips hidden' }, presets.map((p) => h('button', { class: 'chip', onclick: () => applyPreset(w, p) }, p.name)));
    main.append(h('div', { class: 'actions' },
      presets.length > 0 && h('button', { class: 'btn ghost', onclick: () => loadRow.classList.toggle('hidden') }, 'Preset laden'),
      h('button', { class: 'btn ghost', onclick: () => saveAsPreset(w) }, 'Als Preset speichern')),
      loadRow);
  }
}

function applyPreset(w, p) {
  for (const pi of p.items) if (S.exercises.has(pi.exId)) w.items.push(newItem(pi.exId, pi.rest));
  saveWorkout(w);
  rerender();
}

function saveAsPreset(w) {
  const name = prompt('Name des Presets:')?.trim();
  if (!name) return;
  const items = w.items.map((i) => ({ exId: i.exId, rest: i.rest ?? null }));
  const existing = [...S.presets.values()].find((p) => p.name.toLowerCase() === name.toLowerCase());
  if (existing) {
    if (!confirm(`Preset „${existing.name}“ überschreiben?`)) return;
    savePreset({ ...existing, items });
  } else {
    savePreset({ id: uid(), name, items });
  }
  toast('Preset gespeichert');
  rerender();
}

function focusFirstInput(sel) {
  const el = document.querySelector(`${sel} input`);
  if (el) { el.focus(); el.scrollIntoView({ block: 'center' }); }
}

function exerciseCard(ctx, item, idx) {
  const { w, isToday } = ctx;
  const cat = catOf(item.exId);
  const last = lastPerf(item.exId, w.date);
  const durEl = h('span', { class: 'dur' });
  const updateDur = () => {
    const t = times(item.sets);
    durEl.textContent = t && t.end - t.start >= 60000 ? fmtDur(t.end - t.start) : '';
  };
  updateDur();

  const move = (dir) => {
    const j = idx + dir;
    if (j < 0 || j >= w.items.length) return;
    [w.items[idx], w.items[j]] = [w.items[j], w.items[idx]];
    saveWorkout(w);
    rerender();
  };
  const remove = () => {
    if (item.sets.some(filled) && !confirm(`„${exName(item.exId)}“ mit allen Sätzen löschen?`)) return;
    w.items.splice(idx, 1);
    saveWorkout(w);
    rerender();
  };

  const rows = h('div', { class: 'sets' });
  const onChange = () => { saveWorkout(w); updateDur(); ctx.updateStats(); };
  const renderRows = () => rows.replaceChildren(...item.sets.map((set, i) => setRow(item, set, i, cat, last, isToday, onChange, () => {
    item.sets.splice(i, 1);
    onChange();
    renderRows();
  })));
  renderRows();

  const restInput = h('input', {
    class: 'num small', type: 'text', inputMode: 'numeric', value: fmtNum(item.rest),
    placeholder: last?.rest != null ? fmtNum(last.rest) : '–',
    oninput: (e) => {
      item.rest = parseNum(e.target.value);
      const ex = S.exercises.get(item.exId);
      if (ex) { ex.lastRest = item.rest; saveExercise(ex); }
      saveWorkout(w);
    },
  });

  // Verschieben/Entfernen hinter „⋯“, damit die Karte ruhig bleibt.
  const toolsOpen = S.openTools.has(item.uid);
  const toolsRow = h('div', { class: `card-tools${toolsOpen ? '' : ' hidden'}` },
    h('button', { class: 'btn', 'aria-label': 'Nach oben', disabled: idx === 0, onclick: () => move(-1) }, '↑ Hoch'),
    h('button', { class: 'btn', 'aria-label': 'Nach unten', disabled: idx === w.items.length - 1, onclick: () => move(1) }, '↓ Runter'),
    h('button', { class: 'btn danger-btn', onclick: remove }, 'Entfernen'));
  const toggleTools = (e) => {
    const open = !S.openTools.has(item.uid);
    e.currentTarget.setAttribute('aria-expanded', String(open));
    if (open) S.openTools.add(item.uid); else S.openTools.delete(item.uid);
    toolsRow.classList.toggle('hidden', !open);
  };

  return h('article', { class: 'card', 'data-uid': item.uid },
    h('div', { class: 'card-head' },
      h('h3', null, exName(item.exId)),
      durEl,
      h('button', { class: 'icon more', 'aria-label': 'Übung bearbeiten', 'aria-expanded': String(toolsOpen), onclick: toggleTools }, '•••')),
    toolsRow,
    last && h('p', { class: 'last' },
      `Letztes Mal (${fmtDate(last.date)}): ${last.sets.map((s) => fmtSet(s, cat)).join(' · ')} — ${last.sets.length} ${last.sets.length === 1 ? 'Satz' : 'Sätze'}`),
    rows,
    h('div', { class: 'card-foot' },
      h('button', {
        class: 'btn add-set', onclick: () => {
          item.sets.push({});
          saveWorkout(w);
          renderRows();
          rows.lastChild?.querySelector('input')?.focus();
        },
      }, '+ Satz'),
      h('label', { class: 'rest' }, 'Pause ', restInput, ' s')));
}

function setRow(item, set, i, cat, last, isToday, onChange, onDelete) {
  const lastSet = last ? last.sets[i] || last.sets.at(-1) : null;
  const parts = [h('span', { class: 'set-no' }, `${i + 1}`)];
  cat.fields.forEach((f, fi) => {
    if (fi > 0 && cat.sep) parts.push(h('span', { class: 'sep' }, cat.sep));
    parts.push(h('input', {
      class: 'num', type: 'text', inputMode: 'decimal', enterKeyHint: 'next',
      value: fmtNum(set[f.k]),
      placeholder: lastSet?.[f.k] != null ? fmtNum(lastSet[f.k]) : '',
      'aria-label': f.unit,
      oninput: (e) => {
        set[f.k] = parseNum(e.target.value);
        if (isToday && !set.t && filled(set)) set.t = Date.now();
        onChange();
      },
    }));
    parts.push(h('span', { class: 'unit' }, f.unit));
  });
  parts.push(h('button', { class: 'icon faint', 'aria-label': 'Satz löschen', onclick: onDelete }, '×'));
  return h('div', { class: 'set-row' }, parts);
}

// Übung suchen oder neu anlegen. Neue Namen landen automatisch in der Bibliothek.
function addExerciseForm(onPick) {
  const wrap = h('div', { class: 'add' });
  const openBtn = h('button', { class: 'btn primary wide', onclick: () => open() }, '+ Übung');
  wrap.append(openBtn);

  function open() {
    const input = h('input', {
      class: 'text', type: 'text', placeholder: 'Übung suchen oder neu eingeben', autocomplete: 'off',
      autocapitalize: 'sentences', enterKeyHint: 'done',
    });
    const newRow = h('div', { class: 'new-row hidden' });
    const list = h('div', { class: 'chips' });
    const refresh = () => {
      const q = input.value.trim().toLowerCase();
      const all = [...S.exercises.values()].sort(byName);
      // Treffer sortiert: Name beginnt mit Eingabe > ein Wort beginnt damit > irgendwo enthalten.
      const rank = (name) => {
        const n = name.toLowerCase();
        if (n.startsWith(q)) return 0;
        if (n.split(/[\s\-\/]+/).some((wd) => wd.startsWith(q))) return 1;
        return n.includes(q) ? 2 : -1;
      };
      const matches = q ? all.map((e) => [e, rank(e.name)]).filter(([, r]) => r >= 0).sort((a, b) => a[1] - b[1]).map(([e]) => e) : all;
      const label = (name) => {
        const i = q ? name.toLowerCase().indexOf(q) : -1;
        if (i < 0) return name;
        return [name.slice(0, i), h('b', null, name.slice(i, i + q.length)), name.slice(i + q.length)];
      };
      list.replaceChildren(...matches.map((e) => h('button', { class: 'chip', onclick: () => onPick(e.id) }, label(e.name))));
      const exact = all.find((e) => e.name.toLowerCase() === q);
      newRow.classList.toggle('hidden', !q || !!exact);
      newRow.replaceChildren(
        h('span', null, `„${input.value.trim()}“ neu anlegen als:`),
        ...Object.entries(CATS).map(([key, c]) => h('button', { class: 'chip accent', onclick: () => create(key) }, c.label)));
    };
    const create = (cat) => {
      const name = input.value.trim();
      if (!name) return;
      const ex = { id: uid(), name, cat, lastRest: null };
      saveExercise(ex);
      onPick(ex.id);
    };
    input.addEventListener('input', refresh);
    input.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      const q = input.value.trim().toLowerCase();
      const exact = [...S.exercises.values()].find((x) => x.name.toLowerCase() === q);
      if (exact) onPick(exact.id);
    });
    const close = () => { wrap.classList.remove('open'); wrap.replaceChildren(openBtn); };
    wrap.classList.add('open');
    wrap.replaceChildren(
      h('div', { class: 'add-head' }, input, h('button', { class: 'btn ghost', onclick: close }, 'Abbrechen')),
      list, newRow);
    refresh();
    input.focus();
    // Suchfeld nach oben holen, damit die Vorschläge nicht unter der Tastatur liegen.
    setTimeout(() => input.scrollIntoView({ block: 'start', behavior: 'smooth' }), 50);
  }
  return wrap;
}

// ---------- Kalender ----------

function renderCal(main, ym) {
  ym ||= logicalDate().slice(0, 7);
  const [y, m] = ym.split('-').map(Number);
  const first = new Date(y, m - 1, 1);
  const daysIn = new Date(y, m, 0).getDate();
  const offset = (first.getDay() + 6) % 7;
  const shift = (d) => { const x = new Date(y, m - 1 + d, 1); return `${x.getFullYear()}-${pad(x.getMonth() + 1)}`; };
  const today = logicalDate();

  main.append(h('header', { class: 'page-head cal-head' },
    h('a', { class: 'icon', href: `#/cal/${shift(-1)}`, 'aria-label': 'Vorheriger Monat' }, '‹'),
    h('h1', null, `${MONTHS[m - 1]} ${y}`),
    h('a', { class: 'icon', href: `#/cal/${shift(1)}`, 'aria-label': 'Nächster Monat' }, '›')));

  const grid = h('div', { class: 'cal' }, ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((d) => h('div', { class: 'wd' }, d)));
  for (let i = 0; i < offset; i++) grid.append(h('div'));
  for (let d = 1; d <= daysIn; d++) {
    const date = `${ym}-${pad(d)}`;
    const cls = ['day', hasSets(S.workouts.get(date)) && 'on', date === today && 'today'].filter(Boolean).join(' ');
    grid.append(h('a', { class: cls, href: `#/day/${date}` }, String(d)));
  }
  main.append(grid);

  const month = [...S.workouts.values()].filter((w) => w.date.startsWith(ym) && hasSets(w)).sort((a, b) => b.date.localeCompare(a.date));
  main.append(h('p', { class: 'stats' }, `${month.length} Trainingstag${month.length === 1 ? '' : 'e'}`));
  main.append(h('div', { class: 'list' }, month.map((w) => {
    const t = workoutTimes(w);
    return h('a', { class: 'list-item', href: `#/day/${w.date}` },
      h('strong', null, fmtDate(w.date)),
      h('span', null, w.items.filter((i) => i.sets.some(filled)).map((i) => exName(i.exId)).join(', ')),
      t && t.end - t.start >= 60000 && h('span', { class: 'dur' }, fmtDur(t.end - t.start)));
  })));
}

// ---------- Presets ----------

function renderPresets(main) {
  main.append(h('header', { class: 'page-head' }, h('h1', null, 'Presets')));
  const presets = [...S.presets.values()].sort(byName);
  if (!presets.length) main.append(h('p', { class: 'hint' }, 'Noch keine Presets. Lege eins an oder speichere ein Training als Preset.'));
  main.append(h('div', { class: 'list' }, presets.map((p) => h('a', { class: 'list-item', href: `#/presets/${p.id}` },
    h('strong', null, p.name),
    h('span', null, p.items.map((i) => exName(i.exId)).join(', ') || 'leer')))));
  main.append(h('button', {
    class: 'btn primary wide', onclick: () => {
      const name = prompt('Name des Presets (z. B. Legday):')?.trim();
      if (!name) return;
      const p = { id: uid(), name, items: [] };
      savePreset(p);
      location.hash = `#/presets/${p.id}`;
    },
  }, '+ Neues Preset'));
}

function renderPresetEdit(main, id) {
  const p = S.presets.get(id);
  if (!p) { location.hash = '#/presets'; return; }
  main.append(h('header', { class: 'page-head' },
    h('a', { class: 'back', href: '#/presets' }, '‹ Presets'),
    h('input', {
      class: 'text title-input', value: p.name, 'aria-label': 'Name',
      onchange: (e) => { const v = e.target.value.trim(); if (v) { p.name = v; savePreset(p); } },
    })));

  main.append(h('div', { class: 'cards' }, p.items.map((pi, idx) => {
    const move = (dir) => {
      const j = idx + dir;
      if (j < 0 || j >= p.items.length) return;
      [p.items[idx], p.items[j]] = [p.items[j], p.items[idx]];
      savePreset(p);
      rerender();
    };
    return h('article', { class: 'card compact' },
      h('div', { class: 'card-head' },
        h('h3', null, exName(pi.exId)),
        h('div', { class: 'tools' },
          h('button', { class: 'icon', disabled: idx === 0, onclick: () => move(-1) }, '↑'),
          h('button', { class: 'icon', disabled: idx === p.items.length - 1, onclick: () => move(1) }, '↓'),
          h('button', { class: 'icon danger', onclick: () => { p.items.splice(idx, 1); savePreset(p); rerender(); } }, '×'))),
      h('label', { class: 'rest' }, 'Pause ', h('input', {
        class: 'num small', type: 'text', inputMode: 'numeric', value: fmtNum(pi.rest), placeholder: '–',
        oninput: (e) => { pi.rest = parseNum(e.target.value); savePreset(p); },
      }), ' s'));
  })));

  main.append(addExerciseForm((exId) => {
    p.items.push({ exId, rest: S.exercises.get(exId)?.lastRest ?? null });
    savePreset(p);
    rerender();
  }));
  main.append(h('button', {
    class: 'btn danger-btn wide', onclick: () => {
      if (!confirm(`Preset „${p.name}“ löschen?`)) return;
      S.presets.delete(p.id);
      db.del('presets', p.id);
      location.hash = '#/presets';
    },
  }, 'Preset löschen'));
}

// ---------- Übungsbibliothek ----------

function usage(exId) {
  let n = 0;
  for (const w of S.workouts.values()) if (w.items.some((i) => i.exId === exId)) n++;
  const inPreset = [...S.presets.values()].some((p) => p.items.some((i) => i.exId === exId));
  return { days: n, inPreset };
}

function renderExercises(main) {
  main.append(h('header', { class: 'page-head' }, h('a', { class: 'back', href: '#/more' }, '‹ Mehr'), h('h1', null, 'Übungen')));
  const all = [...S.exercises.values()].sort(byName);
  if (!all.length) main.append(h('p', { class: 'hint' }, 'Die Bibliothek füllt sich automatisch, sobald du eine neue Übung einträgst.'));
  main.append(h('div', { class: 'list' }, all.map((ex) => {
    const u = usage(ex.id);
    const unused = !u.days && !u.inPreset;
    return h('div', { class: 'list-item ex-item' },
      h('input', {
        class: 'text', value: ex.name, 'aria-label': 'Name',
        onchange: (e) => {
          const v = e.target.value.trim();
          const dup = [...S.exercises.values()].some((x) => x.id !== ex.id && x.name.toLowerCase() === v.toLowerCase());
          if (!v || dup) { e.target.value = ex.name; if (dup) toast('Name existiert schon'); return; }
          ex.name = v;
          saveExercise(ex);
        },
      }),
      h('select', {
        disabled: u.days > 0, 'aria-label': 'Kategorie',
        onchange: (e) => { ex.cat = e.target.value; saveExercise(ex); },
      }, Object.entries(CATS).map(([k, c]) => h('option', { value: k, selected: ex.cat === k }, c.label))),
      h('span', { class: 'dur' }, `${u.days} Tag${u.days === 1 ? '' : 'e'}`),
      unused && h('button', {
        class: 'icon danger', 'aria-label': 'Löschen',
        onclick: () => { S.exercises.delete(ex.id); db.del('exercises', ex.id); rerender(); },
      }, '×'));
  })));
}

// ---------- Tickets (Ideen/Bugs für die nächste Claude-Sitzung) ----------

const TICKET_TYPES = { idea: 'Idee', bug: 'Bug' };
const ISSUE_URL = 'https://github.com/vileHan/gym_fortschritt/issues/new';
const fmtStamp = (ms) => { const d = new Date(ms); return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()} ${hm(ms)}`; };
const openTickets = () => [...S.tickets.values()].filter((t) => !t.done).sort((a, b) => a.created - b.created);

function saveTicket(t) {
  S.tickets.set(t.id, t);
  db.put('tickets', t);
}

// Markdown für Claude: ein Abschnitt pro Ticket, älteste zuerst, mit ID zum Referenzieren.
function ticketsMarkdown(list) {
  const head = `# Tickets aus der Gym-App (${list.length}, Stand ${fmtStamp(Date.now())})\n`;
  return head + list.map((t, i) => `\n## ${i + 1}. [${TICKET_TYPES[t.type]}] ${t.text.split('\n')[0].slice(0, 70)}\n`
    + `ID ${t.id} · erstellt ${fmtStamp(t.created)}${t.updated ? ` · geändert ${fmtStamp(t.updated)}` : ''}\n\n${t.text}\n`).join('');
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Fallback für ältere Safari-Versionen
    const ta = h('textarea', { value: text, readOnly: true, class: 'offscreen' });
    document.body.append(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}

function ticketEditor({ text = '', type = 'idea', onSave, onCancel, onDelete, saveLabel }) {
  let cur = type;
  const ta = h('textarea', {
    class: 'text area', value: text, rows: 3, placeholder: 'Idee oder Problem beschreiben …',
    autocapitalize: 'sentences', 'aria-label': 'Ticket-Text',
  });
  const grow = () => { ta.style.height = 'auto'; ta.style.height = `${ta.scrollHeight}px`; };
  ta.addEventListener('input', grow);
  const seg = h('div', { class: 'seg', role: 'radiogroup' });
  const renderSeg = () => seg.replaceChildren(...Object.entries(TICKET_TYPES).map(([k, label]) => h('button', {
    class: `seg-btn${k === cur ? ' on' : ''}`, role: 'radio', 'aria-checked': String(k === cur),
    onclick: () => { cur = k; renderSeg(); },
  }, label)));
  renderSeg();
  const save = () => {
    const v = ta.value.trim();
    if (!v) { ta.focus(); return; }
    onSave(v, cur);
  };
  const el = h('div', { class: 'ticket-editor' }, ta,
    h('div', { class: 'ticket-bar' }, seg,
      onDelete && h('button', { class: 'btn plain danger', onclick: onDelete }, 'Löschen'),
      !onCancel && h('button', { class: 'btn primary', onclick: save }, saveLabel)),
    onCancel && h('div', { class: 'ticket-bar end' },
      h('button', { class: 'btn plain', onclick: onCancel }, 'Abbrechen'),
      h('button', { class: 'btn primary', onclick: save }, saveLabel)));
  requestAnimationFrame(grow);
  el.focusText = () => { ta.focus(); grow(); };
  return el;
}

function renderTickets(main) {
  main.append(h('header', { class: 'page-head' }, h('h1', null, 'Tickets'),
    h('p', { class: 'stats' }, 'Ideen und Bugs für die nächste Sitzung mit Claude')));

  const editor = ticketEditor({
    saveLabel: 'Hinzufügen',
    onSave: (text, type) => {
      saveTicket({ id: uid(), type, text, created: Date.now(), updated: null, done: false });
      rerender();
    },
  });
  main.append(h('section', { class: 'card' }, editor));

  const open = openTickets().reverse(); // neueste oben
  const done = [...S.tickets.values()].filter((t) => t.done).sort((a, b) => b.done - a.done);

  const row = (t) => {
    const li = h('div', { class: `list-item ticket${t.done ? ' done' : ''}` });
    const view = () => li.replaceChildren(
      h('button', {
        class: `check${t.done ? ' on' : ''}`, 'aria-label': t.done ? 'Wieder öffnen' : 'Erledigt',
        onclick: () => { t.done = t.done ? false : Date.now(); saveTicket(t); rerender(); },
      }),
      h('button', { class: 'ticket-body', onclick: edit },
        h('p', { class: 'ticket-text' }, t.text),
        h('span', null, `${TICKET_TYPES[t.type]} · ${fmtStamp(t.created)}${t.updated ? ' · bearbeitet' : ''}`)));
    const edit = () => {
      const ed = ticketEditor({
        text: t.text, type: t.type, saveLabel: 'Sichern',
        onSave: (text, type) => { t.text = text; t.type = type; t.updated = Date.now(); saveTicket(t); rerender(); },
        onCancel: view,
        onDelete: () => {
          if (!confirm('Ticket löschen?')) return;
          S.tickets.delete(t.id);
          db.del('tickets', t.id);
          rerender();
        },
      });
      li.replaceChildren(ed);
      ed.focusText();
    };
    view();
    return li;
  };

  if (open.length) {
    main.append(h('h2', { class: 'section' }, `Offen (${open.length})`));
    main.append(h('div', { class: 'list' }, open.map(row)));
    const md = () => ticketsMarkdown(openTickets());
    main.append(h('div', { class: 'actions' },
      h('button', { class: 'btn ghost', onclick: async () => toast(await copyText(md()) ? 'Kopiert – in den Chat einfügen' : 'Kopieren fehlgeschlagen') }, 'Alle kopieren'),
      h('button', {
        class: 'btn ghost', onclick: () => {
          const body = md();
          const title = `Tickets aus der App (${fmtStamp(Date.now()).slice(0, 10)})`;
          const url = `${ISSUE_URL}?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
          if (url.length > 7500) { copyText(body); toast('Zu lang für den Link: Text kopiert, im Issue einfügen'); window.open(`${ISSUE_URL}?title=${encodeURIComponent(title)}`, '_blank'); return; }
          window.open(url, '_blank');
        },
      }, 'Als GitHub-Issue')));
    main.append(h('p', { class: 'hint' }, 'Erledigt-Haken setzen, wenn ein Ticket umgesetzt ist. Tickets sind im Backup enthalten.'));
  } else if (!done.length) {
    main.append(h('p', { class: 'hint' }, 'Noch keine Tickets. Schreib einfach auf, was dir beim Training auffällt.'));
  }

  if (done.length) {
    const doneList = h('div', { class: 'list hidden' }, done.map(row));
    main.append(h('button', {
      class: 'btn ghost wide', onclick: (e) => { const hid = doneList.classList.toggle('hidden'); e.currentTarget.textContent = `${hid ? 'Erledigte zeigen' : 'Erledigte ausblenden'} (${done.length})`; },
    }, `Erledigte zeigen (${done.length})`), doneList);
  }
}

// ---------- Mehr: Backup & Einstellungen ----------

function backupDays() {
  return S.meta.backupDays || DEFAULT_BACKUP_DAYS;
}

function backupDue() {
  if (S.backupSnoozed || !S.workouts.size) return false;
  const ref = S.meta.lastBackup || S.meta.firstUse || Date.now();
  return Date.now() - ref > backupDays() * 86400e3;
}

function backupBanner() {
  const el = h('div', { class: 'banner' },
    h('span', null, S.meta.lastBackup ? `Backup fällig (letztes: ${new Date(S.meta.lastBackup).toLocaleDateString('de-DE')})` : 'Backup fällig'),
    h('button', { class: 'btn primary', onclick: async () => { if (await exportBackup()) el.remove(); } }, 'Sichern'),
    h('button', { class: 'btn ghost', onclick: () => { S.backupSnoozed = true; el.remove(); } }, 'Später'));
  return el;
}

async function exportBackup() {
  const data = {
    app: 'gym_fortschritt', version: 1, exportedAt: new Date().toISOString(),
    exercises: [...S.exercises.values()], workouts: [...S.workouts.values()], presets: [...S.presets.values()],
    tickets: [...S.tickets.values()],
    meta: Object.entries(S.meta).filter(([k]) => k === 'backupDays').map(([key, value]) => ({ key, value })),
  };
  const name = `gym-backup-${logicalDate()}.json`;
  const json = JSON.stringify(data);
  const file = new File([json], name, { type: 'application/json' });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: name });
    } else {
      const a = h('a', { href: URL.createObjectURL(file), download: name });
      document.body.append(a);
      a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    }
  } catch (e) {
    if (e.name === 'AbortError') return false;
    toast('Export fehlgeschlagen');
    return false;
  }
  setMeta('lastBackup', Date.now());
  toast('Backup erstellt');
  return true;
}

async function importBackup(file) {
  let data;
  try {
    data = JSON.parse(await file.text());
  } catch {
    toast('Datei ist kein gültiges Backup');
    return;
  }
  if (data.app !== 'gym_fortschritt' || !Array.isArray(data.workouts) || !Array.isArray(data.exercises)) {
    toast('Datei ist kein gültiges Backup');
    return;
  }
  if (!confirm(`Backup vom ${new Date(data.exportedAt).toLocaleString('de-DE')} laden? Alle aktuellen Daten werden ersetzt.`)) return;
  const meta = [...(data.meta || []), { key: 'lastBackup', value: Date.now() }, { key: 'firstUse', value: S.meta.firstUse || Date.now() }];
  await db.replaceAll({ exercises: data.exercises, workouts: data.workouts, presets: data.presets || [], tickets: data.tickets || [], meta });
  await loadAll();
  toast('Backup geladen');
  rerender();
}

function renderMore(main) {
  main.append(h('header', { class: 'page-head' }, h('h1', null, 'Mehr')));
  main.append(h('div', { class: 'list' },
    h('a', { class: 'list-item', href: '#/exercises' }, h('strong', null, 'Übungsbibliothek'), h('span', null, `${S.exercises.size} Übungen`))));

  const fileInput = h('input', {
    type: 'file', accept: 'application/json,.json', class: 'hidden',
    onchange: (e) => { const f = e.target.files[0]; if (f) importBackup(f); e.target.value = ''; },
  });
  main.append(h('section', { class: 'card' },
    h('h2', null, 'Backup'),
    h('p', { class: 'hint' }, S.meta.lastBackup
      ? `Letztes Backup: ${new Date(S.meta.lastBackup).toLocaleString('de-DE')}`
      : 'Noch kein Backup erstellt.'),
    h('p', { class: 'hint' }, 'Daten liegen nur auf diesem Gerät. Speichere das Backup z. B. in iCloud Drive („In Dateien sichern“).'),
    h('div', { class: 'actions' },
      h('button', { class: 'btn primary', onclick: async () => { if (await exportBackup()) rerender(); } }, 'Backup exportieren'),
      h('button', { class: 'btn ghost', onclick: () => fileInput.click() }, 'Backup importieren')),
    fileInput,
    h('label', { class: 'rest' }, 'Erinnerung alle ', h('input', {
      class: 'num small', type: 'text', inputMode: 'numeric', value: backupDays(),
      onchange: (e) => { const n = Math.round(parseNum(e.target.value)); if (n > 0) setMeta('backupDays', n); else e.target.value = backupDays(); },
    }), ' Tage')));
}

// ---------- Start ----------

async function init() {
  await loadAll();
  if (!S.meta.firstUse) setMeta('firstUse', Date.now());
  navigator.storage?.persist?.().catch(() => {});

  // Beim Öffnen immer auf der Seite für heute starten.
  if (location.hash && location.hash !== '#/') history.replaceState(null, '', location.pathname + location.search);
  route();
  window.addEventListener('hashchange', () => route());

  // App kommt aus dem Hintergrund zurück: neuer Tag → neue Seite, sonst Zeiten aktualisieren.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    const onToday = !location.hash || location.hash === '#/' || location.hash === `#/day/${S.shownDate}`;
    if (S.shownDate && S.shownDate !== logicalDate()) {
      if (location.hash) history.replaceState(null, '', location.pathname + location.search);
      route();
    } else if (onToday && !document.activeElement?.matches('input')) {
      rerender();
    }
  });

  if ('serviceWorker' in navigator) {
    // Neue Version installiert → einmal neu laden, damit sie sofort aktiv ist.
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController) location.reload(); });
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(() => {});
  }
}

init();
