// src/jobs/daily-verification-summary.js
// Daily 5pm summary: every entry still awaiting verification (same list as pages/awaiting-verification.html), per record type.
// Called via POST /api/verification/daily-summary (Bearer API_KEY auth).
// Sends via Resend HTTP API; uses NC_EMAIL_RECIPIENTS env var.
const https = require('https');

const { scanAwaiting } = require('./awaiting-scan');

const SITE_URL = (process.env.SITE_URL || 'https://processing-department.onrender.com').replace(/\/$/, '');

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

  // Same source and rule as the Awaiting Verification page: every record type, every entry.
  const groups = await scanAwaiting(prisma);
  const total = groups.reduce((n, g) => n + g.count, 0);

  const today = new Date().toLocaleDateString('en-ZA', { timeZone: 'Africa/Johannesburg', dateStyle: 'long' });
  const from = process.env.NC_EMAIL_FROM || 'onboarding@resend.dev';
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  if (!total) {
    const subject = `Verification Summary — ${today} — All clear`;
    const text = `No records are awaiting verification as of ${today}.\n\n---\nAbagold Processing Facility — Automated Alert`;
    const html = `<p style="font-family:sans-serif;font-size:14px">No records are awaiting verification as of <b>${today}</b>. ✓</p><hr><p style="color:#999;font-size:12px">Abagold Processing Facility — Automated Alert</p>`;
    const info = await sendResendEmail({ from, to, subject, text, html });
    console.log(`[daily-summary] All-clear sent id=${info.id}`);
    return { sent: 0, allClear: true };
  }

  const tableRows = groups.map((g) => ({
    label: g.docNo ? `${g.docNo} — ${g.name}` : g.name,
    count: g.count,
    oldest: fmtDate(g.oldest),
    hoursOld: g.oldest ? Math.floor((Date.now() - g.oldest.getTime()) / 3600000) : '?',
  }));

  const textLines = tableRows.map((r) => `${r.label.padEnd(48)} ${String(r.count).padStart(4)} entr${r.count === 1 ? 'y  ' : 'ies'}   oldest: ${r.oldest} (${r.hoursOld}h)`);
  const text = [
    `Verification Summary — ${today}`,
    `Total awaiting: ${total} entr${total === 1 ? 'y' : 'ies'} across ${groups.length} record(s)`,
    '',
    ...textLines,
    '',
    `View: ${SITE_URL}/pages/awaiting-verification.html`,
    '',
    '---',
    'Abagold Processing Facility — Automated Alert',
  ].join('\n');

  const htmlRows = tableRows.map((r) =>
    `<tr><td style="padding:4px 12px 4px 4px;color:#333">${esc(r.label)}</td>` +
    `<td style="padding:4px 12px 4px 4px;text-align:right"><b>${r.count}</b></td>` +
    `<td style="padding:4px 4px 4px 12px;color:#777">${esc(r.oldest)}</td>` +
    `<td style="padding:4px 4px 4px 4px;color:${r.hoursOld > 72 ? '#c00' : '#888'}">${r.hoursOld}h</td></tr>`
  ).join('');

  const html = `
<div style="font-family:sans-serif;font-size:14px">
  <p><b>Verification Summary — ${esc(today)}</b><br>
  <span style="color:#555">Total awaiting verification: <b>${total}</b> entr${total === 1 ? 'y' : 'ies'} across <b>${groups.length}</b> record(s)</span></p>
  <table cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin-top:8px">
    <thead>
      <tr style="background:#f5f5f5">
        <th style="padding:6px 12px 6px 4px;text-align:left;font-size:12px;color:#888">Record</th>
        <th style="padding:6px 12px 6px 4px;text-align:right;font-size:12px;color:#888">Entries</th>
        <th style="padding:6px 4px;text-align:left;font-size:12px;color:#888">Oldest</th>
        <th style="padding:6px 4px;text-align:left;font-size:12px;color:#888">Age</th>
      </tr>
    </thead>
    <tbody>${htmlRows}</tbody>
  </table>
  <p><a href="${SITE_URL}/pages/awaiting-verification.html">Open Awaiting Verification</a></p>
</div>
<hr>
<p style="color:#999;font-size:12px">Abagold Processing Facility — Automated Alert</p>`;

  const subject = `Verification Summary — ${today} — ${total} awaiting`;
  const info = await sendResendEmail({ from, to, subject, text, html });
  console.log(`[daily-summary] Sent id=${info.id} entries=${total} records=${groups.length}`);
  return { sent: total, records: groups.length };
}

module.exports = { runDailyVerificationSummary };
