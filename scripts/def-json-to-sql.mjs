// Bring a record definition in the DATABASE up to a given config JSON, as SQL for a person to run.
// Use when a committed public/data/record-defs/<key>.json got ahead of the database (it was
// hand-edited). The database is the source of truth: run the SQL, then re-export.
//
//   node --env-file=.env scripts/def-json-to-sql.mjs <recordKey> <config.json> [out.sql]
//
// Reads the current definition rows (read-only), works out the row changes, then PROVES them: the
// changed rows are fed through the real assembleRecordConfig() and must give back exactly the
// target config, or nothing is written. Bumps RecordDefinition.version by one (controlled
// document: the export then snapshots the new revision). linkField / linkRelation and row ids
// are kept for fields that already exist.

import fs from 'fs';
import { createRequire } from 'module';
import { PrismaClient } from '@prisma/client';

const require = createRequire(import.meta.url);
const { assembleRecordConfig } = require('../src/record-def.js');

const [recordKey, jsonPath, outPath] = process.argv.slice(2);
if (!recordKey || !jsonPath) {
  console.error('usage: node --env-file=.env scripts/def-json-to-sql.mjs <recordKey> <config.json> [out.sql]');
  process.exit(2);
}
const target = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
if (target.recordKey !== recordKey) throw new Error('JSON recordKey is ' + target.recordKey);
if (target.rosters) throw new Error('multi-roster records are not supported by this script');

const prisma = new PrismaClient();
const def = await prisma.recordDefinition.findUnique({
  where: { recordKey },
  include: { sections: { orderBy: { position: 'asc' } }, fields: { orderBy: { position: 'asc' } }, autofills: true },
});
await prisma.$disconnect();
if (!def) throw new Error('no definition ' + recordKey);

// ---- split a config field back into RecordFieldDef columns (inverse of record-def.js fieldOut)
const COLS = { key: 1, label: 1, type: 1, required: 1, readOnly: 1, unit: 1, options: 1, group: 1, source: 1, computeFn: 1, computeArgs: 1, validate: 1 };
function fieldRow(f, sectionIndex, parentFieldKey, position) {
  // `spec` is attached at export from the field_specs table; it must never be stored as layout.
  if (f.spec) throw new Error(f.key + ' carries a field spec: strip specs from the target, they live in field_specs');
  const extra = {};
  for (const [k, v] of Object.entries(f)) if (!COLS[k]) extra[k] = v;
  for (const k of ['required', 'readOnly']) if (f[k] != null && typeof f[k] !== 'boolean') throw new Error(f.key + '.' + k + ' not boolean');
  if (f.required === false || f.readOnly === false) throw new Error(f.key + ': explicit false cannot round-trip');
  return {
    sectionIndex, parentFieldKey, position, key: f.key, label: f.label ?? null, type: f.type,
    required: !!f.required, readOnly: !!f.readOnly, unit: f.unit ?? null, options: f.options || [],
    group: f.group ?? null, recordPickSource: f.source ?? null, computeFn: f.computeFn ?? null,
    computeArgs: f.computeArgs ?? null, validateJson: f.validate ?? null,
    extraJson: Object.keys(extra).length ? extra : null,
  };
}

// ---- sections: reuse the existing rows by kind and order
const fieldSecRows = def.sections.filter((s) => s.kind === 'fields');
const rosterRow = def.sections.find((s) => s.kind === 'roster');
const tSecs = target.sections || [];
if (tSecs.length !== fieldSecRows.length) throw new Error(`target has ${tSecs.length} field sections, DB has ${fieldSecRows.length}`);
if (!!target.roster !== !!rosterRow) throw new Error('roster presence differs');

const newSections = def.sections.map((s) => ({ ...s }));
const newFields = [];
let pos = 0;
const secIdx = (row) => def.sections.indexOf(row);
fieldSecRows.forEach((row, i) => {
  const { title, fields, ...rest } = tSecs[i];
  const ns = newSections[secIdx(row)];
  ns.title = title ?? null;
  // afterRoster comes from position when the section sits after the roster; keep it in extraJson
  // otherwise (this record's sections sit before the roster row and carry it explicitly).
  ns.extraJson = Object.keys(rest).length ? rest : null;
  for (const f of fields || []) newFields.push(fieldRow(f, secIdx(row), null, pos++));
});
if (rosterRow) {
  const { title, columns, ...rest } = target.roster;
  const ns = newSections[secIdx(rosterRow)];
  ns.title = title ?? null;
  ns.extraJson = Object.keys(rest).length ? rest : null;
  const parent = def.fields.find((f) => f.sectionIndex === secIdx(rosterRow))?.parentFieldKey ?? '@roster';
  for (const c of columns || []) newFields.push(fieldRow(c, secIdx(rosterRow), parent, pos++));
}

