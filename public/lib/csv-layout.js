/*
 * csv-layout.js — the ONE layout every record CSV uses (archive CSVs and the Export CSV buttons alike), so a file
 * from any record reads the same way and can be analysed without per-file handling.
 *
 *   - Same leading columns in every file:
 *       Record, Submission id, Date, Time, Job number, Status, Completed by, Verified by, Verified date, Line, Line no.
 *   - One row per reading: a record with repeating rows (chiller units, pots, steams, baskets, crates, staff...) gets
 *     one row per item, the entry's own fields repeated on each; Line says which list, Line no. its position.
 *     An entry with no items, or a record with no lists, is one row with Line / Line no. blank.
 *   - ONE VALUE PER CELL, always: a multi-select becomes one column per option (Yes / blank), a list of plain values
 *     (e.g. box weights) numbered columns, an object one column per part. Nothing is ever packed into a cell.
 *   - Columns come from the record definition (fixed order, there even when empty), then removed "(old)" fields,
 *     then any key in the data the current form no longer has. Headers are the field's label (+ unit); the key is
 *     added only where two headers would read the same.
 *   - Values written one way: dates YYYY-MM-DD, date-times YYYY-MM-DD HH:MM (SAST), Yes / No.
 *   - A column guide (build().guide) lists every column with its stable key, level, type, unit and options, so an
 *     analysis can rely on the key even if a label is renamed.
 *
 * Works in Node (require) and the browser (window.CsvLayout).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CsvLayout = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const BASE = ['Record', 'Submission id', 'Date', 'Time', 'Job number', 'Status', 'Completed by', 'Verified by', 'Verified date', 'Line', 'Line no.'];
  const isObj = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
  const isPrim = (v) => v == null || typeof v !== 'object';
  const blank = (v) => v == null || (typeof v === 'string' && v.trim() === '');
  const rowList = (x) => {   // a list of row objects, or that list saved as JSON text
    if (typeof x === 'string' && /^\s*\[\s*\{/.test(x)) { try { x = JSON.parse(x); } catch (e) { return null; } }
    return Array.isArray(x) && x.length && x.every(isObj) ? x : null;
  };
  const shortTitle = (t) => String(t || '').split(/\s+[—(]\s*|\s+-\s+/)[0].trim();

  // SAST (UTC+2, no daylight saving)
  const sast = (v) => {
    if (blank(v)) return null;
    const d = new Date(typeof v === 'string' && /^[0-9]+$/.test(v) ? Number(v) : v);
    return isNaN(d) ? null : new Date(d.getTime() + 2 * 3600 * 1000).toISOString();
  };
  const dayOf = (v) => { const s = sast(v); return s ? s.slice(0, 10) : ''; };
  const timeOf = (v) => { const s = sast(v); return s ? s.slice(11, 16) : ''; };

  function fmt(f, v) {
    if (blank(v)) return '';
    const t = (f && f.type) || '';
    if (t === 'yesno' || t === 'confirm' || t === 'segmented') {
      const s = String(v).trim().toLowerCase();
      if (s === 'y' || s === 'yes' || s === 'true') return 'Yes';
      if (s === 'n' || s === 'no' || s === 'false') return 'No';
    }
    if (typeof v === 'boolean') return v ? 'Yes' : 'No';
    if (t === 'date') {
      const m = String(v).match(/^(\d{4})[-/](\d{2})[-/](\d{2})/);
      if (m) return m[1] + '-' + m[2] + '-' + m[3];
    }
    if (t === 'datetime' || t === 'timestamp') {
      if (/^[0-9]+$/.test(String(v)) || /T\d{2}:\d{2}/.test(String(v))) { const s = sast(v); if (s) return s.slice(0, 10) + ' ' + s.slice(11, 16); }
    }
    if (typeof v === 'string' && v.startsWith('data:')) return 'attached';
    return String(v);
  }

  // Field definitions of a record: entry level and per list.
  function fieldsOf(config) {
    const c = config || {};
    const entry = [];
    const seen = new Set();
    const add = (list, into, keySeen) => (Array.isArray(list) ? list : []).forEach((f) => {
      if (f && f.key && !keySeen.has(f.key)) { keySeen.add(f.key); into.push(f); }
    });
    (c.sections || []).forEach((s) => add(s.fields, entry, seen));
    add(c.fields, entry, seen);
    add(c.entryFields, entry, seen);
    const lists = [];   // { match(source), name, fields }
    const rosters = [...(c.roster ? [c.roster] : []), ...(Array.isArray(c.rosters) ? c.rosters : [])];
    rosters.forEach((r, i) => {
      const fields = []; add(r.columns, fields, new Set());
      lists.push({ kind: 'roster', key: r.key || null, index: i, name: shortTitle(r.title) || 'Rows', fields });
    });
    if (c.repeatingRows) {
      const fields = []; add(c.repeatingRows.rowFields, fields, new Set());
      lists.push({ kind: 'value', key: 'readings', name: 'Readings', fields });
    }
    return { entry, lists };
  }

  /*
   * build(config, entries, ctx) -> { header, rows, guide }
   *   entries: stored entries ({ id, values, roster|rosters, ... }), already filtered and sorted.
   *   ctx: { record (e.g. 'REC 7.9.1'), dateOf(e), timeOf(e), jobNoOf(e), statusOf(e), completedByOf(e),
   *          verificationOf(e) -> { by, date }, extra: [{ key, label, get(e) }] (entry-level, after the form's fields) }
   */
  function build(config, entries, ctx) {
    ctx = ctx || {};
    const { entry: defEntry, lists: defLists } = fieldsOf(config);
    const rr = (config && config.repeatingRows) || null;
    // Older shapes read the way the forms read them: a field renamed since ("(old)" fields with legacyFrom) shows the
    // value saved under its old key, and a monitoring-log entry saved before repeating rows had its one reading flat
    // in values (wrapped into readings here).
    const renamedFrom = new Set(defEntry.filter((f) => f.legacyFrom).map((f) => f.legacyFrom));
    const list = (Array.isArray(entries) ? entries : []).map((e) => {
      const v = Object.assign({}, (e && e.values) || {});
      defEntry.forEach((f) => { if (f.legacyFrom && blank(v[f.key]) && !blank(v[f.legacyFrom])) v[f.key] = v[f.legacyFrom]; });
      renamedFrom.forEach((k) => { if (!defEntry.some((f) => f.key === k)) delete v[k]; });
      if (rr && !Array.isArray(v.readings) && rr.uniqueKey && !blank(v[rr.uniqueKey])) {
        const row = {};
        (rr.rowFields || []).forEach((f) => { if (v[f.key] != null) { row[f.key] = v[f.key]; delete v[f.key]; } });
        v.readings = [row];
      } else if (rr && Array.isArray(v.readings)) {
        // a row field once asked per entry (the chiller log's Product covered, per area since Dec 2026): an older
        // entry's answer goes into each of its rows, Yes / No as the row's Y / N (as the form shows it)
        const lift = (rr.rowFields || []).filter((f) => !defEntry.some((d) => d.key === f.key) && !blank(v[f.key]));
        if (lift.length) {
          v.readings = v.readings.map((r) => {
            const out = Object.assign({}, r);
            lift.forEach((f) => { if (blank(out[f.key])) out[f.key] = f.type === 'yesno' ? ({ Yes: 'Y', No: 'N' }[v[f.key]] || v[f.key]) : v[f.key]; });
            return out;
          });
          lift.forEach((f) => { delete v[f.key]; });
        }
      }
      return Object.assign({}, e, { values: v, __orig: e });
    });
    const orig = (e) => e.__orig || e;

    // Every list in one entry, matched to its definition.
    const listsOf = (e) => {
      const out = [];
      const push = (kind, key, index, items) => {
        const def = defLists.find((d) => d.kind === kind && (kind === 'value' ? d.key === key : (key ? d.key === key : d.index === index)))
          || (kind === 'roster' ? defLists.find((d) => d.kind === 'roster' && d.index === index) : null);
        out.push({ id: kind + ':' + (key || index), name: def ? def.name : (kind === 'value' ? (key.charAt(0).toUpperCase() + key.slice(1)) : 'Rows'), def, items });
      };
      if (Array.isArray(e.roster)) push('roster', null, 0, e.roster);
      else if (isObj(e.rosters)) Object.entries(e.rosters).forEach(([k, l], i) => { if (Array.isArray(l)) push('roster', k, i, l); });
      Object.entries(e.values || {}).forEach(([k, x]) => { const l = rowList(x); if (l) push('value', k, null, l); });
      return out;
    };

    // Columns: one "slot" per field (entry or line level); a slot may spread into several columns (one per option,
    // per numbered value, per object part) so a cell never holds more than one value.
    const slots = new Map();   // level|key -> slot
    const slotOf = (level, f, note, listName) => {
      const id = level + '|' + f.key;
      if (!slots.has(id)) slots.set(id, { level, key: f.key, f, note: note || '', listName: listName || '', opts: new Set(), n: 0, parts: new Set(), scalar: false, order: slots.size });
      return slots.get(id);
    };
    defEntry.forEach((f) => { if (f.key !== 'jobNo') slotOf('entry', f, f.legacy ? 'removed field (old)' : (f.hidden ? 'system field' : '')); });
    defLists.forEach((d) => d.fields.forEach((f) => slotOf('line', f, (f.legacy ? 'removed field (old); ' : '') + 'one per ' + d.name.toLowerCase() + ' line', d.name)));
    const listKeys = new Set();
    const observe = (s, v) => {
      if (blank(v)) return;
      if (Array.isArray(v)) {
        if (v.every(isPrim)) { if ((s.f.options || []).length || s.f.type === 'multiselect' || s.f.type === 'checkboxes') v.forEach((x) => { if (!blank(x)) s.opts.add(String(x)); }); else s.n = Math.max(s.n, v.length); }
        else s.scalar = true;
      } else if (isObj(v)) Object.entries(v).forEach(([p, x]) => { if (isPrim(x)) s.parts.add(p); });
      else s.scalar = true;
    };
    for (const e of list) {
      for (const l of listsOf(e)) {
        if (l.id.startsWith('value:')) listKeys.add(l.id.slice(6));
        l.items.forEach((r) => Object.entries(r || {}).forEach(([k, v]) => {
          const known = l.def && l.def.fields.find((f) => f.key === k);
          observe(slotOf('line', known || { key: k, label: k }, known ? '' : 'not in the current form', l.name), v);
        }));
      }
      Object.entries(e.values || {}).forEach(([k, v]) => {
        if (k === 'jobNo' || listKeys.has(k) || rowList(v)) return;
        const known = defEntry.find((f) => f.key === k);
        observe(slotOf('entry', known || { key: k, label: k }, known ? '' : 'not in the current form'), v);
      });
    }
    listKeys.forEach((k) => slots.delete('entry|' + k));

    // Order: entry slots, then line slots; within each, current fields, then removed "(old)" ones, then unknown keys.
    const rank = (s) => (s.note.indexOf('not in the current form') !== -1 ? 2 : s.f.legacy ? 1 : 0);
    const ordered = [...slots.values()].sort((a, b) => (a.level === b.level ? 0 : a.level === 'entry' ? -1 : 1) || rank(a) - rank(b) || a.order - b.order);

    const label = (f) => {
      const l = String(f.label || f.key);
      return f.unit && l.indexOf(f.unit) === -1 ? l + ' (' + f.unit + ')' : l;
    };
    // A line field named like an entry field (a job number on the entry and on each crate): "Crates – Job number".
    const entryLabels = new Set(ordered.filter((s) => s.level === 'entry').map((s) => label(s.f)).concat(BASE));
    const cols = [];   // { header, key, level, f, note, get(owner) }
    for (const s of ordered) {
      const base = s.level === 'line' && s.listName && entryLabels.has(label(s.f)) ? s.listName + ' – ' + label(s.f) : label(s.f);
      const optList = [...new Set([...(s.f.options || []).filter((o) => typeof o !== 'object').map(String), ...s.opts])];
      if (s.opts.size || (optList.length && (s.f.type === 'multiselect' || s.f.type === 'checkboxes'))) {
        optList.forEach((o) => cols.push({ header: base + ': ' + o, key: s.key, level: s.level, f: s.f, note: (s.note ? s.note + '; ' : '') + 'one column per option (Yes = chosen)',
          get: (owner) => { const v = owner[s.key]; return Array.isArray(v) ? (v.map(String).includes(o) ? 'Yes' : '') : (String(v) === o ? 'Yes' : ''); } }));
      } else if (s.n) {
        for (let i = 0; i < s.n; i++) cols.push({ header: base + ' ' + (i + 1), key: s.key, level: s.level, f: s.f, note: (s.note ? s.note + '; ' : '') + 'one column per value, in order',
          get: (owner) => { const v = owner[s.key]; return Array.isArray(v) ? fmt(s.f, v[i]) : (i === 0 ? fmt(s.f, v) : ''); } });
      } else if (s.parts.size) {
        [...s.parts].forEach((p) => cols.push({ header: base + ' – ' + p, key: s.key + '.' + p, level: s.level, f: s.f, note: (s.note ? s.note + '; ' : '') + 'one column per part',
          get: (owner) => { const v = owner[s.key]; return isObj(v) ? fmt(s.f, v[p]) : (p === [...s.parts][0] ? fmt(s.f, v) : ''); } }));
      } else {
        cols.push({ header: base, key: s.key, level: s.level, f: s.f, note: s.note, get: (owner) => { const v = owner[s.key]; return Array.isArray(v) || isObj(v) ? '' : fmt(s.f, v); } });
      }
    }
    // In spec (OK / DEVIATION): the app's own check of the entry against its specs, wherever a record keeps one.
    const specCol = list.some((e) => e.inSpec === true || e.inSpec === false)
      ? [{ header: 'In spec', key: 'inSpec', level: 'entry', f: { type: 'text', options: ['OK', 'DEVIATION'] }, note: "the app's check against the specs at the time of entry", get: null,
        getEntry: (e) => (e.inSpec === true ? 'OK' : e.inSpec === false ? 'DEVIATION' : '') }] : [];
    const extra = specCol.concat((ctx.extra || []).map((x) => ({ header: x.label, key: x.key, level: 'entry', f: { type: 'text' }, note: 'added by the app', get: null, getEntry: x.get })));
    const entryCols = cols.filter((c) => c.level === 'entry').concat(extra);
    const lineCols = cols.filter((c) => c.level === 'line');

    // Headers: add the key only where two would read the same.
    const all = [...entryCols, ...lineCols];
    const count = {};
    [...BASE, ...all.map((c) => c.header)].forEach((h) => { count[h] = (count[h] || 0) + 1; });
    all.forEach((c) => { if (count[c.header] > 1) c.header += ' [' + c.key + ']'; });

    const header = [...BASE, ...entryCols.map((c) => c.header), ...lineCols.map((c) => c.header)];
    const rows = [];
    for (const e of list) {
      const v = e.values || {};
      const o = orig(e);
      const ver = (ctx.verificationOf ? ctx.verificationOf(o) : e.verification) || {};
      const by = ctx.completedByOf ? ctx.completedByOf(o) : (isObj(e.completedBy) ? e.completedBy.by : e.completedBy);
      const lead = [ctx.record || '', e.id || '', ctx.dateOf ? ctx.dateOf(o) : dayOf(e.submissionDate || e.submittedAt || e.createdAt),
        ctx.timeOf ? ctx.timeOf(o) : (/import/.test(String(e.source || '')) ? '' : timeOf(e.submittedAt || e.createdAt)),
        (ctx.jobNoOf ? ctx.jobNoOf(o) : v.jobNo) || '', ctx.statusOf ? ctx.statusOf(o) : (e.status || ''), by || '',
        ver.verifiedBy || ver.by || '', ver.verifiedDate ? String(ver.verifiedDate).slice(0, 10) : (ver.date ? String(ver.date).slice(0, 10) : '')];
      const entryCells = entryCols.map((c) => (c.getEntry ? c.getEntry(o) : c.get(v)));
      const items = [];
      listsOf(e).forEach((l) => l.items.forEach((r, i) => items.push({ name: l.name, i: i + 1, r: r || {} })));
      if (!items.length) rows.push([...lead, '', '', ...entryCells, ...lineCols.map(() => '')]);
      items.forEach((it) => rows.push([...lead, it.name, it.i, ...entryCells, ...lineCols.map((c) => c.get(it.r))]));
    }

    const guideHead = ['Column', 'Key', 'Level', 'Type', 'Unit', 'Options', 'Notes'];
    const baseNotes = {
      Record: 'document code of the record', 'Submission id': 'unique id of the entry; rows with the same id are one entry',
      Date: 'date of the entry (YYYY-MM-DD)', Time: 'time the entry was submitted (HH:MM, SAST); blank for imported paper records',
      Status: 'submitted / verified (draft in on-screen exports)', Line: 'which list the row comes from (blank = entry has no list rows)',
      'Line no.': 'position in that list',
    };
    const guide = [guideHead,
      ...BASE.map((h) => [h, '', 'entry', 'system', '', '', baseNotes[h] || '']),
      ...entryCols.map((c) => [c.header, c.key, 'entry', c.f.type || '', c.f.unit || '', (c.f.options || []).filter((o) => typeof o !== 'object').join(' | '), c.note || '']),
      ...lineCols.map((c) => [c.header, c.key, 'line', c.f.type || '', c.f.unit || '', (c.f.options || []).filter((o) => typeof o !== 'object').join(' | '), c.note || ''])];
    return { header, rows, guide };
  }

  // CSV text: UTF-8 BOM and CRLF so Excel opens it directly with °C and the like intact.
  function toText(header, rows) {
    const cell = (v) => {
      if (v == null) return '';
      const s = String(v);
      return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    return String.fromCharCode(0xFEFF) + [header, ...rows].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
  }

  return { build, toText, BASE, dayOf, timeOf };
});
