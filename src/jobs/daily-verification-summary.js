// src/jobs/daily-verification-summary.js
// Daily 5pm summary: all submission groups still awaiting verification, grouped by record type.
// Called via POST /api/verification/daily-summary (Bearer API_KEY auth).
// Sends via Resend HTTP API; uses NC_EMAIL_RECIPIENTS env var.
const https = require('https');

const UNION_TABLES = [
  { table: 'sub_abalone_receiving',                 type: 'abalone-receiving' },
  { table: 'sub_drying_process',                    type: 'drying-process' },
  { table: 'sub_dry_cooking',                       type: 'dry-cooking' },
  { table: 'sub_dry_monitoring',                    type: 'dry-monitoring' },
  { table: 'sub_dried_abalone_transfer',            type: 'dried-abalone-transfer' },
  { table: 'sub_grading_production_log_cultivated', type: 'grading-production-log-cultivated' },
  { table: 'sub_salting_oosw',                      type: 'salting-oosw' },
];

function toReadable(recordType) {
  return recordType
    ? recordType.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
    : 'Unknown Record';
}

function fmtDate(d) {
  return d
    ? new Date(d).toLocaleDateString('en-ZA', { timeZone: 'Africa/Johannesburg', dateStyle: 'medium' })
    : '—';
}

function sendResendEmail({ from, to, subject, text, html }) {
  const apiKey = process.env.SMTP_PASS || process.env.RESEND_API_KEY;
  if (!apiKey) return Promise.reject(new Error('No Resend API key (SMTP_PASS or RESEND_API_KEY not set)'));
  const recipients = Array.isArray(to) ? to : [to];
  const body = JSON.stringify({ from, to: recipients, subject, text, html });
  return new Promise((resolve, reject) => {
    const req = https.request({
      hostname: 'api.resend.com', path: '/emails', method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body),
      },
    }, (res) => {
      let data = '';
      res.on('data', (c) => { data += c; });
      res.on('end', () => {
        if (res.statusCode >= 200 && res.statusCode < 300) resolve(JSON.parse(data));
        else reject(new Error(`Resend API ${res.statusCode}: ${data}`));
      });
    });
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

async function runDailyVerificationSummary(prisma) {
  const to = (process.env.NC_EMAIL_RECIPIENTS || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!to.length) {
    console.warn('[daily-summary] NC_EMAIL_RECIPIENTS not set — skipping.');
    return { skipped: true };
  }

  const unionSql = UNION_TABLES.map(
    ({ table, type }) => `SELECT '${type}' AS record_type, "submissionGroupId" AS submission_group_id, "submissionDate" AS submission_date, id AS submission_id FROM ${table} WHERE "submissionGroupId" IS NOT NULL`,
  ).join('\nUNION ALL\n');

  // Groups with at least one submission not yet in VerificationEventEntry
  const rows = await prisma.$queryRawUnsafe(`
    SELECT s.record_type, s.submission_group_id, MIN(s.submission_date) AS submission_date
    FROM (${unionSql}) s
    LEFT JOIN "VerificationEventEntry" vee ON vee."submissionId" = s.submission_id
    WHERE vee."submissionId" IS NULL
    GROUP BY s.record_type, s.submission_group_id
    ORDER BY MIN(s.submission_date) ASC
  `);

  const today = new Date().toLocaleDateString('en-ZA', { timeZone: 'Africa/Johannesburg', dateStyle: 'long' });

  if (!rows.length) {
    // Send a "all clear" email
    const subject = `Verification Summary — ${today} — All clear`;
    const text = `No records are awaiting verification as of ${today}.\n\n---\nAbagold Processing Facility — Automated Alert`;
    const html = `<p style="font-family:sans-serif;font-size:14px">No records are awaiting verification as of <b>${today}</b>. ✓</p><hr><p style="color:#999;font-size:12px">Abagold Processing Facility — Automated Alert</p>`;
    const info = await sendResendEmail({ from: process.env.NC_EMAIL_FROM || 'onboarding@resend.dev', to, subject, text, html });
    console.log(`[daily-summary] All-clear sent id=${info.id}`);
    return { sent: 0, allClear: true };
  }

  // Group by record type
  const byType = new Map();
  for (const row of rows) {
    if (!byType.has(row.record_type)) byType.set(row.record_type, []);
    byType.get(row.record_type).push(row);
  }

  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // Build table rows
  const tableRows = [...byType.entries()].map(([type, groups]) => {
    const oldest = groups[0]; // already sorted ASC
    const hoursOld = oldest.submission_date
      ? Math.floor((Date.now() - new Date(oldest.submission_date).getTime()) / 3600000)
      : '?';
    return { label: toReadable(type), count: groups.length, oldest: fmtDate(oldest.submission_date), hoursOld };
  });

  const textLines = tableRows.map(r => `${r.label.padEnd(32)} ${String(r.count).padStart(3)} group(s)   oldest: ${r.oldest} (${r.hoursOld}h)`);
  const text = [
    `Verification Summary — ${today}`,
    `Total awaiting: ${rows.length} group(s)`,
    '',
    ...textLines,
    '',
    '---',
    'Abagold Processing Facility — Automated Alert',
  ].join('\n');

  const htmlRows = tableRows.map(r =>
    `<tr><td style="padding:4px 12px 4px 4px;color:#333">${esc(r.label)}</td>` +
    `<td style="padding:4px 12px 4px 4px;text-align:right"><b>${r.count}</b></td>` +
    `<td style="padding:4px 4px 4px 12px;color:#777">${esc(r.oldest)}</td>` +
    `<td style="padding:4px 4px 4px 4px;color:${r.hoursOld > 72 ? '#c00' : '#888'}">${r.hoursOld}h</td></tr>`
  ).join('');

  const html = `
<div style="font-family:sans-serif;font-size:14px">
  <p><b>Verification Summary — ${esc(today)}</b><br>
  <span style="color:#555">Total awaiting verification: <b>${rows.length}</b> group(s)</span></p>
  <table cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin-top:8px">
    <thead>
      <tr style="background:#f5f5f5">
        <th style="padding:6px 12px 6px 4px;text-align:left;font-size:12px;color:#888">Record</th>
        <th style="padding:6px 12px 6px 4px;text-align:right;font-size:12px;color:#888">Groups</th>
        <th style="padding:6px 4px;text-align:left;font-size:12px;color:#888">Oldest</th>
        <th style="padding:6px 4px;text-align:left;font-size:12px;color:#888">Age</th>
      </tr>
    </thead>
    <tbody>${htmlRows}</tbody>
  </table>
</div>
<hr>
<p style="color:#999;font-size:12px">Abagold Processing Facility — Automated Alert</p>`;

  const subject = `Verification Summary — ${today} — ${rows.length} awaiting`;
  const info = await sendResendEmail({ from: process.env.NC_EMAIL_FROM || 'onboarding@resend.dev', to, subject, text, html });
  console.log(`[daily-summary] Sent id=${info.id} groups=${rows.length}`);
  return { sent: rows.length };
}

module.exports = { runDailyVerificationSummary };