// ---- definition row
// top-level fields (monitoring-log `entryFields`, form-record `fields`): sectionIndex null
const topKey = def.engine === 'monitoring-log' ? 'entryFields' : 'fields';
const otherTop = topKey === 'fields' ? 'entryFields' : 'fields';
if (target[otherTop]) throw new Error(`target has ${otherTop} but a ${def.engine} record assembles top-level fields as ${topKey}`);
for (const f of target[topKey] || []) newFields.push(fieldRow(f, null, null, pos++));

const TOP = new Set(['mount', 'recordKey', 'docCode', 'title', 'docRevisionStart', 'jobInfoGroup', 'roster', 'sections', 'autofill', 'extraBatchFields', 'clientHook', 'fields', 'entryFields']);
const defExtra = {};
for (const [k, v] of Object.entries(target)) if (!TOP.has(k)) defExtra[k] = v;
for (const k of Object.keys(def.extraJson || {})) if (k.startsWith('__fn_')) defExtra[k] = def.extraJson[k];
const newDef = {
  ...def, mount: target.mount ?? null, docCode: target.docCode ?? null, title: target.title ?? null,
  docRevisionStart: target.docRevisionStart ?? null, jobInfoGroup: target.jobInfoGroup ?? null,
  extraJson: defExtra, version: def.version + 1,
};
if ((target.batchField ?? null) !== (def.primaryBatchField ?? target.batchField ?? null)) newDef.primaryBatchField = target.batchField;

// ---- autofills
const newAutofills = (target.autofill || []).map((a) => {
  const { watch, source, matchField, fill, ...rest } = a;
  return { watchKey: watch ?? null, sourceRecordKey: source ?? null, matchField: matchField ?? null, fillMap: fill, extraJson: Object.keys(rest).length ? rest : null };
});

// ---- keep ids / link metadata of existing fields. Each existing row is reused at most once (same
// key and parent, same section preferred); every existing row not reused is deleted, so duplicate or
// orphaned rows (e.g. left pointing at a deleted section) cannot survive.
const keyOf = (f) => f.key + '|' + (f.parentFieldKey ?? '');
const used = new Set();
for (const f of newFields) {
  const cands = def.fields.filter((o) => !used.has(o.id) && keyOf(o) === keyOf(f));
  const o = cands.find((c) => c.sectionIndex === f.sectionIndex) || cands[0];
  if (o) used.add(o.id);
  f.id = o ? o.id : null;
  f.linkField = o ? o.linkField : null;
  f.linkRelation = o ? o.linkRelation : null;
}
const removed = def.fields.filter((o) => !used.has(o.id));
if (removed.some((o) => o.linkField)) throw new Error('would delete a linkField row: ' + removed.filter((o) => o.linkField).map((o) => o.key).join(', '));

// ---- PROOF: the rows left after the SQL are exactly newFields (kept rows updated, others deleted,
// new ones inserted); assemble them and compare with the target
const after = def.fields.filter((o) => !removed.includes(o)).length + newFields.filter((f) => !f.id).length;
if (after !== newFields.length) throw new Error('row bookkeeping error: ' + after + ' rows after SQL, expected ' + newFields.length);
const fake = { recordDefinition: { findUnique: async () => ({ ...newDef, sections: newSections, fields: newFields, autofills: newAutofills }) }, fieldSpec: { findMany: async () => [] } };
const canon = (x) => JSON.stringify(x, (k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v).sort().reduce((o, kk) => ((o[kk] = v[kk]), o), {}) : v));
const got = (await assembleRecordConfig(fake, recordKey)).config;
if (canon(got) !== canon(target)) {
  fs.writeFileSync(jsonPath + '.assembled.json', JSON.stringify(got, null, 1));
  throw new Error('assembled config does not equal the target; see ' + jsonPath + '.assembled.json');
}

// ---- SQL
const q = (v) => (v == null ? 'NULL' : "'" + String(v).replace(/'/g, "''") + "'");
const j = (v) => (v == null ? 'NULL' : q(JSON.stringify(v)) + '::jsonb');
const arr = (a) => (a && a.length ? 'ARRAY[' + a.map(q).join(',') + ']::text[]' : "'{}'::text[]");
const b = (v) => (v ? 'true' : 'false');
const n = (v) => (v == null ? 'NULL' : String(Number(v)));
const rk = q(recordKey);
const L = [];
L.push(`-- ${recordKey}: bring the database definition up to ${jsonPath.replace(/\\/g, '/')}`);
L.push(`-- Generated ${new Date().toISOString()} by scripts/def-json-to-sql.mjs from version ${def.version}. Run in the Supabase SQL editor.`);
L.push('BEGIN;');
L.push(`-- stop if someone changed the definition since this was generated`);
L.push(`DO $$ BEGIN IF (SELECT version FROM "RecordDefinition" WHERE "recordKey" = ${rk}) <> ${def.version} THEN RAISE EXCEPTION '${recordKey} is no longer version ${def.version}; regenerate this SQL'; END IF; END $$;`);
L.push(`UPDATE "RecordDefinition" SET mount = ${q(newDef.mount)}, "docCode" = ${q(newDef.docCode)}, title = ${q(newDef.title)}, "docRevisionStart" = ${n(newDef.docRevisionStart)}, "jobInfoGroup" = ${q(newDef.jobInfoGroup)}, "primaryBatchField" = ${q(newDef.primaryBatchField)}, "extraJson" = ${j(newDef.extraJson)}, version = ${newDef.version}, "updatedAt" = now() WHERE "recordKey" = ${rk};`);
for (const s of newSections) L.push(`UPDATE "RecordSectionDef" SET title = ${q(s.title)}, "extraJson" = ${j(s.extraJson)} WHERE id = ${q(s.id)};`);
for (const o of removed) L.push(`DELETE FROM "RecordFieldDef" WHERE id = ${q(o.id)}; -- removed: ${o.key} (was section ${o.sectionIndex}, ${o.parentFieldKey || 'no parent'})`);
for (const f of newFields) {
  const set = `"sectionIndex" = ${n(f.sectionIndex)}, "parentFieldKey" = ${q(f.parentFieldKey)}, position = ${f.position}, label = ${q(f.label)}, type = ${q(f.type)}, required = ${b(f.required)}, "readOnly" = ${b(f.readOnly)}, unit = ${q(f.unit)}, options = ${arr(f.options)}, "group" = ${q(f.group)}, "recordPickSource" = ${q(f.recordPickSource)}, "computeFn" = ${q(f.computeFn)}, "computeArgs" = ${j(f.computeArgs)}, "validateJson" = ${j(f.validateJson)}, "extraJson" = ${j(f.extraJson)}`;
  if (f.id) L.push(`UPDATE "RecordFieldDef" SET ${set} WHERE id = ${q(f.id)}; -- ${f.key}`);
  else L.push(`INSERT INTO "RecordFieldDef" (id, "recordKey", "sectionIndex", "parentFieldKey", key, label, type, required, "readOnly", unit, options, "group", position, "computeFn", "computeArgs", "recordPickSource", "linkField", "linkRelation", "validateJson", "extraJson") VALUES (gen_random_uuid()::text, ${rk}, ${n(f.sectionIndex)}, ${q(f.parentFieldKey)}, ${q(f.key)}, ${q(f.label)}, ${q(f.type)}, ${b(f.required)}, ${b(f.readOnly)}, ${q(f.unit)}, ${arr(f.options)}, ${q(f.group)}, ${f.position}, ${q(f.computeFn)}, ${j(f.computeArgs)}, ${q(f.recordPickSource)}, NULL, NULL, ${j(f.validateJson)}, ${j(f.extraJson)}); -- new field ${f.key}`);
}
L.push(`DELETE FROM "RecordAutofillDef" WHERE "recordKey" = ${rk};`);
for (const a of newAutofills) L.push(`INSERT INTO "RecordAutofillDef" (id, "recordKey", "watchKey", "sourceRecordKey", "matchField", "fillMap", "extraJson") VALUES (gen_random_uuid()::text, ${rk}, ${q(a.watchKey)}, ${q(a.sourceRecordKey)}, ${q(a.matchField)}, ${j(a.fillMap)}, ${j(a.extraJson)});`);
L.push('COMMIT;');
const sql = L.join('\n') + '\n';
if (outPath) fs.writeFileSync(outPath, sql); else process.stdout.write(sql);
console.error(`${recordKey}: v${def.version} -> v${newDef.version}; ${newFields.filter((f) => !f.id).length} new, ${removed.length} removed (${removed.map((r) => r.key).join(', ') || 'none'}); assembled config verified equal to target`);
