(function () {
  // View PDF (printonly=1): cover the page the instant this script loads, before the record form renders.
  try {
    const q0 = new URLSearchParams(location.search);
    if (q0.get('printonly') === '1' && q0.get('print') === '1' && q0.get('entry') && !document.getElementById('pdfCover')) {
      window.__pdfOnly = true;
      const st0 = document.createElement('style');
      st0.textContent = '@media print{#pdfCover{display:none!important}}';
      document.head.appendChild(st0);
      const cv0 = document.createElement('div');
      cv0.id = 'pdfCover';
      cv0.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:#fff;';
      document.documentElement.appendChild(cv0);
      window.addEventListener('afterprint', () => {
        try {
          const q = new URLSearchParams(location.search);
          if (q.get('closeAfter') === '1') {
            const _t = window.opener || (window.parent !== window ? window.parent : null);
            if (_t) _t.postMessage({ pdfReady: 1 }, location.origin);
          }
          window.close();
        } catch (e) { /* ignore */ }
      });
    }
  } catch (e) { /* ignore */ }
  function el(id) { return document.getElementById(id); }

  // Shared libs loaded on demand from next to this engine: the job picker (search -> confirm
  // popup -> collapse) and JobStatus, which a few record pages never include themselves.
  const LIB_BASE = (function () {
    const s = document.currentScript && document.currentScript.src;
    return s ? s.replace(/[^/]*$/, '') : '../lib/';
  })();
  const libLoads = {};
  function loadLib(file, globalName) {
    if (window[globalName]) return Promise.resolve(window[globalName]);
    if (!libLoads[file]) {
      libLoads[file] = new Promise((resolve) => {
        const s = document.createElement('script');
        s.src = LIB_BASE + file;
        s.onload = () => resolve(window[globalName] || null);
        s.onerror = () => { delete libLoads[file]; resolve(null); };
        document.head.appendChild(s);
      });
    }
    return libLoads[file];
  }
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function uid(prefix) { return prefix + '_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7); }
  function safeKey(s) { return String(s || '').trim().replace(/[\s\/\\'"]+/g, '_'); }

  function download(blob, filename) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 0);
  }

  const STYLE = `
  .fr-app{ font-family:'Segoe UI',system-ui,sans-serif; color:var(--palette-ink,#1b2330); background:var(--palette-paper,#f4f5f3); font-size:13px; line-height:1.4; }
  .fr-app *{ box-sizing:border-box; }
  .fr-app h1,.fr-app h2,.fr-app h3{ margin:0; font-weight:700; }
  .fr-app input,.fr-app select,.fr-app textarea{
    font-family:'IBM Plex Mono','SF Mono',Consolas,monospace; font-size:12.5px; border:1px solid #c9cdd1; border-radius:3px;
    padding:5px 7px; background:#fff; color:var(--palette-ink,#1b2330); width:100%;
  }
  .fr-app input:focus,.fr-app select:focus,.fr-app textarea:focus{ outline:2px solid var(--palette-focus,#2f4356); outline-offset:-1px; }
  .fr-app button{ font-family:'Segoe UI',system-ui,sans-serif; cursor:pointer; border:none; border-radius:3px; font-weight:600; }
  .fr-top{ background:var(--palette-dark,#1d2b38); color:var(--palette-dark-text,#f4f1e8); padding:14px 18px; display:flex; justify-content:space-between; align-items:flex-start; gap:16px; flex-wrap:wrap; }
  .fr-btn{ padding:7px 13px; font-size:12.5px; }
  .fr-btn-primary{ background:var(--palette-primary,#c9832b); color:var(--palette-primary-text,#241a0a); }
  .fr-btn-primary:hover{ background:var(--palette-primary-hover,#dd9536); }
  .fr-btn-flat{ background:#e2e4e3; color:#1b2330; }
  .fr-btn-flat:hover{ background:#d5d8d6; }
  .fr-btn:disabled{ opacity:.45; cursor:not-allowed; }
  .fr-btn-sm{ padding:4px 10px; font-size:10.5px; }
  .fr-btn-delete{ background:#fbe8e6; color:#a3352d; border:1px solid #e8b8b3; }
  .fr-btn-delete:hover{ background:#f5c6c3; color:#7f0000; }
  .fr-body{ padding:16px 18px 60px; max-width:1400px; margin:0 auto; }
  .fr-panel{ background:#fff; border:1px solid var(--palette-border,#e2e4e3); border-radius:6px; margin-bottom:14px; }
  .fr-panel-head{ padding:9px 14px; border-bottom:1px solid var(--palette-border,#e2e4e3); display:flex; justify-content:space-between; align-items:center; background:var(--palette-head-bg,#fbfbfa); border-radius:6px 6px 0 0; gap:10px; flex-wrap:wrap; }
  .fr-panel-head h2{ font-size:12.5px; text-transform:uppercase; letter-spacing:.06em; color:var(--palette-heading,#2f4356); }
  .fr-panel-body{ padding:14px; }
  /* Long lists (submissions, verification queue, verification history) are collapsed
     behind a reveal button so a record opens as a form, not as a wall of rows. */
  .fr-collapsible{ display:none; }
  .fr-collapsible.ml-open, .fr-collapsible.fr-open{ display:block; }
  .fr-reveal-btn{ margin:0 0 10px; }
  .fr-instructions{ display:grid; gap:8px; grid-template-columns:repeat(auto-fit,minmax(220px,1fr)); }
  .fr-instructions .instr-item{ background:var(--palette-head-bg,#fbfbfa); border:1px solid var(--palette-border,#e2e4e3); border-radius:4px; padding:8px 10px; }
  .fr-instructions .instr-item strong{ display:block; font-size:11px; text-transform:uppercase; letter-spacing:.04em; color:var(--palette-label,#54606b); margin-bottom:3px; }
  /* Work instructions are collapsed by default on every viewport -- they are reference
     text, not the task, and push the actual form down the page. One click to read them. */
  .fr-instr-toggle{ display:inline-block; }
  .fr-instr-panel > .fr-panel-body{ display:none; }
  .fr-instr-panel.fr-open > .fr-panel-body{ display:block; }
  .fr-grid{ display:grid; gap:10px; }
  .fr-grid-2{ grid-template-columns:repeat(2,1fr); }
  .fr-grid-3{ grid-template-columns:repeat(3,1fr); }
  .fr-grid-4{ grid-template-columns:repeat(4,1fr); }
  .fr-field{ display:flex; flex-direction:column; gap:3px; font-size:11.5px; color:var(--palette-label,#54606b); font-weight:600; }
  .fr-field.wide{ grid-column:1/-1; }
  .fr-filters{ display:flex; gap:8px; align-items:center; flex-wrap:wrap; margin-bottom:10px; }
  .fr-filters input[type=date]{ width:auto; }
  .fr-filters input[type=text]{ max-width:220px; }
  table.fr-table{ width:100%; border-collapse:collapse; }
  table.fr-table th,table.fr-table td{ border:1px solid var(--palette-border,#e2e4e3); padding:5px 7px; text-align:left; vertical-align:middle; font-size:11.5px; }
  table.fr-table th{ background:var(--palette-head-bg,#fbfbfa); font-size:10.5px; text-transform:uppercase; letter-spacing:.03em; color:var(--palette-label,#54606b); font-weight:700; white-space:nowrap; }
  .fr-muted{ color:#8a939b; }
  /* daily verification log: one block per calendar day, every submission of the day with its values */
  .fr-history-list.fr-daylog-list{ max-height:none; }
  .fr-daylog-day{ border-bottom:1px solid var(--palette-border,#e2e4e3); padding:8px 10px 10px; }
  .fr-daylog-day:last-child{ border-bottom:none; }
  .fr-daylog-head{ display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; font-size:12px; margin-bottom:6px; }
  .fr-daylog-head label{ display:flex; align-items:center; gap:6px; font-weight:700; }
  .fr-daylog-table{ overflow-x:auto; }
  .fr-daylog-table td.fr-daylog-text{ white-space:pre-wrap; min-width:140px; }
  /* monthly log PDF */
  .fr-sheet table.fr-table th,.fr-sheet table.fr-table td{ border:1px solid #000; padding:3px 5px; font-size:10px; }
  .fr-sheet table.fr-table thead{ display:table-header-group; }
  .fr-sheet table.fr-table tr{ page-break-inside:avoid; }
  .fr-sheet tr.fr-monthlog-dh > td{ padding:0 !important; border:none !important; }
  .fr-sheet th.fr-monthlog-title{ font-size:13px; text-align:center; text-transform:none; letter-spacing:0; color:#000; background:#fff; padding:6px; }
  .fr-sheet th.fr-monthlog-title small{ display:block; font-weight:400; font-size:10px; margin-top:2px; }
  .fr-empty{ padding:18px; text-align:center; color:#8a939b; }
  .fr-badge{ display:inline-block; padding:1px 7px; border-radius:9px; font-size:10px; font-weight:700; letter-spacing:.03em; text-transform:uppercase; background:#eceeef; color:#54606b; white-space:nowrap; }
  .fr-badge-ok{ background:var(--palette-ok-bg,#e4f0e6); color:var(--palette-ok,#2f6b3a); }
  .fr-badge-fail{ background:var(--palette-fail-bg,#fbe8e6); color:var(--palette-fail,#a3352d); }
  /* Roster recordpick status badges -- same classes/colors as submissions-log.html so a picked
     record's state reads consistently across pages. */
  .badge{ display:inline-block; padding:2px 8px; border-radius:20px; font-size:10.5px; font-weight:700; white-space:nowrap; }
  .badge-warn{ background:#fbe8e6; color:#a3352d; }
  .badge-ok{ background:#e8f3ec; color:#2f7a52; }
  .badge-muted{ background:#eee; color:#777; }
  .badge-info{ background:#e6eefb; color:#1d4ed8; }
  .fr-recordpick{ display:flex; flex-direction:column; gap:4px; }
  .fr-recordpick a.rec{ color:var(--palette-primary,#c9832b); text-decoration:none; font-weight:600; font-size:11px; }
  .fr-recordpick a.rec:hover{ text-decoration:underline; }
  .fr-upload{ display:flex; flex-wrap:wrap; align-items:center; gap:8px; }
  .fr-upload-info{ font-size:11.5px; color:#8a939b; }
  .fr-upload a.fr-upload-dl{ color:var(--palette-primary,#c9832b); text-decoration:none; font-weight:600; font-size:11px; }
  .fr-upload a.fr-upload-dl:hover{ text-decoration:underline; }
  .fr-locked{ padding:8px 11px; margin-bottom:10px; border-left:3px solid var(--palette-ok,#2f6b3a); background:var(--palette-ok-bg,#e4f0e6); color:var(--palette-ok,#2f6b3a); font-size:11.5px; font-weight:600; }
  .fr-notice{ display:none; padding:8px 12px; border-radius:4px; font-size:11.5px; font-weight:600; margin-bottom:10px; }
  .fr-notice.show{ display:block; }
  .fr-notice-due{ background:var(--palette-fail-bg,#fbe8e6); color:var(--palette-fail,#a3352d); border:1px solid #e8b8b3; }
  .fr-notice-provisional{ background:#fbf0dc; color:#8a5a10; border:1px solid #e8d3a8; }
  .fr-app input.fr-provisional,.fr-app select.fr-provisional{ background:#fdf7ea; border-color:#d9ac5a; }
  .fr-history-list{ max-height:220px; overflow:auto; border:1px solid var(--palette-border,#e2e4e3); border-radius:4px; }
  .fr-history-item{ padding:7px 10px; border-bottom:1px solid var(--palette-border,#e2e4e3); display:flex; justify-content:space-between; align-items:center; gap:10px; font-size:11.5px; }
  .fr-history-item:last-child{ border-bottom:none; }
  .fr-section-title{ font-size:11px; text-transform:uppercase; letter-spacing:.05em; color:var(--palette-label,#54606b); margin:14px 0 8px; }
  .fr-section-title:first-child{ margin-top:0; }
  .fr-section-collapsible{ margin:14px 0 8px; }
  .fr-section-collapsible:first-child{ margin-top:0; }
  .fr-section-collapsible > .fr-section-title{ cursor:pointer; margin:0 0 8px; list-style:none; }
  .fr-section-collapsible > .fr-section-title::-webkit-details-marker{ display:none; }
  .fr-section-collapsible > .fr-section-title::before{ content:'\\25B8'; display:inline-block; width:1em; transition:transform .15s; }
  .fr-section-collapsible[open] > .fr-section-title::before{ content:'\\25BE'; }
  .fr-section-summary{ font-family:'IBM Plex Mono','SF Mono',Consolas,monospace; text-transform:none; letter-spacing:0; color:var(--palette-ink,#1b2330); font-weight:700; }
  .fr-section-summary:not(:empty){ margin-left:8px; }
  .fr-collapse-ctl{ display:flex; justify-content:flex-end; gap:6px; align-items:center; margin:0 0 6px; font-size:12px; }
  .fr-collapse-ctl button{ background:none; border:0; padding:6px 4px; color:var(--palette-link,#1f5fa8); text-decoration:underline; cursor:pointer; font-size:12px; }
  .fr-collapse-ctl button:focus-visible, .fr-section-collapsible > summary:focus-visible{ outline:2px solid var(--palette-ink,#1b2330); outline-offset:2px; }
  .fr-section-collapsible > summary.fr-section-title{ min-height:44px; display:flex; align-items:center; }
  @media (prefers-reduced-motion:reduce){ .fr-section-collapsible > .fr-section-title::before{ transition:none; } }
  .fr-roster-row{ display:flex; gap:8px; align-items:flex-end; margin-bottom:6px; flex-wrap:wrap; }
  .fr-roster-row .fr-field{ flex:1; }
  /* A row the operator has finished collapses to a one-line summary; "Edit" reopens it. */
  .fr-roster-row-collapsed > .fr-field,
  .fr-roster-row-collapsed > [data-remove-roster-row]{ display:none; }
  .fr-roster-summary{ flex:1 1 100%; display:flex; gap:12px; align-items:center; padding:3px 0;
    font-size:12.5px; color:var(--palette-ink,#1b2330); }
  .fr-roster-summary-text{ font-family:'IBM Plex Mono','SF Mono',Consolas,monospace; }
  @media print{ .fr-roster-summary{ display:none; }
    .fr-roster-row-collapsed > .fr-field, .fr-roster-row-collapsed > [data-remove-roster-row]{ display:block; } }
  .fr-modal-overlay{ position:fixed; inset:0; background:rgba(20,25,30,.5); z-index:500; align-items:center; justify-content:center; }
  .fr-modal-inner{ background:#fff; border-radius:8px; width:min(880px,94vw); max-height:90vh; overflow:auto; padding:16px; }
  .fr-modal-inner h2{ font-size:13px; text-transform:uppercase; letter-spacing:.05em; color:var(--palette-heading,#2f4356); margin-bottom:10px; }
  .fr-actions{ display:flex; gap:10px; justify-content:flex-end; margin-top:10px; flex-wrap:wrap; align-items:center; }
  .fr-toast{ position:fixed; bottom:18px; left:50%; transform:translateX(-50%); background:var(--palette-dark,#1d2b38); color:#fff; padding:9px 18px; border-radius:20px; font-size:12px; z-index:999; opacity:0; pointer-events:none; transition:opacity .25s; }
  .fr-toast.show{ opacity:1; }
  /* Submission list can carry more columns than a phone is wide -- scroll it
     inside the panel rather than letting it stretch the page. */
  .fr-table-wrap{ overflow-x:auto; -webkit-overflow-scrolling:touch; }
  @media (max-width:1024px){
    .fr-grid-3{ grid-template-columns:repeat(2,1fr); }
    .fr-grid-4{ grid-template-columns:repeat(2,1fr); }
    .fr-body{ padding:14px 14px 60px; }
    /* Tablet type scale + finger-sized tap targets (iPad portrait sits above
       the 768px phone breakpoint). */
    .fr-app{ font-size:14px; }
    .fr-field{ font-size:13.5px; }
    .fr-field span.hint{ font-size:12px; }
    .fr-panel-head h2{ font-size:13.5px; }
    .fr-app input,.fr-app select,.fr-app textarea{ font-size:15px; min-height:44px; }
    .fr-app table.fr-table input,.fr-app table.fr-table select,.fr-app table.fr-table textarea{ font-size:13px; min-height:0; }
    .fr-btn{ min-height:44px; }
  }
  @media (max-width:900px){ .fr-grid-2,.fr-grid-3,.fr-grid-4{grid-template-columns:1fr;} }
  @media (max-width:768px){
    .fr-top{ padding:10px 12px; gap:10px; }
    .fr-body{ padding:10px 12px 60px; }
    .fr-panel-head{ padding:8px 10px; }
    .fr-panel-body{ padding:10px; }
    /* >=16px stops iOS Safari zooming the page on focus. Inputs inside the
       submissions table stay compact -- that table scrolls instead. */
    .fr-app input,.fr-app select,.fr-app textarea{ font-size:16px; padding:8px; min-height:44px; }
    .fr-app table.fr-table input,.fr-app table.fr-table select,.fr-app table.fr-table textarea{ font-size:13px; padding:4px; min-height:0; }
    /* Label text, section titles and instructions scale up too -- 11-12px is
       unreadable on a phone without zooming. Field labels hit the 16px
       readable-without-zooming floor; hints/headers step down but stay legible. */
    .fr-app{ font-size:16px; }
    .fr-field{ font-size:16px; }
    .fr-field span.hint{ font-size:13px; }
    .fr-panel-head h2{ font-size:15px; }
    .fr-section-title{ font-size:14px; }
    .fr-instructions .instr-item strong{ font-size:13px; }
    .fr-btn{ min-height:44px; font-size:16px; }
    /* Small/secondary buttons still get a 44px tap target -- padding makes
       up the difference rather than the visible box growing. */
    .fr-btn-sm{ min-height:44px; padding:10px 14px; font-size:14px; }
    /* Y/N/None toggle buttons -- undersized (32px/12px) at the default scale;
       give them the same 44px tap target as every other button on a phone. */
    .ml-yesno button{ min-height:44px; font-size:15px; padding:10px; }
    .fr-filters{ gap:6px; }
    .fr-filters label,.fr-filters input[type=text]{ flex:1 1 140px; max-width:none; }
    .fr-filters input[type=date]{ width:100%; }
    /* Roster rows are a horizontal strip of inputs on desktop; on a phone they
       stack, with the remove button on its own full-width line. */
    .fr-roster-row{ flex-direction:column; align-items:stretch; gap:6px; padding:8px; border:1px solid var(--palette-border,#e2e4e3); border-radius:4px; margin-bottom:8px; }
    .fr-roster-row .fr-btn-sm{ align-self:flex-end; }
    .fr-modal-inner{ width:100vw; max-width:100vw; min-height:100vh; max-height:100vh; border-radius:0; padding:14px; }
    .fr-actions{ justify-content:flex-start; }
    .fr-actions .fr-btn{ flex:1 1 auto; }
  }
  @media (max-width:480px){
    .fr-top{ padding:8px 10px; }
    .fr-body{ padding:8px 10px 60px; }
    .fr-panel-body{ padding:8px; }
    .fr-filters label,.fr-filters input[type=text]{ flex:1 1 100%; }
    .fr-actions .fr-btn{ flex:1 1 100%; }
    .fr-actions .fr-btn-sm{ flex:0 1 auto; }
  }
  /* Print sheet: one submission laid out as the paper form. Hidden on screen; the
     whole on-screen app is swapped out for it while printing. */
  .fr-sheet{ display:none; color:#000; font-family:'Segoe UI',system-ui,sans-serif; font-size:12px; }
  .fr-sheet .fr-sheet-page{ page-break-after:always; }
  .fr-sheet .fr-sheet-page:last-child{ page-break-after:auto; }
  .fr-sheet h3{ font-size:12px; text-transform:uppercase; letter-spacing:.05em; margin:9px 0 4px; font-weight:400; }
  .fr-sheet h3:first-child{ margin-top:0; }
  .fr-sheet table{ width:100%; border-collapse:collapse; margin-bottom:7px; }
  .fr-sheet td,.fr-sheet th{ border:1px solid #000; padding:3px 5px; vertical-align:top; text-align:left; font-size:12px; color:#000; }
  .fr-sheet th{ background:#eee; font-weight:700; }
  .fr-sheet td.fr-sheet-lbl{ font-weight:700; width:26%; background:#eee; }
  .fr-sheet table.fr-sheet-summary{ table-layout:fixed; }
  .fr-sheet table.fr-sheet-summary th,.fr-sheet table.fr-sheet-summary td{ text-align:center; }
  .fr-sheet table.fr-sheet-summary td{ font-weight:700; height:18px; }
  .fr-sheet .fr-sheet-sign td{ height:26px; font-size:14px; }
  .fr-sheet .fr-sheet-sign td.fr-sheet-lbl{ width:13%; }
  .fr-sheet .fr-sheet-sign{ page-break-inside:avoid; break-inside:avoid; }
  /* printCompact: single-page compact layout (e.g. REC 7.4.1 drying process) */
  .fr-sheet.fr-sheet-compact{ font-size:11.5px; }
  .fr-sheet.fr-sheet-compact h3{ font-size:11.5px; margin:5px 0 2px; }
  .fr-sheet.fr-sheet-compact table{ margin-bottom:4px; }
  .fr-sheet.fr-sheet-compact td,.fr-sheet.fr-sheet-compact th{ padding:2px 4px; font-size:11.5px; }
  .fr-sheet.fr-sheet-compact .fr-sheet-sign td{ height:20px; font-size:13px; }
  .fr-sheet.fr-sheet-compact h3{ font-weight:700; letter-spacing:.06em; margin:8px 0 3px; }
  .fr-sheet.fr-sheet-compact table{ table-layout:fixed; }
  .fr-sheet.fr-sheet-compact td,.fr-sheet.fr-sheet-compact th{ vertical-align:middle; overflow-wrap:anywhere; }
  .fr-sheet.fr-sheet-compact td.fr-sheet-lbl{ background:#eee; font-size:10.5px; }
  .fr-sheet.fr-sheet-compact table.fr-sheet-grid td.fr-sheet-lbl{ width:auto; }
  .fr-sheet.fr-sheet-compact table.fr-sheet-grid td{ height:16px; }
  .fr-sheet.fr-sheet-compact table.fr-sheet-flat th{ text-align:center; font-size:10.5px; }
  .fr-sheet.fr-sheet-compact table.fr-sheet-flat td{ text-align:center; height:15px; }
  /* REC 7.4.0 print layout (roster.slides): A4 portrait, 9 pt body, 8 pt labels, black and white */
  .fr-sheet .fr-dc{ font-size:9pt; }
  .fr-sheet .fr-dc table{ width:100%; border-collapse:collapse; margin:0 0 3mm; table-layout:fixed; }
  .fr-sheet .fr-dc td,.fr-sheet .fr-dc th{ border:0.5pt solid #000; padding:1mm 1.5mm; font-size:9pt; text-align:left; vertical-align:middle; height:5.2mm; overflow-wrap:anywhere; }
  .fr-sheet .fr-dc td.dc-l,.fr-sheet .fr-dc th.dc-colhead{ font-size:8pt; font-weight:700; background:#eee; }
  .fr-sheet .fr-dc .dc-job td.dc-l{ background:#eee; }
  .fr-sheet .fr-dc .dc-bhead{ font-size:10pt; font-weight:700; background:#eee; border:1pt solid #000; padding:1mm 2mm; margin:3mm 0 0; }
  .fr-sheet .fr-dc table.dc-strip{ table-layout:auto; }
  .fr-sheet .fr-dc .dc-strip td.dc-l{ white-space:nowrap; }
  .fr-sheet .fr-dc .dc-strip td:not(.dc-l):not(.dc-sec){ min-width:12mm; }
  .fr-sheet .fr-dc .dc-sec{ font-size:9pt; font-weight:700; background:#eee; width:12%; }
  .fr-sheet .fr-dc .dc-pots th{ font-size:8pt; font-weight:700; background:#eee; text-align:center; }
  .fr-sheet .fr-dc .dc-pots th.dc-cook{ font-size:10pt; text-align:left; }
  .fr-sheet .fr-dc .dc-batch{ page-break-inside:avoid; break-inside:avoid; }
  .fr-sheet .fr-dc .dc-oos{ border:1pt solid #000; padding:1.5mm 2mm; margin:0 0 2mm; font-weight:700; color:#b30000; page-break-inside:avoid; }
  /* sign-off: same block as before, smaller type only */
  .fr-sheet .fr-dc table.fr-sheet-sign{ table-layout:auto; margin-top:4mm; }
  .fr-sheet .fr-dc .fr-sheet-sign td{ font-size:9pt; height:9mm; }
  .fr-sheet .fr-dc .fr-sheet-sign td.fr-sheet-lbl{ font-size:8pt; width:13%; background:none; }
  @media print{
    @page{ size:A4; margin:12mm;
      @bottom-right{ content:"Page " counter(page) " of " counter(pages); font-family:'Segoe UI',system-ui,sans-serif; font-size:10px; color:#4a4a4a; }
    }
    body{ background:#fff; }
    .no-print{ display:none !important; }
    .fr-top{ display:none !important; }
    .fr-app{ font-size:10px; }
    .fr-table-wrap{ overflow:visible !important; }
    /* Printing swaps the app for the filled sheets -- the on-screen body is a
       submissions browser (filters, list, buttons), none of which is the record. */
    body.fr-printing .fr-body{ display:none !important; }
    body.fr-printing .fr-sheet{ display:block; }
  }
  /* Yes/No button group styles copied from monitoring-log.js to match appearance */
  .ml-yesno{ display:flex; gap:10px; }
  .ml-yesno button{ flex:1; padding:7px 10px; font-size:12px; min-height:32px; border:1px solid #c9cdd1 !important; background:#fff; color:#54606b; }
  .ml-yesno button:hover:not(:disabled){ border-color:#8a939b !important; }
  /* Which answer is "good" (green) vs "bad" (red) varies by question -- set via
     data-good="Yes"|"No" on the .ml-yesno span (defaults to Yes when absent). */
  .ml-yesno[data-good="Yes"] button.on[data-v="Yes"], .ml-yesno[data-good="No"] button.on[data-v="No"], .ml-yesno:not([data-good]) button.on[data-v="Yes"]{ background:var(--palette-ok-bg,#e8f3ec); border-color:var(--palette-ok,#2f7a52) !important; color:var(--palette-ok,#2f7a52); }
  .ml-yesno[data-good="Yes"] button.on[data-v="No"], .ml-yesno[data-good="No"] button.on[data-v="Yes"], .ml-yesno:not([data-good]) button.on[data-v="No"]{ background:var(--palette-fail-bg,#fbe8e6); border-color:var(--palette-fail,#a3352d) !important; color:var(--palette-fail,#a3352d); }
  .ml-yesno button:disabled{ opacity:.55; cursor:not-allowed; }
  .fr-jobnumber{ display:flex; gap:6px; align-items:center; flex-wrap:wrap; }
  .fr-jobnumber select{ width:auto; min-width:70px; }
  .fr-jobnumber input.fr-jn-digits{ width:auto; flex:1; min-width:80px; }
  .fr-jn-hint{ font-size:10.5px; font-weight:500; color:#8a939b; font-family:'IBM Plex Mono',monospace; }
  .fr-jn-hint.bad{ color:var(--palette-fail,#a3352d); }
  .fr-trolley-banner{ display:flex; gap:16px; align-items:baseline; padding:10px 14px;
    border-top:1px solid #d0d3d6; border-bottom:1px solid #d0d3d6; margin:12px 0;
    background:var(--surface-raised,#f7f8f8); border-radius:4px; }
  .fr-trolley-lbl{ font-size:13px; color:#54606b; }
  .fr-trolley-val{ font-size:22px; font-weight:700; color:#1a2026; }
  .fr-summary-table{ width:100%; table-layout:fixed; border-collapse:collapse; margin:12px 0;
    background:var(--surface-raised,#f7f8f8); border:1px solid #d0d3d6; border-radius:4px; }
  .fr-summary-table td{ padding:8px 12px; border-left:1px solid #d0d3d6; vertical-align:top; }
  .fr-summary-table td:first-child{ border-left:0; }
  .fr-summary-lbl{ display:block; font-size:12px; color:#54606b; margin-bottom:2px; }
  .fr-summary-val{ display:block; font-size:18px; font-weight:700; color:#1a2026; overflow-wrap:anywhere; }
  @media (max-width:600px){ .fr-summary-table td{ padding:6px 8px; } .fr-summary-val{ font-size:15px; } }
  .fr-roster-totals{ font-size:11px; color:#54606b; margin-top:6px; font-weight:600; }
  /* fr-compact: one fixed field size (a quarter of the form) for everything that isn't free
     data entry -- a roster's quick-capture line, all-computed sections (totals), Completed by. */
  .fr-grid.fr-compact, .rt-content .fr-grid.fr-compact, body.rt-pc .rt-content .fr-grid.fr-compact{
    grid-template-columns:repeat(4,minmax(0,1fr)); align-items:end; }
  @media (max-width:699px){ .fr-grid.fr-compact, .rt-content .fr-grid.fr-compact, body.rt-pc .rt-content .fr-grid.fr-compact{
    grid-template-columns:repeat(2,minmax(0,1fr)); } }
  .fr-quick-entry{ margin:4px 0 12px; }
  .fr-quick-entry .fr-qe-btn .fr-btn{ width:100%; white-space:nowrap; }
  /* captured rows under a quick-capture line: one slim line each, same columns as the line above
     (its labels are the headings), no per-row card */
  .fr-qe-list .fr-roster-row, .rt-content .fr-qe-list .fr-roster-row, body.rt-pc .rt-content .fr-qe-list .fr-roster-row{
    display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); grid-auto-flow:row; gap:0 18px; align-items:center;
    padding:6px 0; margin:0; border:0; border-top:1px solid var(--rt-border,#e3e6e4); border-radius:0; background:transparent; }
  @media (max-width:699px){ .fr-qe-list .fr-roster-row, .rt-content .fr-qe-list .fr-roster-row{ grid-template-columns:repeat(2,minmax(0,1fr)) 44px; gap:0 10px; } }
  .fr-qe-list .fr-roster-row > .fr-field, .rt-content .fr-qe-list .fr-roster-row > .fr-field{ font-size:0; gap:0; }
  .fr-qe-list .fr-roster-row > .fr-field input, .rt-content .fr-qe-list .fr-roster-row > .fr-field input{ font-size:15px; min-height:38px; }
  .fr-qe-list .fr-roster-row [data-remove-roster-row], .rt-content .fr-qe-list .fr-roster-row [data-remove-roster-row],
  body.rt-pc .rt-content .fr-qe-list .fr-roster-row [data-remove-roster-row]{
    grid-column:auto; justify-self:start; width:44px; min-height:38px; padding:0; }
  /* the worded Delete button (shown only on a row opened with Edit) needs room for its label */
  .fr-roster-row .fr-row-del, .rt-content .fr-roster-row .fr-row-del, .rt-content .fr-qe-list .fr-roster-row .fr-row-del,
  body.rt-pc .rt-content .fr-roster-row .fr-row-del, body.rt-pc .rt-content .fr-qe-list .fr-roster-row .fr-row-del{
    width:auto; padding:0 14px; white-space:nowrap; color:var(--rt-fail,#a3352d); }
  @media (max-width:699px){ .fr-qe-list .fr-roster-row, .rt-content .fr-qe-list .fr-roster-row{ grid-template-columns:repeat(2,minmax(0,1fr)) auto; } }
  /* "Delete this row?" bubble anchored to the Delete button */
  .fr-del-bubble{ position:fixed; z-index:600; background:#fff; border:1px solid var(--rt-border,#d5d9dc); border-radius:10px;
    box-shadow:0 8px 28px rgba(20,25,30,.28); padding:12px 14px; max-width:min(300px,92vw); font-family:var(--rt-font,system-ui,-apple-system,'Segoe UI',sans-serif); font-size:14px; color:var(--palette-ink,#1b2330); }
  .fr-del-bubble-msg{ font-weight:600; margin-bottom:10px; }
  .fr-del-bubble-detail{ font-weight:400; font-size:12.5px; margin-top:3px; color:#555; word-break:break-word; }
  .fr-del-bubble-actions{ display:flex; gap:8px; justify-content:flex-end; }
  .fr-del-bubble-actions button{ min-height:40px; padding:0 16px; border-radius:6px; border:1px solid var(--rt-border,#d5d9dc); background:#fff; font:inherit; font-weight:600; cursor:pointer; }
  .fr-del-bubble-actions .fr-del-yes{ background:var(--rt-fail,#a3352d); border-color:var(--rt-fail,#a3352d); color:#fff; }
  /* roster.jobNumbered: the crate number is a greyed-out label, never an input (the server assigns it) */
  .fr-crate-no{ pointer-events:none; user-select:none; }
  .fr-crate-val{ display:inline-block; min-width:3.2em; padding:.5em .8em; background:#eceff1; color:#555; border:1px solid #d5d9dc;
    border-radius:6px; font-weight:600; text-align:center; }
  .fr-crate-old{ font-weight:400; color:#777; font-size:.85em; }
  .fr-crate-gate{ margin:.4em 0; padding:.5em .8em; background:#fff8e1; border:1px solid #f0d98a; border-radius:6px; color:#6b5200; }
  /* Transposed roster (rows = field types, columns = cans/entries) */
  .fr-transposed{ border-collapse:collapse; width:100%; font-size:14px; }
  .fr-transposed th,.fr-transposed td{ border:1px solid var(--palette-border,#d8dbe2); padding:5px 8px; text-align:left; vertical-align:middle; }
  .fr-transposed thead th{ background:var(--palette-surface2,#f3f4f6); font-weight:600; text-align:center; white-space:nowrap; }
  .fr-transposed tbody th{ background:var(--palette-surface2,#f3f4f6); font-weight:500; min-width:160px; max-width:200px; white-space:nowrap; }
  .fr-transposed td{ min-width:120px; }
  .fr-transposed td.fr-tp-spec{ background:var(--palette-surface,#f9fafb); color:var(--palette-muted,#6b7280); text-align:center; font-size:13px; }
  .fr-transposed tr.fr-tp-spec-row th{ color:var(--palette-muted,#6b7280); font-weight:400; font-style:italic; }
  .fr-transposed .fr-tp-cell input,.fr-transposed .fr-tp-cell select{ width:100%; min-width:90px; box-sizing:border-box; }
  .fr-transposed .fr-tp-cell{ position:relative; }
  .fr-nc-badge{ display:inline-block; background:#c0392b; color:#fff; font-size:10px; font-weight:700; padding:1px 5px; border-radius:4px; margin-left:4px; vertical-align:middle; letter-spacing:.03em; }
  @media print{ .fr-transposed thead th:last-child,.fr-transposed tfoot{ display:none; } }
  /* compactSizeRange roster — compact select, job-info-matched inputs, inline Add weight button */
  [data-compact] .fr-roster-row [data-col="sizeRange"] select{ width:auto; min-width:90px; max-width:130px; font-size:13px; padding:4px 6px; }
  [data-compact] .fr-roster-row input[type="number"]{ width:90px; text-align:right; box-sizing:border-box; }
  .fr-field-with-btn{ display:inline-flex; align-items:flex-end; gap:8px; flex:none; }
  .fr-field-with-btn > .fr-field{ flex:none; }
  .fr-roster-add-btn{ display:inline-flex; align-items:center; height:38px; padding:0 14px; font-size:14px; background:var(--palette-primary,#a0763a); color:#fff; border:none; border-radius:6px; cursor:pointer; white-space:nowrap; }
  .fr-roster-add-btn:hover{ opacity:.88; }
  @media print{ .fr-roster-add-btn{ display:none; } }`;

  function injectStyleOnce() {
    if (document.getElementById('fr-style')) return;
    const s = document.createElement('style');
    s.id = 'fr-style';
    s.textContent = STYLE;
    document.head.appendChild(s);
  }

  async function storeGet(key, shared) {
    try { const r = await window.storage.get(key, shared); return r ? r.value : null; } catch (e) { return null; }
  }

  async function storeSet(key, value, shared) {
    try { return await window.storage.set(key, value, shared) !== false; }
    catch (e) { console.error('storage set failed', e); return false; }
  }


  // Split a saved job number into the prefix dropdown + digits the field is drawn from. Prefixes come
  // from the same list the dropdown offers (Lookups.jobPrefixes: 3CP, 3DP, CPR, DPR -- two of them
  // START WITH A DIGIT, which the old letters-only pattern could not split, so a saved 3CP/3DP job
  // number loaded back blank). Longest prefix first; the pattern below covers a list that has not
  // loaded yet, with an optional leading digit for the same reason.
  function splitJobNo(value) {
    const s = String(value || '').trim().toUpperCase();
    const list = (window.Lookups ? window.Lookups.get('jobPrefixes') : []) || [];
    const known = list.slice().sort((a, b) => b.length - a.length)
      .find((p) => s.startsWith(p) && /^\d*$/.test(s.slice(p.length)));
    if (known) return { prefix: known, digits: s.slice(known.length) };
    const m = s.match(/^(\d?[A-Z]{2,3})(\d*)$/);
    return m ? { prefix: m[1], digits: m[2] } : { prefix: '', digits: '' };
  }


  function diffHHMM(from, to) {
    const mins = (s) => {
      const m = /^(\d{1,2}):(\d{2})$/.exec(String(s == null ? '' : s).trim());
      return m ? (parseInt(m[1], 10) * 60 + parseInt(m[2], 10)) : null;
    };
    const a = mins(from), b = mins(to);
    if (a == null || b == null) return '';
    let d = b - a;
    if (d < 0) d += 24 * 60;
    return String(Math.floor(d / 60)).padStart(2, '0') + ':' + String(d % 60).padStart(2, '0');
  }


  function lookupMapValue(mapName, key) {
    try {
      const m = window.Lookups && window.Lookups.lists && window.Lookups.lists[mapName];
      return (m && key != null && m[String(key)]) || '';
    } catch (e) { return ''; }
  }


  // Roster batch-sequence numbering: <date>-<01> per row (2-digit, resets each date), not
  // <jobNo>/<n> -- a job can span several processing dates and the date-based code is what's
  // written on the salt/tumble batch tags on the floor. Which field supplies the date is
  // configurable via roster.batchSeqDateField (default 'date'); falls back to '#01' if that
  // field is still blank.
  function formatBatchSeq(dateVal, i) {
    const seq = String(i + 1).padStart(2, '0');
    dateVal = String(dateVal == null ? '' : dateVal).trim();
    return dateVal ? dateVal + '-' + seq : '#' + seq;
  }

  // A `numlist` cell holds several weights in one box ("12.4 + 11.9 + 12.1"). Its value is their sum;
  // null when the cell is blank or any part isn't a number.
  function sumNumList(v) {
    const parts = String(v == null ? '' : v).split(/[+,;\s]+/).filter(Boolean);
    if (!parts.length) return null;
    let total = 0;
    for (const p of parts) {
      if (!/^-?\d+(\.\d+)?$/.test(p)) return null;
      total += parseFloat(p);
    }
    return total;
  }

  function computeRowDerived(col, row) {
    if (col.deriveDuration) return diffHHMM(row[col.deriveDuration.from], row[col.deriveDuration.to]);
    if (col.deriveLookup) return lookupMapValue(col.deriveLookup.map, row[col.deriveLookup.from]);
    // deriveJoin: { parts: ['sizeGrade','binNo'], sep: '-', codeMap: { sizeGrade: { 'Under 8g': 'u8', ... } }, pad: { binNo: 2 } }
    if (col.deriveJoin) {
      const cm = col.deriveJoin.codeMap || {};
      const pd = col.deriveJoin.pad || {};
      const parts = col.deriveJoin.parts.map(k => {
        let v = String(row[k] == null ? '' : row[k]).trim();
        if (cm[k] && cm[k][v] != null) v = String(cm[k][v]);
        if (pd[k] && v) v = v.padStart(pd[k], '0');
        return v;
      });
      return parts.every(Boolean) ? parts.join(col.deriveJoin.sep == null ? '-' : col.deriveJoin.sep) : '';
    }
    // deriveBoxSeq: { base: 'startBinNo', countFrom: 'fullBoxWeight' }
    // binNo = base + 1 + number of filled boxes in the numlist field
    if (col.deriveBoxSeq) {
      const base = Number(row[col.deriveBoxSeq.base] || 0);
      const v = row[col.deriveBoxSeq.countFrom];
      const filled = String(v == null ? '' : v).split(/[+,;\s]+/).filter(p => /^-?\d+(\.\d+)?$/.test(p)).length;
      return String(base + 1 + filled);
    }
    // deriveSum: { add: [...], subtract: [...], require: [...], dp } -- numlist-aware; a missing
    // non-required input counts as 0, a missing required one leaves the result blank.
    if (col.deriveSum) {
      const s = col.deriveSum;
      if ((s.require || []).some(k => sumNumList(row[k]) === null)) return '';
      let total = 0;
      (s.add || []).forEach(k => { total += sumNumList(row[k]) || 0; });
      (s.subtract || []).forEach(k => { total -= sumNumList(row[k]) || 0; });
      return total.toFixed(s.dp == null ? 2 : s.dp);
    }
    return row[col.key] || '';
  }

  // Sum of a roster column over the rows, optionally only those matching sumRosterWhere
  // ({ sizeGrade: '8g-10g' }) -- used by computed top-level fields.
  function sumRosterRows(f, rows) {
    const where = f.sumRosterWhere || null;
    return rows.reduce((sum, r) => {
      if (where) {
        const fail = Object.keys(where).some(k => {
          if (k.endsWith('Prefix')) {
            const field = k.slice(0, -6);
            return !String(r[field] || '').trim().startsWith(String(where[k]));
          }
          return String(r[k] || '').trim() !== String(where[k]);
        });
        if (fail) return sum;
      }
      const n = sumNumList(r[f.sumRosterColumn]);
      return sum + (n === null ? 0 : n);
    }, 0);
  }

  // Roster column visibility: showWhen { field, in:[...] } shows the column only when that row's
  // value of `field` is one of the listed values; showWhen { nonEmpty:true } shows it only when the
  // column itself holds a value (old-entry legacy columns). requiredWhen uses the same condition.
  function rowCond(cond, col, row) {
    if (!cond) return true;
    if (cond.nonEmpty) return String((row || {})[col.key] == null ? '' : row[col.key]).trim() !== '';
    // orNonEmpty: also shown when the column itself holds a value (old blanching cards keep their kg)
    if (cond.orNonEmpty && String((row || {})[col.key] == null ? '' : row[col.key]).trim() !== '') return true;
    return (cond.in || []).indexOf(String((row || {})[cond.field] == null ? '' : row[cond.field])) !== -1;
  }
  function rowColVisible(col, row) { return rowCond(col.showWhen, col, row); }

  // ---- roster.slides (REC 7.4.0): one slide per pot -------------------------------------------------------
  const slideBlank = (v) => String(v == null ? '' : v).trim() === '';
  const slideAdditions = (roster) => {
    const out = {};
    (roster.columns || []).filter(c => c.addition).forEach(c => {
      const a = out[c.addition] || (out[c.addition] = { key: c.addition });
      a[c.additionRole === 'kg' ? 'kgCol' : 'batchCol'] = c;
    });
    return Object.keys(out).map(k => out[k]);
  };
  // A slide nothing was ever chosen or typed on is ignored at submit.
  function slideIsBlank(roster, row) {
    return slideBlank(row.process) && !(roster.columns || []).some(c => !c.hidden && !slideBlank(row[c.key]));
  }
  // Labels still to fill on a slide (empty list = complete). Required columns that this stage shows, plus a
  // ticked addition that lacks its weight or its batch code. Legacy / hidden / addition columns never block.
  function slideMissing(roster, row) {
    if (slideBlank(row.process)) return ['Blanching or Cooking'];
    const miss = [];
    (roster.columns || []).forEach(c => {
      if (c.hidden || c.legacy || c.addition) return;
      if ((c.required || (c.requiredWhen && rowCond(c.requiredWhen, c, row))) && rowColVisible(c, row) && slideBlank(row[c.key])) miss.push(c.label);
    });
    if (row.process === 'Cooking') {
      slideAdditions(roster).forEach(a => {
        const k = a.kgCol && !slideBlank(row[a.kgCol.key]), b = a.batchCol && !slideBlank(row[a.batchCol.key]);
        if (k && !b) miss.push(a.batchCol.label);
        if (b && !k) miss.push(a.kgCol.label);
      });
    }
    return miss;
  }
  // Batch codes stay filled in on this device until the user types a different one. Wrapped: a blocked
  // storage must never break the form.
  const stickyKey = (recordKey, group) => 'fr_sticky:' + recordKey + ':' + group;
  function stickyGet(recordKey, group) {
    try { return window.localStorage.getItem(stickyKey(recordKey, group)) || ''; } catch (e) { return ''; }
  }
  function stickySet(recordKey, group, val) {
    try { if (String(val || '').trim() !== '') window.localStorage.setItem(stickyKey(recordKey, group), String(val).trim()); } catch (e) { /* storage blocked */ }
  }
  function rowMatches(where, row) {
    return !where || Object.keys(where).every(k => where[k].indexOf(String((row || {})[k] == null ? '' : row[k])) !== -1);
  }
  // roster.totals: [{ label, count:true } | { label, sum:'col', where:{col:[values]} }]
  function rosterTotalsText(roster, rows) {
    return (roster.totals || []).map(t => {
      let v;
      if (t.count) v = rows.filter(r => rowMatches(t.where, r) && Object.keys(r).some(k => String(r[k] || '').trim() !== '')).length;
      else v = rows.reduce((a, r) => a + (rowMatches(t.where, r) ? (sumNumList(r[t.sum]) || 0) : 0), 0).toFixed(2);
      return `${t.label}: ${v}`;
    }).join('  ·  ');
  }

  const MONTHS_ABBR = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

  // "D Mon YYYY", e.g. "5 Oct 2026".
  function fmtDateAbbr(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    return d.getDate() + ' ' + MONTHS_ABBR[d.getMonth()] + ' ' + d.getFullYear();
  }

  // "D Mon YYYY HH:MM", e.g. "5 Oct 2026 14:30".
  function fmtDateTimeAbbr(ts) {
    if (!ts) return '—';
    const d = new Date(ts);
    if (isNaN(d.getTime())) return '—';
    const p = n => String(n).padStart(2, '0');
    return fmtDateAbbr(ts) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  // Old name kept so call sites don't change.
  function fmtDDMMYYYY(iso) { return fmtDateAbbr(iso); }

  // A picked record's status comes from two possible sources that disagree on vocabulary:
  // the older per-row index snapshot (status: 'draft'|'submitted', plus a separate verified/
  // verifiedDate pair written at index time) and the server's /api/trace endpoint, which joins
  // live verification state server-side and returns status: 'draft'|'submitted'|'verified'
  // (see attachSubmissionStatus in src/index.js) without touching verified/verifiedDate. Treat
  // status === 'verified' as verified even when the separate `verified` flag wasn't set.
  function recordpickVerified(status, verified) { return status === 'verified' || !!verified; }
  function recordpickAttached(status) { return status === 'submitted' || status === 'verified'; }

  // The 4-state model a picked roster record can be in -- reused wherever a recordpick status
  // badge is rendered (initial HTML and after wireRecordPick updates it on pick/refresh).
  function recordpickBadgeHtml(value, status, verified, verifiedDate) {
    if (!value) return '<span class="badge badge-muted">Not attached</span>';
    if (!recordpickAttached(status)) return '<span class="badge badge-info">Draft — not yet submitted</span>';
    if (!recordpickVerified(status, verified)) return '<span class="badge badge-warn">Awaiting verification</span>';
    const dateStr = verifiedDate ? fmtDDMMYYYY(verifiedDate) : '';
    return '<span class="badge badge-ok">Verified' + (dateStr ? ' (' + esc(dateStr) + ')' : '') + '</span>';
  }

  function fieldInputHtml(id, field, value, row) {
    const v = value == null ? '' : value;
    row = row || {};

      const ro = field.readOnly ? ' readonly' : '';

      if (field.type === 'jobsearch') {
        return `<select id="${id}" data-jobsearch="1"${field.route ? ` data-route="${esc(field.route)}"` : ''}>` +
          (v ? `<option value="${esc(v)}" selected>${esc(v)}</option>` : '<option value="">—</option>') +
          `</select>`;
      }

      if (field.type === 'computed') {
        return `<input type="text" id="${id}" value="${esc(v)}" disabled>`;
      }
      if (field.type === 'jobnumber') {
        const parts = splitJobNo(v);
        const prefixes = ['', ...(field.prefixes || (window.Lookups ? window.Lookups.get('jobPrefixes') : []))];
        const validate = field.validate !== false;
        const pfAttr = field.prefixFill ? ` data-prefix-fill="${esc(JSON.stringify(field.prefixFill))}"` : '';
        return `<span class="fr-jobnumber" data-jobnumber-for="${id}" data-validate="${validate}"${pfAttr}>
            <select class="fr-jn-prefix">${prefixes.map(p => `<option value="${esc(p)}" ${p === parts.prefix ? 'selected' : ''}>${p || '—'}</option>`).join('')}</select>
            <input type="text" class="fr-jn-digits" inputmode="numeric" placeholder="Digits" value="${esc(parts.digits)}">
            <input type="hidden" id="${id}" value="${esc(v)}">
            <span class="fr-jn-hint"></span>
          </span>`;
      }
      if (field.type === 'yesno') {
        return `<span class="ml-yesno" data-yesno-for="${id}" data-good="${field.good === 'No' ? 'No' : 'Yes'}" role="radiogroup">
            ${field.noNone ? '' : `<button type="button" role="radio" data-v="" class="${v === '' ? 'on' : ''}" aria-checked="${v === '' ? 'true' : 'false'}" tabindex="${v === '' ? 0 : -1}">None</button>`}
            <button type="button" role="radio" data-v="Yes" class="${v === 'Yes' ? 'on' : ''}" aria-checked="${v === 'Yes' ? 'true' : 'false'}" tabindex="${v === 'Yes' || (field.noNone && v === '') ? 0 : -1}">${field.noNone ? 'Yes' : 'Y'}</button>
            <button type="button" role="radio" data-v="No" class="${v === 'No' ? 'on' : ''}" aria-checked="${v === 'No' ? 'true' : 'false'}" tabindex="${v === 'No' || (field.noNone && v === '') ? 0 : -1}">${field.noNone ? 'No' : 'N'}</button>
            <input type="hidden" id="${id}" value="${esc(v)}">
          </span>`;
      }

      if (field.type === 'recordpick') {
        const trace = field.source === 'jobtrace' || field.source === 'bintrace';
        const status = row['__' + field.key + '_status'] || '';
        const verified = row['__' + field.key + '_verified'] === '1' || row['__' + field.key + '_verified'] === true;
        const verifiedDate = row['__' + field.key + '_verifiedDate'] || '';
        const href = row['__' + field.key + '_href'] || '';
        const select = `<select id="${id}" data-recordpick="1"` +
          ` data-fill-name="${esc(field.fillName || '')}" data-fill-code="${esc(field.fillCode || '')}"` +
          ` data-fill-map="${esc(JSON.stringify(field.fillMap || {}))}"` +
          ` data-jobtrace="${trace ? esc(field.source) : ''}" data-job-field="${esc(field.jobField || '')}"` +
          ` data-source-record-key="${esc(field.sourceRecordKey || '')}"` +
          ` data-value="${esc(v)}">` +
          (v ? `<option value="${esc(v)}" selected>${esc(v)}</option>` : '<option value="">—</option>') +
          `</select>`;
        return `<span class="fr-recordpick">${select}` +
          `<input type="hidden" id="${id}__status" value="${esc(status)}">` +
          `<input type="hidden" id="${id}__verified" value="${verified ? '1' : ''}">` +
          `<input type="hidden" id="${id}__verifiedDate" value="${esc(verifiedDate)}">` +
          `<input type="hidden" id="${id}__href" value="${esc(href)}">` +
          (v && href ? `<a class="rec" href="${esc(href)}" target="_blank" rel="noopener">View record</a>` : '') +
          `<span id="${id}__badge">${recordpickBadgeHtml(v, status, verified, verifiedDate)}</span>` +
          `</span>`;
      }
      if (field.type === 'segmented') {
        const labels = field.optionLabels || {};
        return `<span class="fr-seg" data-seg-for="${id}" role="radiogroup">` +
          (field.options || []).map(o => `<button type="button" role="radio" class="fr-seg-btn${v === o ? ' on' : ''}" data-v="${esc(o)}" aria-checked="${v === o ? 'true' : 'false'}">${esc(labels[o] || o)}</button>`).join('') +
          `<input type="hidden" id="${id}" value="${esc(v)}"></span>`;
      }
      if (field.type === 'select') {
        const opts = ['', ...(field.options || [])];

        if (v !== '' && opts.indexOf(v) === -1) opts.push(v);
        return `<select id="${id}">${opts.map(o => `<option value="${esc(o)}" ${o === v ? 'selected' : ''}>${o === '' ? '—' : esc(o)}</option>`).join('')}</select>`;
      }
      if (field.type === 'numlist' && field.boxEntry) {
        const parts = String(v || '').split(/[+,;\s]+/).filter(Boolean);
        const total = sumNumList(v);
        return `<span class="fr-boxes" data-boxes-for="${id}"><span class="fr-box-chips">${parts.map((p, n) =>
          `<span class="fr-box-chip">Box ${n + 1}: <b>${esc(p)}</b> kg<button type="button" class="fr-box-del" data-box-del="${n}" aria-label="Remove box ${n + 1}">×</button></span>`).join('')}${parts.length
          ? `<span class="fr-box-sum">${parts.length} box${parts.length === 1 ? '' : 'es'} · ${total == null ? '?' : total.toFixed(2)} kg</span>` : ''}</span>`
          + `<span class="fr-box-entry"><input type="number" step="0.01" inputmode="decimal" class="fr-box-new" placeholder="Box kg"${ro}>`
          + `<button type="button" class="fr-btn fr-btn-sm fr-box-add"${ro ? ' disabled' : ''}>+ Full box</button></span>`
          + `<input type="hidden" id="${id}" value="${esc(v)}"></span>`;
      }
      if (field.type === 'numlist') {
        return `<input type="text" id="${id}" value="${esc(v)}" inputmode="decimal" placeholder="${esc(field.placeholder || 'e.g. 12.4 + 11.9')}"${ro}>`;
      }
      // Tick-to-confirm (e.g. "start weight checked"). Stored as 'Yes' / '' in a hidden input.
      if (field.type === 'confirm') {
        return `<span class="fr-confirm"><input type="checkbox" id="${id}__cb" data-confirm-for="${id}"${v === 'Yes' ? ' checked' : ''}>` +
          `<input type="hidden" id="${id}" value="${v === 'Yes' ? 'Yes' : ''}">` +
          `<span class="fr-confirm-text">${esc(field.confirmText || 'Confirmed')}</span></span>`;
      }
      if (field.type === 'textarea') return `<textarea id="${id}" rows="3"${ro}>${esc(v)}</textarea>`;
      if (field.type === 'number') return `<input type="number" step="any" inputmode="decimal" id="${id}" value="${esc(v)}"${ro}>`;
      if (field.type === 'date') return `<input type="date" id="${id}" value="${esc(v)}"${ro}>`;

      if (field.type === 'time') return window.FRTimePicker ? window.FRTimePicker.html(id, v, field.readOnly, field.seg) : `<input type="time" id="${id}" value="${esc(v)}">`;
      if (field.type === 'datetime') return `<input type="datetime-local" id="${id}" value="${esc(v)}"${ro}>`;

      if (field.type === 'batchseq' || field.type === 'derived') {
        return `<input type="text" id="${id}" value="${esc(v)}" readonly tabindex="-1">`;
      }
      if (field.type === 'upload') {
        // Value is a JSON blob {name,type,size,data} where `data` is a data: URL, stored inline
        // in the submission's own values (same place every other field lands) -- no new table or
        // upload endpoint. Kept small deliberately (see MAX_UPLOAD_BYTES in wireUpload) since it
        // rides the existing JSON column rather than dedicated blob storage.
        let meta = null;
        try { meta = v ? JSON.parse(v) : null; } catch (e) { meta = null; }
        const info = meta ? `${esc(meta.name)} (${Math.round((meta.size || 0) / 1024)} KB)` : 'No file attached';
        return `<span class="fr-upload" data-upload-for="${id}">` +
          `<input type="hidden" id="${id}" value="${esc(v)}">` +
          `<input type="file" id="${id}__file" accept="application/pdf,image/*">` +
          `<span class="fr-upload-info">${info}</span>` +
          (meta ? `<a class="fr-upload-dl" href="${esc(meta.data)}" download="${esc(meta.name)}">Download</a>` +
            `<button type="button" class="fr-btn fr-btn-flat fr-btn-sm" data-upload-remove="1">Remove</button>` : '') +
          `</span>`;
      }
      return `<input type="text" id="${id}" value="${esc(v)}"${ro}>`;
    }


    function wireYesNo(container) {
      container.querySelectorAll('.ml-yesno').forEach(group => {
        const hidden = group.querySelector('input[type=hidden]');
        const buttons = Array.from(group.querySelectorAll('button'));
        const current = hidden ? String(hidden.value) : '';
        group.setAttribute('role', 'radiogroup');
        buttons.forEach((btn, i) => {
          btn.setAttribute('role', 'radio');
          const is = String(btn.dataset.v) === current;
          btn.classList.toggle('on', is);
          btn.setAttribute('aria-checked', is ? 'true' : 'false');
          btn.tabIndex = is ? 0 : -1;

          btn.addEventListener('click', () => {
            if (btn.disabled) return;
            const v = btn.dataset.v;
            if (hidden) hidden.value = v;
            buttons.forEach(b => {
              const on = b.dataset.v === v;
              b.classList.toggle('on', on);
              b.setAttribute('aria-checked', on ? 'true' : 'false');
              b.tabIndex = on ? 0 : -1;
            });
            if (hidden) hidden.dispatchEvent(new Event('input', { bubbles: true }));
          });

          btn.addEventListener('keydown', (ev) => {
            if (btn.disabled) return;
            const key = ev.key;
            let nextIndex = null;
            if (key === 'ArrowRight' || key === 'ArrowDown') nextIndex = (i + 1) % buttons.length;
            else if (key === 'ArrowLeft' || key === 'ArrowUp') nextIndex = (i - 1 + buttons.length) % buttons.length;
            else if (key === 'Home') nextIndex = 0;
            else if (key === 'End') nextIndex = buttons.length - 1;
            else if (key === 'Enter' || key === ' ' || key === 'Spacebar') { ev.preventDefault(); btn.click(); return; }
            if (nextIndex !== null) {
              ev.preventDefault();
              const nb = buttons[nextIndex];
              try { nb.focus(); } catch (e) {}
              nb.click();
            }
          });
        });
      });
    }


    const MAX_UPLOAD_BYTES = 4 * 1024 * 1024; // stored inline in the submission JSON -- keep small

    function wireUpload(container) {
      container.querySelectorAll('.fr-upload').forEach(wrap => {
        if (wrap._uploadWired) return;
        wrap._uploadWired = true;
        const id = wrap.dataset.uploadFor;
        const hidden = el(id);
        const fileInp = el(id + '__file');
        if (!hidden || !fileInp) return;

        function paint() {
          let meta = null;
          try { meta = hidden.value ? JSON.parse(hidden.value) : null; } catch (e) { meta = null; }
          const info = wrap.querySelector('.fr-upload-info');
          if (info) info.textContent = meta ? `${meta.name} (${Math.round((meta.size || 0) / 1024)} KB)` : 'No file attached';
          let dl = wrap.querySelector('.fr-upload-dl');
          let rm = wrap.querySelector('[data-upload-remove]');
          if (meta) {
            if (!dl) { dl = document.createElement('a'); dl.className = 'fr-upload-dl'; wrap.appendChild(dl); }
            dl.href = meta.data; dl.download = meta.name; dl.textContent = 'Download';
            if (!rm) {
              rm = document.createElement('button');
              rm.type = 'button';
              rm.className = 'fr-btn fr-btn-flat fr-btn-sm';
              rm.textContent = 'Remove';
              rm.setAttribute('data-upload-remove', '1');
              wrap.appendChild(rm);
              rm.addEventListener('click', () => {
                hidden.value = '';
                hidden.dispatchEvent(new Event('input', { bubbles: true }));
                paint();
              });
            }
          } else {
            if (dl) dl.remove();
            if (rm) rm.remove();
          }
        }

        fileInp.addEventListener('change', function () {
          const file = this.files && this.files[0];
          this.value = '';
          if (!file) return;
          if (file.size > MAX_UPLOAD_BYTES) {
            alert('That file is larger than 4 MB — pick a smaller one (or a compressed scan).');
            return;
          }
          const reader = new FileReader();
          reader.onload = () => {
            hidden.value = JSON.stringify({ name: file.name, type: file.type, size: file.size, data: String(reader.result) });
            hidden.dispatchEvent(new Event('input', { bubbles: true }));
            paint();
          };
          reader.onerror = () => alert('Could not read that file.');
          reader.readAsDataURL(file);
        });
      });
    }


    // Suggests job number(s) for config.binJobsField (a free-text field, e.g. REC 7.4.4's
    // "Job numbers in bin") from config.binField's value, by looking up which grading-log
    // Collection Bins rows (indexed via roster.binIdColumn, see traceability.js) used that same
    // bin code. Fills only when the jobs field is currently empty -- this is a suggestion the
    // preparer can override, not an overwrite of something they already typed. The two records
    // otherwise capture overlapping info independently (grading log roster row's bin code vs.
    // this record's own free-text list) with nothing tying them together.
    function wireBinJobsAutofill(container, config) {
      if (!config.binField || !config.binJobsField) return;
      const binInput = el('fr_f_' + config.binField);
      const jobsInput = el('fr_f_' + config.binJobsField);
      if (!binInput || !jobsInput || binInput._binJobsWired) return;
      binInput._binJobsWired = true;
      const suggest = async () => {
        const binCode = String(binInput.value || '').trim();
        if (!binCode || String(jobsInput.value || '').trim() || !window.Traceability || !window.Traceability.jobsForBin) return;
        let rows = [];
        try { rows = await window.Traceability.jobsForBin(binCode); } catch (e) { return; }
        const jobs = [...new Set(rows.map(r => r.job_no || r.batch_no).filter(Boolean))];
        if (jobs.length) {
          jobsInput.value = jobs.join(', ');
          jobsInput.dispatchEvent(new Event('input', { bubbles: true }));
        }
      };
      ['change', 'blur'].forEach(ev => binInput.addEventListener(ev, suggest));
    }


    function masterIndexOptions(sourceRecordKey) {
      return ((window.MasterIndexData && window.MasterIndexData.rows) || [])
        .filter(r => !sourceRecordKey || r.recordKey === sourceRecordKey)
        .map(r => ({
          value: String(r.docNo || '').trim(),
          code: String(r.docNo || '').trim(),
          name: String(r.name || '').trim()
        }))
        .filter(o => o.value)
        .map(o => Object.assign(o, { label: o.code + (o.name ? ' — ' + o.name : '') }));
    }

    // Master Index rows are one per RECORD TYPE (its doc code/title), not per submission -- fine
    // for jobtrace/bintrace's true fallback (offering every record type to pick from generically),
    // but wrong for a recordpick scoped to one sourceRecordKey that isn't job/bin-traceable at all
    // (e.g. REC 7.4.8, indexed by agCode): the preparer needs to search actual filed submissions
    // of that one record, not see it listed once as a record type. Reads the same
    // `formrecord:<recordKey>` blob the record's own "View entries" list reads (see storageKey in
    // openForm), so status/verified reflect the real submission, not a server-side trace join.
    async function recordSubmissionOptions(sourceRecordKey) {
      if (!sourceRecordKey) return [];
      let raw = null;
      try { raw = await storeGet('formrecord:' + sourceRecordKey, true); } catch (e) { return []; }
      let subs = [];
      try { subs = raw ? JSON.parse(raw) : []; } catch (e) { subs = []; }
      if (!Array.isArray(subs) || !subs.length) return [];
      const indexRow = ((window.MasterIndexData && window.MasterIndexData.rows) || [])
        .find(r => r.recordKey === sourceRecordKey);
      const code = indexRow ? String(indexRow.docNo || '').trim() : '';
      const pageFile = indexRow ? String(indexRow.href || '') : '';
      return subs.map(sub => {
        const status = sub.verification ? 'verified' : (sub.status === 'draft' ? 'draft' : 'submitted');
        const values = sub.values || {};
        const bits = Object.keys(values).map(k => values[k]).filter(v => v && typeof v !== 'object').slice(0, 3);
        return {
          value: sourceRecordKey + '::' + sub.id,
          code: code,
          name: indexRow ? String(indexRow.name || '') : sourceRecordKey,
          href: pageFile ? pageFile + '#' + sub.id : '',
          values: values,
          status: status,
          verified: !!sub.verification,
          verifiedDate: (sub.verification && sub.verification.verifiedDate) || '',
          label: (code ? code + ' — ' : '') + bits.join(' · ') + ' [' + status + ']'
        };
      });
    }


    async function jobTraceOptions(jobNo, sourceRecordKey) {
      if (!jobNo || !window.Traceability) return [];
      let rows = [];
      try { rows = await window.Traceability.trace(jobNo); } catch (e) { return []; }
      if (sourceRecordKey) rows = rows.filter(r => r.record_key === sourceRecordKey);
      const byKey = {};
      ((window.MasterIndexData && window.MasterIndexData.rows) || []).forEach(r => {
        if (r.recordKey) byKey[r.recordKey] = String(r.docNo || '').trim();
      });
      return rows.map(r => {
        const code = byKey[r.record_key] || '';
        const name = r.record_title || r.record_key || '';
        const when = r.occurred_on || '';
        return {
          value: r.record_key + '::' + r.submission_id,
          code: code,
          name: name,
          href: r.href || '',
          values: r.values || {},
          status: r.status || 'submitted',
          verified: !!r.verified,
          verifiedDate: r.verifiedDate || '',
          label: (code ? code + ' — ' : '') + name + (when ? ' · ' + when : '') + (r.stage ? ' [' + r.stage + ']' : '')
        };
      });
    }


    // For records that only carry a bin code (e.g. boxing-and-labelling), not a job number:
    // resolve the job's bin(s) via Traceability.binsForJob, then trace() each bin code (records
    // opted into the bin index index a self row under batch_link:<binCode>:...) and merge,
    // de-duping by submission. Mirrors jobTraceOptions but hops through the bin_link index first.
    async function binTraceOptions(jobNo, sourceRecordKey) {
      if (!jobNo || !window.Traceability || !window.Traceability.binsForJob) return [];
      let binRows = [];
      try { binRows = await window.Traceability.binsForJob(jobNo); } catch (e) { return []; }
      const bins = [...new Set(binRows.map(r => r.bin_code).filter(Boolean))];
      if (!bins.length) return [];
      const byId = new Map();
      for (const bin of bins) {
        let rows = [];
        try { rows = await window.Traceability.trace(bin); } catch (e) { rows = []; }
        if (sourceRecordKey) rows = rows.filter(r => r.record_key === sourceRecordKey);
        rows.forEach(r => byId.set(r.record_key + '|' + r.submission_id, r));
      }
      const byKey = {};
      ((window.MasterIndexData && window.MasterIndexData.rows) || []).forEach(r => {
        if (r.recordKey) byKey[r.recordKey] = String(r.docNo || '').trim();
      });
      return [...byId.values()].map(r => {
        const code = byKey[r.record_key] || '';
        const name = r.record_title || r.record_key || '';
        const when = r.occurred_on || '';
        return {
          value: r.record_key + '::' + r.submission_id,
          code: code,
          name: name,
          href: r.href || '',
          values: r.values || {},
          status: r.status || 'submitted',
          verified: !!r.verified,
          verifiedDate: r.verifiedDate || '',
          label: (code ? code + ' — ' : '') + name + (when ? ' · ' + when : '') + (r.stage ? ' [' + r.stage + ']' : '')
        };
      });
    }


    // wireRecordPick runs async trace lookups per field and is invoked more than once in quick
    // succession (once on initial render, again on every job-number change/input event -- see the
    // listener wired near the end of openForm). Without a guard, a slower earlier call can still be
    // awaiting its fetches when a newer call starts, finishes, and paints the correct options --
    // then the stale call resolves and overwrites the DOM with its now-outdated (often empty)
    // results. _rpGen is a per-container generation counter: each call captures the generation it
    // started at and, after every await, bails before writing to the DOM if a newer call has since
    // started.
    async function wireRecordPick(container, config) {
      const sels = Array.from(container.querySelectorAll('select[data-recordpick]'));
      if (!sels.length) return;

      const myGen = (container._rpGen = (container._rpGen || 0) + 1);
      const stale = () => container._rpGen !== myGen;

      const traceCache = {};
      for (const sel of sels) {
        let current = sel.dataset.value || sel.value || '';
        let opts = [];
        let tracedMatch = false;
        if (sel.dataset.jobtrace) {
          const mode = sel.dataset.jobtrace; // 'jobtrace' or 'bintrace'
          const jobField = sel.dataset.jobField || ((config && config.batchField) || '');
          const jobInput = jobField ? el('fr_f_' + jobField) : null;
          const jobNo = jobInput ? String(jobInput.value || '').trim() : '';
          const sourceRecordKey = sel.dataset.sourceRecordKey || '';
          const cacheKey = mode + '::' + jobNo + '::' + sourceRecordKey;
          if (jobNo) {
            if (!(cacheKey in traceCache)) {
              traceCache[cacheKey] = mode === 'bintrace'
                ? await binTraceOptions(jobNo, sourceRecordKey)
                : await jobTraceOptions(jobNo, sourceRecordKey);
            }
            opts = traceCache[cacheKey];
            tracedMatch = opts.length > 0;
          }
        }

        if (!opts.length) {
          const scopeKey = sel.dataset.sourceRecordKey || '';
          opts = scopeKey ? await recordSubmissionOptions(scopeKey) : masterIndexOptions();
        }

        if (stale()) return; // a newer wireRecordPick call has started -- don't paint over it

        // Auto-add: an empty required/traced field with exactly one record actually found for
        // this job (or, for bintrace, this job's bin) gets pre-selected rather than left for the
        // preparer to notice and pick by hand -- the "auto-adds the records" behaviour. This only
        // fires off a genuine traced match, never off the broad/filtered master-index fallback,
        // so it never silently guesses at a record that isn't actually linked to this job.
        if (!current && tracedMatch && opts.length === 1) current = opts[0].value;

        if (current && !opts.some(o => o.value === current)) {
          opts = [{ value: current, code: current, name: '', label: current }].concat(opts);
        }
        sel.innerHTML = '<option value="">—</option>' + opts.map(o =>
          `<option value="${esc(o.value)}" data-code="${esc(o.code || '')}" data-name="${esc(o.name || '')}" data-href="${esc(o.href || '')}"` +
          ` data-values="${esc(JSON.stringify(o.values || {}))}"` +
          ` data-status="${esc(o.status || '')}" data-verified="${o.verified ? '1' : ''}" data-verified-date="${esc(o.verifiedDate || '')}"` +
          `${o.value === current ? ' selected' : ''}>${esc(o.label)}</option>`).join('');
        sel.value = current;
        sel.dataset.value = current;

        // Refresh the persisted status/badge from the current option even when nothing was
        // just picked -- e.g. the picked submission got verified elsewhere since this draft
        // was last saved, and the badge should reflect that without requiring a re-pick.
        const currentOpt = current ? sel.options[sel.selectedIndex] : null;
        if (currentOpt && currentOpt.value === current) updateRecordPickStatus(sel, currentOpt);

        if (!sel._recordPickWired) {
          sel._recordPickWired = true;
          sel.addEventListener('change', () => {
            sel.dataset.value = sel.value;
            const opt = sel.options[sel.selectedIndex];
            const row = sel.closest('[data-roster-row]') || container;
            [['fillName', 'name'], ['fillCode', 'code']].forEach(([attr, dataKey]) => {
              const colKey = sel.dataset[attr === 'fillName' ? 'fillName' : 'fillCode'];
              if (!colKey) return;
              const target = row.querySelector(`[id$="_${colKey}"]`);
              if (!target) return;
              target.value = (opt && opt.dataset[dataKey]) || '';
              target.dispatchEvent(new Event('input', { bubbles: true }));
            });
            let fillMap = {};
            try { fillMap = JSON.parse(sel.dataset.fillMap || '{}'); } catch (e) { fillMap = {}; }
            let optValues = {};
            try { optValues = JSON.parse((opt && opt.dataset.values) || '{}'); } catch (e) { optValues = {}; }
            Object.keys(fillMap).forEach((targetColumnKey) => {
              const sourceValueKey = fillMap[targetColumnKey];
              let value = optValues[sourceValueKey];
              if (sourceValueKey === 'nrcsAgCode' && !value) value = optValues.agCode;
              const target = row.querySelector(`[id$="_${targetColumnKey}"]`);
              if (!target) return;
              target.value = value || '';
              target.dispatchEvent(new Event('input', { bubbles: true }));
            });
            updateRecordPickStatus(sel, sel.value ? opt : null);
          });
        }
      }
    }

    // Writes the picked option's status/verified/verifiedDate/href onto this recordpick's
    // persisted hidden fields (so it survives save/reload of a draft, same as fillCode/fillName)
    // and repaints the badge/view-link next to the select.
    function updateRecordPickStatus(sel, opt) {
      const status = (opt && opt.dataset.status) || '';
      const verified = !!(opt && opt.dataset.verified);
      const verifiedDate = (opt && opt.dataset.verifiedDate) || '';
      const href = (opt && opt.dataset.href) || '';
      const value = sel.value || '';
      const statusEl = el(sel.id + '__status');
      const verifiedEl = el(sel.id + '__verified');
      const verifiedDateEl = el(sel.id + '__verifiedDate');
      const hrefEl = el(sel.id + '__href');
      if (statusEl) statusEl.value = status;
      if (verifiedEl) verifiedEl.value = verified ? '1' : '';
      if (verifiedDateEl) verifiedDateEl.value = verifiedDate;
      if (hrefEl) hrefEl.value = href;
      const wrap = sel.closest('.fr-recordpick');
      if (!wrap) return;
      const linkEl = wrap.querySelector('a.rec');
      if (value && href) {
        if (linkEl) linkEl.href = href;
        else wrap.insertAdjacentHTML('beforeend',
          `<a class="rec" href="${esc(href)}" target="_blank" rel="noopener">View record</a>`);
      } else if (linkEl) {
        linkEl.remove();
      }
      const badgeEl = el(sel.id + '__badge');
      if (badgeEl) badgeEl.innerHTML = recordpickBadgeHtml(value, status, verified, verifiedDate);
    }


    function wireJobNumber(container) {
      container.querySelectorAll('.fr-jobnumber').forEach(group => {
        const hidden = group.querySelector('input[type=hidden]');
        const prefixSel = group.querySelector('.fr-jn-prefix');
        const digitsInp = group.querySelector('.fr-jn-digits');
        const hint = group.querySelector('.fr-jn-hint');
        const validate = group.dataset.validate === 'true';
        function sync() {
          if (prefixSel.disabled) return;
          const digits = digitsInp.value.replace(/\D/g, '').slice(0, 8);
          if (digits !== digitsInp.value) digitsInp.value = digits;
          const value = (prefixSel.value && digits) ? prefixSel.value + digits : '';
          hidden.value = value;
          if (!value) {
            hint.textContent = '';
            hint.classList.remove('bad');
          } else if (validate && window.Lookups && window.Lookups.batch) {
            const ok = window.Lookups.batch.isValid(value);
            hint.textContent = ok ? value : '4–8 digits required';
            hint.classList.toggle('bad', !ok);
          } else {
            hint.textContent = value;
            hint.classList.remove('bad');
          }
          hidden.dispatchEvent(new Event('input', { bubbles: true }));
        }
        const prefixFill = (() => { try { return group.dataset.prefixFill ? JSON.parse(group.dataset.prefixFill) : null; } catch (e) { return null; } })();
        prefixSel.addEventListener('change', () => {
          sync();
          if (prefixFill && prefixFill.target && prefixFill.map) {
            const targetEl = container.querySelector('#fr_f_' + prefixFill.target);
            if (targetEl && (targetEl.dataset.prefixFilled === '1' || !targetEl.value)) {
              const mapped = prefixFill.map[prefixSel.value] || '';
              targetEl.value = mapped;
              targetEl.dataset.prefixFilled = mapped ? '1' : '0';
              targetEl.dispatchEvent(new Event('change', { bubbles: true }));
            }
          }
        });
        digitsInp.addEventListener('input', sync);
        // A saved value the dropdown cannot represent (an unknown prefix) must not be blanked just
        // by opening the record: sync() rebuilds the hidden value from the dropdown + digits, which
        // cannot represent it here. Keep what was saved, say so, and let the user re-pick a prefix.
        if (hidden.value && (prefixSel.value + digitsInp.value).toUpperCase() !== String(hidden.value).trim().toUpperCase()) {
          hint.textContent = hidden.value + ' - prefix not recognised, choose one to replace it';
          hint.classList.add('bad');
        } else {
          sync();
        }
      });
    }


  // One-line summary shown in a section header (e.g. "Job 3CP2026-0412 · AG123 · Intake 28 Sep").
  const SUMMARY_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function summaryPart(key, value, isJob) {
    const v = String(value || '').trim();
    if (!v) return '';
    if (isJob) return v;
    const d = v.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (/^(jiReceivingDate|intakeDate)$/.test(key) && d) return 'Intake ' + Number(d[3]) + ' ' + SUMMARY_MONTHS[Number(d[2]) - 1];
    return v;
  }

  function wireSectionSummaries(container) {
    container.querySelectorAll('.fr-section-summary[data-summary-for]').forEach((span) => {
      const keys = (span.getAttribute('data-summary-for') || '').split(',').map((k) => k.trim()).filter(Boolean);
      const pairs = keys.map((k) => ({ k, src: container.querySelector('#fr_f_' + k) })).filter((p) => p.src);
      if (!pairs.length) return;
      const jobKey = pairs[0].src.hasAttribute('data-jobsearch') ? pairs[0].k : null;
      // Optional per-key format ({label, suffix}) for computed figures, e.g. "graded 842.50 kg".
      let fmt = {};
      try { fmt = JSON.parse(decodeURIComponent(span.getAttribute('data-summary-fmt') || '%7B%7D')); } catch (e) { fmt = {}; }
      const numeric = Object.keys(fmt).length > 0;
      const paint = () => {
        const parts = pairs.map((p) => {
          if (!fmt[p.k]) return summaryPart(p.k, p.src.value, p.k === jobKey);
          // computed figure: blank until a real number exists (never NaN / 0)
          const n = parseFloat(p.src.value);
          if (!isFinite(n) || n === 0) return '';
          return (fmt[p.k].label ? fmt[p.k].label + ' ' : '') + p.src.value + (fmt[p.k].suffix || '');
        }).filter(Boolean);
        if (span.dataset.frExtra) parts.push(span.dataset.frExtra);
        span.textContent = parts.length ? '— ' + parts.join('  ·  ') : '';
      };
      pairs.forEach((p) => { p.src.addEventListener('input', paint); p.src.addEventListener('change', paint); });
      // computed inputs are set from code (no events), so follow them while the form is on screen
      if (numeric) { const t = setInterval(() => { if (!span.isConnected) clearInterval(t); else paint(); }, 400); }
      paint();
    });
  }

  // Section-level dynamic product specs: watch a field for agCode changes, load /api/product-data/:code,
  // fill read-only specFrom fields, and update ncBelowSpec NC badges. Used by Water Reading in REC 7.2.11.
  function wireSectionSpecs(container, config) {
    const sections = (config.sections || []).filter(s => s.specsSource && s.specsSource.watchField);
    if (!sections.length) return;
    container._sectionSpecs = container._sectionSpecs || {};
    const specFields = []; // { key, specFrom }
    const ncFields = [];   // { key, ncBelowSpec }
    sections.forEach(sec => {
      (sec.fields || []).forEach(f => {
        if (f.readOnly && f.specFrom) specFields.push({ key: f.key, specFrom: f.specFrom });
        if (f.ncBelowSpec) ncFields.push({ key: f.key, ncBelowSpec: f.ncBelowSpec });
      });
    });
    const updateNc = () => {
      const specs = container._sectionSpecs;
      ncFields.forEach(({ key, ncBelowSpec }) => {
        const inp = el('fr_f_' + key);
        const badge = el('fr_f_' + key + '__nc');
        if (!inp || !badge) return;
        const val = parseFloat(inp.value);
        const limit = parseFloat(specs[ncBelowSpec]);
        badge.hidden = isNaN(val) || isNaN(limit) || val >= limit;
      });
    };
    const watchFields = [...new Set(sections.map(s => s.specsSource.watchField))];
    watchFields.forEach(watchField => {
      const loadAndApply = async () => {
        const watchEl = el('fr_f_' + watchField);
        if (!watchEl) return;
        const code = String(watchEl.value || '').trim();
        let specs = {};
        if (code) {
          try {
            const base = window.FACILITY_API_BASE || 'https://processing-department-api.onrender.com';
            const res = await (window.FacilityApi
              ? window.FacilityApi.fetch(`${base}/api/product-data/${encodeURIComponent(code)}`)
              : fetch(`${base}/api/product-data/${encodeURIComponent(code)}`));
            specs = res.ok ? await res.json() : {};
          } catch (e) { specs = {}; }
        }
        container._sectionSpecs = specs;
        specFields.forEach(({ key, specFrom }) => {
          const inp = el('fr_f_' + key);
          if (inp) inp.value = specs[specFrom] != null ? String(specs[specFrom]) : '';
        });
        updateNc();
      };
      const watchEl = el('fr_f_' + watchField);
      if (watchEl) {
        ['change', 'input'].forEach(ev => watchEl.addEventListener(ev, loadAndApply));
        // Auto-load on init only if no existing spec values already in the fields (historical submissions preserve their own snapshot)
        const hasExisting = specFields.some(({ key }) => { const inp = el('fr_f_' + key); return inp && String(inp.value || '').trim() !== ''; });
        if (!hasExisting && String(watchEl.value || '').trim()) loadAndApply();
      }
    });
    ncFields.forEach(({ key }) => {
      const inp = el('fr_f_' + key);
      if (inp) ['input', 'change'].forEach(ev => inp.addEventListener(ev, updateNc));
    });
    updateNc();
  }

  // "Collapse all / Expand all" for the section blocks (hide only: nothing is removed or reset).
  function wireCollapseAll(container) {
    if (container._frCollapseWired) return;
    container._frCollapseWired = true;
    container.addEventListener('click', (ev) => {
      const b = ev.target.closest && ev.target.closest('[data-fr-collapse]');
      if (!b) return;
      const open = b.getAttribute('data-fr-collapse') === 'open';
      (container.parentElement || container).querySelectorAll('details.fr-section-collapsible').forEach((d) => { d.open = open; });
    });
  }

  // Open every collapsed block around a field, then scroll to it and focus it (validation failures).
  function revealField(target) {
    if (!target) return;
    if (target.matches && target.matches('select[data-jobsearch]')) {
      const wrap = target.closest('.jp-wrap');
      target = (wrap && (wrap.querySelector('.jp-search:not([hidden])') || wrap.querySelector('.jp-change'))) || target.closest('.fr-field, .ml-field') || target;
    }
    for (let d = target.closest('details'); d; d = d.parentElement && d.parentElement.closest('details')) d.open = true;
    try { target.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) { /* older browsers */ }
    if (target.focus) { try { target.focus({ preventScroll: true }); } catch (e) { /* not focusable */ } }
  }

  function focusFreshJobNumber(container) {
    const go = () => {
      const prefix = container.querySelector('.fr-jobnumber .fr-jn-prefix');
      const hidden = container.querySelector('.fr-jobnumber input[type=hidden]');
      if (!prefix || !prefix.isConnected || prefix.disabled || (hidden && hidden.value)) return;
      if (document.activeElement && document.activeElement !== document.body) return;
      try { prefix.focus({ preventScroll: true }); } catch (e) { /* not focusable */ }
    };
    // the record shell re-parents the form shortly after it opens, which drops focus: retry
    go();
    [350, 900].forEach((ms) => setTimeout(go, ms));
  }

  // Print / PDF always shows every block open, whatever is collapsed on screen.
  (function wirePrintExpand() {
    let reopen = [];
    window.addEventListener('beforeprint', () => {
      reopen = Array.prototype.filter.call(document.querySelectorAll('details.fr-section-collapsible:not([open])'), (d) => { d.open = true; return true; });
    });
    window.addEventListener('afterprint', () => { reopen.forEach((d) => { d.open = false; }); reopen = []; });
  })();


  function wireJobRouteCheck(container, config) {
    (allFields(config) || []).forEach((f) => {
      if (!f.matchJobRoute || !window.Lookups || !window.Lookups.batch) return;
      const target = container.querySelector('#fr_f_' + f.key);
      const jobEl = container.querySelector('#fr_f_' + f.matchJobRoute);
      if (!target || !jobEl) return;
      let warn = container.querySelector('#fr_routeWarn_' + f.key);
      if (!warn) {
        warn = document.createElement('div');
        warn.id = 'fr_routeWarn_' + f.key;
        warn.className = 'fr-notice fr-notice-due';
        warn.style.marginTop = '4px';
        (target.closest('.fr-field') || target.parentNode).appendChild(warn);
      }
      const check = () => {
        const bad = target.value && jobEl.value
          && !window.Lookups.batch.routeMatches(jobEl.value, target.value);
        warn.textContent = bad ? window.Lookups.batch.routeError(jobEl.value) : '';
        warn.classList.toggle('show', !!bad);
      };
      [target, jobEl].forEach((el) => {
        el.addEventListener('input', check);
        el.addEventListener('change', check);
      });
      check();
    });
  }


  function wireJobSearch(container, config, autofocus) {
    const fields = allFields(config).filter((f) => f.type === 'jobsearch');
    const sels = fields.map((f) => container.querySelector('#fr_f_' + f.key)).filter(Boolean);
    if (!sels.length) {
      // No searchable job list (e.g. a job number being created on REC 7.1.2): start on its prefix.
      if (autofocus) focusFreshJobNumber(container);
      return;
    }
    // New entry: the form opens behind the job (record-open gate, see job-picker.js). The panel is kept
    // invisible only for the moment it takes to load the picker, so the full form never flashes.
    const gateRoot = autofocus && !sels[0].value && container.parentElement ? container.parentElement : null;
    let pre = null;
    if (gateRoot) { gateRoot.style.visibility = 'hidden'; pre = setTimeout(() => { gateRoot.style.visibility = ''; }, 5000); }
    const unprelock = () => { if (pre) { clearTimeout(pre); pre = null; } if (gateRoot) gateRoot.style.visibility = ''; };
    loadLib('job-picker.js?v=14', 'JobPicker').then((jp) => {
      try {
        if (!jp) return;
        const jobKey0 = fields[0].key;
        sels.forEach((sel, i) => jp.enhance(sel, i === 0 ? {
          gateRoot, recordKey: config.recordKey,
          autofillTargets: () => (config.autofill || []).filter((r) => r.watch === jobKey0)
            .reduce((a, r) => a.concat(Object.keys(r.fill || {})), [])
            .map((k) => container.querySelector('#fr_f_' + k)),
          requiredFocus: () => allFields(config).filter((f) => f.required).map((f) => container.querySelector('#fr_f_' + f.key))
        } : {}));
        if (autofocus && sels[0] && !sels[0].value && sels[0]._jobPicker && sels[0]._jobPicker.focus) sels[0]._jobPicker.focus();
      } finally { unprelock(); }
    });
    loadLib('job-status.js?v=3', 'JobStatus').then((js) => {
      if (!js) throw new Error('job-status.js unavailable');
      return js.list();
    }).then((rows) => {
      // Closed jobs stay findable (the picker tags them); open jobs list first.
      const status = new Map(rows.map((r) => [String(r.job_no), r.status === 'closed' ? 'closed' : 'open']));
      const all = rows.map((r) => String(r.job_no))
        .sort((a, b) => (status.get(a) === 'closed') - (status.get(b) === 'closed'));
      sels.forEach((sel) => {
        const current = sel.value;
        const options = all.slice();
        if (current && options.indexOf(current) === -1) options.unshift(current);
        sel.innerHTML = '<option value="">—</option>' +
          options.map((val) => `<option value="${esc(val)}" data-status="${status.get(val) || 'open'}">${esc(val)}</option>`).join('');
        sel.value = current;
        if (sel._jobPicker) sel._jobPicker.drawList();
      });
    }).catch((e) => console.error('job list load failed', e));
  }


  // ---------------------------------------------------------------------------------------
  // Business rules registry. Every cross-record check ("this can't exceed that", "this must
  // match that") lives as DATA in public/data/business-rules.json, not in this file or in any
  // record's own JSON. Adding, changing or retiring a rule is a one-line edit to that registry
  // -- it never touches form-record.js or a record's html page. This file only needs a new
  // `case` below when a genuinely new *kind* of check is needed (rare); everyday rules just
  // reuse an existing type with new parameters.
  let businessRulesCache = null;
  async function fetchBusinessRules() {
    if (businessRulesCache) return businessRulesCache;
    try {
      const r = await fetch('/data/business-rules.json', { cache: 'no-cache' });
      businessRulesCache = r.ok ? await r.json() : [];
    } catch (e) { businessRulesCache = []; }
    return businessRulesCache;
  }

  // capAgainstOtherRecord: this record's own numeric field, totalled across every previously
  // submitted entry for the same job (plus the value being saved now), must not exceed a total
  // already recorded on another record for the same job. Soft gate -- an operator can override
  // by explicitly confirming, and the override is stamped onto the record (oosWarningAck /
  // oosWarningNote) so it keeps showing as a warning on the submitted view and the printed sheet.
  async function checkCapAgainstOtherRecord(rule, config, values, editingId, rosterRowsByIndex) {
    const jobVal = String(values[rule.ownJobField] || '').trim();
    if (!jobVal) return true;
    let capTotal = null;
    let ownTotal = null;
    // When ownWeightField is a roster column, total that column over the roster rows (earlier
    // submissions' rows come from the server). ownRowFilter { column, in:[...] } counts only the
    // rows whose column is one of the listed values.
    const rosters = config.rosters || (config.roster ? [config.roster] : []);
    const rosterIdx = rosters.findIndex(r => (r.columns || []).some(c => c.key === rule.ownWeightField));
    const filt = rule.ownRowFilter || null;
    const filtIn = filt ? (filt.in || [filt.equals]) : null;
    const ownRosterQuery = rosterIdx === -1 ? null : {
      rosterCol: rule.ownWeightField, filterCol: filt ? filt.column : '', filterIn: filtIn ? filtIn.join(',') : ''
    };
    try {
      const [capData, ownData] = await Promise.all([
        autofillLookup({ source: rule.source, matchField: rule.matchField }, jobVal),
        autofillLookup({ source: config.recordKey, matchField: rule.ownJobField }, jobVal, editingId, ownRosterQuery)
      ]);
      if (capData && capData.__rosterSums && capData.__rosterSums[rule.sumColumn] != null) {
        capTotal = parseFloat(capData.__rosterSums[rule.sumColumn]);
      }
      // a typed OOSW kg on this form (rule.manualCapField) wins over the REC 7.1.5 figure
      if (rule.manualCapField && parseFloat(values[rule.manualCapField]) > 0) capTotal = parseFloat(values[rule.manualCapField]);
      let priorOwn, thisOwn;
      if (rosterIdx !== -1) {
        priorOwn = (ownData && ownData.__matchRosterSum != null) ? parseFloat(ownData.__matchRosterSum) : 0;
        thisOwn = ((rosterRowsByIndex || [])[rosterIdx] || []).reduce((a, r) =>
          a + ((!filt || filtIn.indexOf(String(r[filt.column] || '')) !== -1) ? (parseFloat(r[rule.ownWeightField]) || 0) : 0), 0);
      } else {
        priorOwn = (ownData && ownData.__matchValueSums && ownData.__matchValueSums[rule.ownWeightField] != null)
          ? parseFloat(ownData.__matchValueSums[rule.ownWeightField]) : 0;
        thisOwn = parseFloat(values[rule.ownWeightField]) || 0;
      }
      ownTotal = priorOwn + thisOwn;
    } catch (e) { console.error('business rule lookup failed', rule, e); return true; }
    if (capTotal == null || isNaN(capTotal) || ownTotal == null || ownTotal <= capTotal) return true;
    stampOverride(values, rule.message);
    return true;
  }

  // Each overridden rule adds its own line to oosWarningNote (one per line), so two broken rules
  // show two red lines on screen and on the printed sheet. Old records hold a single line.
  function stampOverride(values, message) {
    values.oosWarningAck = true;
    values.oosWarningNote = values.oosWarningNote ? values.oosWarningNote + '\n' + message : message;
  }
  function warningLinesHtml(note, fallback) {
    return String(note || fallback).split('\n').filter(Boolean).map(l => esc(l)).join('<br>');
  }

  // capRowsAgainstRows: the total of this record's roster rows matching rowFilter, across every
  // submitted entry for the job plus the rows being saved now, must not exceed the total of the
  // rows matching capFilter (REC 7.4.0: Cooking kg must not exceed Blanching kg). Both filters
  // must use the same column. Rows flagged legacyColumn (migrated, no blanching values) are left
  // out of the rowFilter side. Soft gate, same override stamp as capAgainstOtherRecord.
  async function checkCapRowsAgainstRows(rule, config, values, editingId, rosterRowsByIndex) {
    const jobVal = String(values[rule.ownJobField] || '').trim();
    if (!jobVal) return true;
    const rosters = config.rosters || (config.roster ? [config.roster] : []);
    const rosterIdx = rosters.findIndex(r => (r.columns || []).some(c => c.key === rule.column));
    if (rosterIdx === -1) return true;
    const gcol = rule.capFilter.column;
    let capTotal, rowTotal;
    try {
      const ownData = await autofillLookup({ source: config.recordKey, matchField: rule.ownJobField }, jobVal, editingId,
        { rosterCol: rule.column, groupCol: gcol, legacyCol: rule.legacyColumn || '' });
      const g = (ownData && ownData.__matchRosterGroupSums) || {};
      const l = (ownData && ownData.__matchRosterGroupLegacy) || {};
      const rowsNow = (rosterRowsByIndex || [])[rosterIdx] || [];
      const sumNow = eq => rowsNow.reduce((a, r) => a + (String(r[gcol] || '') === eq && !(rule.legacyColumn && isYes(r[rule.legacyColumn]))
        ? (parseFloat(r[rule.column]) || 0) : 0), 0);
      capTotal = (parseFloat(g[rule.capFilter.equals]) || 0) + sumNow(rule.capFilter.equals);
      rowTotal = (parseFloat(g[rule.rowFilter.equals]) || 0) - (parseFloat(l[rule.rowFilter.equals]) || 0) + sumNow(rule.rowFilter.equals);
    } catch (e) { console.error('business rule lookup failed', rule, e); return true; }
    if (rowTotal <= capTotal + 1e-9) return true;
    stampOverride(values, rule.message);
    return true;
  }
  const isYes = v => /^(yes|true|1)$/i.test(String(v == null ? '' : v).trim());

  // Live per-job weight figures for a roster with `jobWeights` (REC 7.4.0): OOSW, blanched and
  // cooked kg for the job. `base` is fetched once per job (other submitted entries + OOSW cap);
  // jobWeightFigures() adds the rows on screen, so the numbers move as the operator types.
  async function fetchJobWeightBase(config, jw, jobVal, editingId) {
    const [capData, ownData] = await Promise.all([
      autofillLookup({ source: jw.capSource, matchField: jw.capMatchField }, jobVal),
      autofillLookup({ source: config.recordKey, matchField: config.batchField || 'jobNo' }, jobVal, editingId,
        { rosterCol: jw.column, groupCol: jw.processColumn, legacyCol: jw.legacyColumn || '' })
    ]);
    const num = x => parseFloat(x) || 0;
    const g = (ownData && ownData.__matchRosterGroupSums) || {};
    const l = (ownData && ownData.__matchRosterGroupLegacy) || {};
    const oosw = capData && capData.__rosterSums && capData.__rosterSums[jw.capSumColumn] != null
      ? parseFloat(capData.__rosterSums[jw.capSumColumn]) : null;
    // cookFromOosw (slides): every Cooking kg counts, migrated cooking-only cards included (same as rule R1).
    return { oosw: isNaN(oosw) ? null : oosw, blanched: num(g[jw.blanch]), cooked: num(g[jw.cook]) - (jw.cookFromOosw ? 0 : num(l[jw.cook])) };
  }
  function jobWeightFigures(base, jw, rows, manualOosw) {
    let b = base ? base.blanched : 0, c = base ? base.cooked : 0;
    (rows || []).forEach(r => {
      const kg = parseFloat(r[jw.column]) || 0;
      if (r[jw.processColumn] === jw.blanch) b += kg;
      else if (r[jw.processColumn] === jw.cook && (jw.cookFromOosw || !isYes(r[jw.legacyColumn]))) c += kg;
    });
    // jw.manualField (REC 7.4.0 temporary OOSW kg typed on the form) is the source of truth when entered
    const oosw = manualOosw > 0 ? manualOosw : (base ? base.oosw : null);
    // cookFromOosw: no blanching weight any more -- available to cook = OOSW - cooked (null when no OOSW record).
    if (jw.cookFromOosw) return { oosw, blanched: b, cooked: c, availBlanch: null, availCook: oosw == null ? null : oosw - c };
    return { oosw, blanched: b, cooked: c,
      availBlanch: oosw == null ? null : oosw - b,
      availCook: b - c };
  }

  // Runs every registry rule that applies to this record at finalize time. Returns false the
  // moment a rule vetoes the save (operator declined to override); saveForm aborts on that.
  async function runBusinessRules(config, values, editingId, rosterRowsByIndex) {
    const rules = (await fetchBusinessRules()).filter(r => r.recordKey === config.recordKey);
    delete values.oosWarningAck;
    delete values.oosWarningNote;
    for (const rule of rules) {
      let ok = true;
      switch (rule.type) {
        case 'capAgainstOtherRecord': ok = await checkCapAgainstOtherRecord(rule, config, values, editingId, rosterRowsByIndex); break;
        case 'capRowsAgainstRows': ok = await checkCapRowsAgainstRows(rule, config, values, editingId, rosterRowsByIndex); break;
        default: console.warn('business-rules.json: unknown rule type', rule.type);
      }
      if (!ok) return false;
    }
    return true;
  }

  async function autofillLookup(rule, value, excludeId, extraQuery) {

    let path = `/api/lookup/${encodeURIComponent(rule.source)}/${encodeURIComponent(rule.matchField)}/${encodeURIComponent(value)}`;
    const q = [];
    if (excludeId) q.push(`excludeId=${encodeURIComponent(excludeId)}`);
    if (extraQuery) Object.keys(extraQuery).forEach(k => q.push(`${k}=${encodeURIComponent(extraQuery[k])}`));
    if (q.length) path += '?' + q.join('&');
    const res = await (window.FacilityApi ? window.FacilityApi.fetch(path)
      : fetch((window.FACILITY_API_BASE || 'https://processing-department-api.onrender.com') + path));
    if (!res.ok) return null;
    return await res.json();
  }


  function markProvisional(el, isProvisional) {
    if (!el) return;
    if (isProvisional) el.dataset.provisional = '1';
    else delete el.dataset.provisional;
    el.classList.toggle('fr-provisional', !!isProvisional);
  }

  function renderProvisionalNotice(container) {
    let note = el('fr_provisionalNote');
    const any = container.querySelectorAll('[data-provisional="1"]').length;
    if (!note) {
      if (!any) return;
      note = document.createElement('div');
      note.id = 'fr_provisionalNote';
      note.className = 'fr-notice fr-notice-provisional';
      container.prepend(note);
    }
    note.classList.toggle('show', !!any);
    if (any) {
      note.textContent = 'Warning: the Abalone Receiving record (REC 7.1.2) for this job is still a '
        + 'draft. The highlighted fields are provisional — they will be refreshed when you save. This '
        + 'entry can be saved as a draft, but not submitted as final until that receiving record is '
        + 'submitted.';
    }
  }


  function setAutofilled(targetEl, value) {
    if (targetEl.tagName === 'SELECT') {
      const has = [...targetEl.options].some((o) => String(o.value).toLowerCase() === String(value).toLowerCase());
      if (!has) return false;
      const match = [...targetEl.options].find((o) => String(o.value).toLowerCase() === String(value).toLowerCase());
      targetEl.value = match.value;
      return true;
    }
    targetEl.value = value;
    return true;
  }



  function restrictSelect(sel, allowed) {
    if (!sel || sel.tagName !== 'SELECT') return;
    if (!sel._frAllOptions) {
      sel._frAllOptions = [...sel.options].map((o) => ({ value: o.value, text: o.textContent }));
    }
    const all = sel._frAllOptions;
    const current = sel.value;
    let keep = all;
    if (Array.isArray(allowed) && allowed.length) {
      const want = new Set(allowed.map((v) => String(v).trim().toLowerCase()));
      const narrowed = all.filter((o) => o.value === '' || want.has(String(o.value).trim().toLowerCase()));

      if (narrowed.filter((o) => o.value !== '').length) keep = narrowed;
    }
    if (current && !keep.some((o) => o.value === current)) keep = keep.concat([{ value: current, text: current }]);
    sel.innerHTML = '';
    keep.forEach((o) => {
      const opt = document.createElement('option');
      opt.value = o.value;
      opt.textContent = o.text;
      sel.appendChild(opt);
    });
    sel.value = current;
  }


  function applyRestrict(container, rule, found) {
    if (!rule.restrict) return;
    Object.entries(rule.restrict).forEach(([targetKey, sourceCol]) => {
      const allowed = found && found.__rosterOptions && found.__rosterOptions[sourceCol];
      restrictSelect(container.querySelector('#fr_f_' + targetKey), allowed);
      container.querySelectorAll('#fr_rosterRows select[id$="_' + targetKey + '"]')
        .forEach((sel) => restrictSelect(sel, allowed));
    });
  }

  // config.autofillUnlockOnMiss (REC 7.4.0): when the source record (REC 7.1.2) has nothing for the job, the
  // read-only autofill targets unlock for manual entry and an amber note says so; the form is never blocked.
  function autofillMiss(container, config, rule, missing) {
    if (!config.autofillUnlockOnMiss) return;
    Object.keys(rule.fill || {}).forEach((k) => {
      const t = container.querySelector('#fr_f_' + k);
      if (!t) return;
      if (t._frWasReadOnly === undefined) t._frWasReadOnly = !!t.readOnly;
      if (t._frWasReadOnly) t.readOnly = !missing;
    });
    let note = container.querySelector('#fr_autofillMissNote');
    if (!note) {
      const w = container.querySelector('#fr_f_' + rule.watch);
      const grid = w && w.closest('.fr-grid');
      if (!grid) return;
      note = document.createElement('div');
      note.id = 'fr_autofillMissNote'; note.className = 'no-print';
      note.style.cssText = 'font-size:13px;margin:6px 0;color:#8a5a00;background:#fff4d6;border:1px solid #f0c36d;border-radius:6px;padding:6px 10px;';
      note.textContent = 'No receiving record found for this job. Fields must be filled manually.';
      grid.parentNode.insertBefore(note, grid);
    }
    note.style.display = missing ? '' : 'none';
  }

  function wireAutofill(container, config) {
    if (!Array.isArray(config.autofill) || !config.autofill.length) return;
    config.autofill.forEach((rule) => {
      const watchEl = container.querySelector('#fr_f_' + rule.watch);
      if (!watchEl) return;
      let lastValue = '';
      const onPick = async () => {
        const value = watchEl.value;
        if (value === lastValue) return;
        lastValue = value;
        if (!value) { rule.__lastFound = null; applyRestrict(container, rule, null); autofillMiss(container, config, rule, false); return; }
        try {
          const found = await autofillLookup(rule, value);

          rule.__lastFound = found;
          applyRestrict(container, rule, found);
          autofillMiss(container, config, rule, !found);
          if (!found) return;
          const provisional = found.__status && found.__status !== 'submitted';
          Object.entries(rule.fill || {}).forEach(([targetKey, sourceKey]) => {
            const targetEl = container.querySelector('#fr_f_' + targetKey);
            if (!targetEl) return;
            let filledNow = false;
            if (!targetEl.value && found[sourceKey] != null && found[sourceKey] !== '') {
              if (!setAutofilled(targetEl, found[sourceKey])) return;
              filledNow = true;
              targetEl.dispatchEvent(new Event('input', { bubbles: true }));
            }

            if (provisional && (filledNow || targetEl.readOnly)) markProvisional(targetEl, true);
            else if (!provisional) markProvisional(targetEl, false);
          });
          renderProvisionalNotice(container);
        } catch (e) {
          console.error('autofill lookup failed', e);
        }
      };

      watchEl.addEventListener('input', onPick);
      watchEl.addEventListener('change', onPick);
    });
  }


  async function refreshProvisional(container, config, finalize, toast) {
    const stale = container.querySelectorAll('[data-provisional="1"]');
    if (!stale.length) return true;
    let stillDraft = false;
    const changed = [];
    for (const rule of (config.autofill || [])) {
      const watchEl = container.querySelector('#fr_f_' + rule.watch);
      if (!watchEl || !watchEl.value) continue;
      let found = null;
      try { found = await autofillLookup(rule, watchEl.value); } catch (e) { found = null; }
      if (!found) continue;
      rule.__lastFound = found;
      applyRestrict(container, rule, found);
      const nowProvisional = found.__status && found.__status !== 'submitted';
      if (nowProvisional) stillDraft = true;
      Object.entries(rule.fill).forEach(([targetKey, sourceKey]) => {
        const targetEl = container.querySelector('#fr_f_' + targetKey);
        if (!targetEl || targetEl.dataset.provisional !== '1') return;
        const latest = found[sourceKey];
        if (latest != null && String(latest) !== String(targetEl.value)) {
          const before = targetEl.value;
          if (setAutofilled(targetEl, latest)) changed.push(`${targetKey}: ${before} → ${latest}`);
        }
        markProvisional(targetEl, nowProvisional);
      });
    }
    renderProvisionalNotice(container);
    if (changed.length) toast('Updated from source: ' + changed.join(', '));
    if (finalize && stillDraft) {
      toast('Cannot submit — the source record for this job is still a draft, so its values are provisional. Save as a draft instead.');
      return false;
    }
    return true;
  }

  // Daily verification log + monthly PDF (MD/verification-daily-log-and-monthly-pdf.md) -- the same
  // behaviour monitoring-log.js gives the chiller / water records, for flat (no-roster) form records:
  // the verifier sees every submission of a calendar day with its values, and every PDF is the month's log.
  // Attach to another record by adding its key here, or with "dailyVerificationLog": true in its config.
  const DAILY_LOG_KEYS = ['lha-water-monitoring'];
  function isDailyLog(config) {
    if (!config || config.dailyVerificationLog === false) return false;
    return config.dailyVerificationLog === true || DAILY_LOG_KEYS.indexOf(config.recordKey) !== -1 || isJobLog(config);
  }
  // Same pattern for job-based records: the verifier reviews whole jobs (every entry of a job number,
  // roster rows included) instead of whole days. Attach with a key here or "verificationGroupBy": "job".
  const JOB_LOG_KEYS = ['drying-process'];
  function isJobLog(config) {
    if (!config || config.dailyVerificationLog === false) return false;
    return config.verificationGroupBy === 'job' || (config.verificationGroupBy == null && JOB_LOG_KEYS.indexOf(config.recordKey) !== -1);
  }
  function facilityDayOf(ms) {
    try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Johannesburg' }).format(new Date(ms)); }
    catch (e) { return ''; }
  }
  function facilityTimeOf(ms) {
    try { return new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Johannesburg', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(ms)); }
    catch (e) { return ''; }
  }
  function longDayLabel(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
    if (!m) return '(no date)';
    return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  }
  function monthLabel(ym) {
    const m = /^(\d{4})-(\d{2})/.exec(String(ym || ''));
    if (!m) return '';
    return new Date(Date.UTC(+m[1], +m[2] - 1, 1)).toLocaleDateString('en-GB', { timeZone: 'UTC', month: 'long', year: 'numeric' });
  }

  function allFields(config) {
    const fields = [];
    (config.sections || []).forEach(sec => (sec.fields || []).forEach(f => fields.push(f)));
    return fields;
  }

  // Sections declared after the roster (afterRoster: true) render below the roster table
  // rather than above it -- keeps sign-off at the foot of the record, not under job entry.
  function sectionsAroundRoster(config) {
    const secs = config.sections || [];
    return { pre: secs.filter(s => !s.afterRoster), post: secs.filter(s => s.afterRoster) };
  }

  // A record can declare either a single `roster` (legacy shape, stored under sub.roster) or an
  // array of `rosters: [{ key, title, columns, ... }, ...]` rendered as separate repeating tables,
  // each wired through the same recordpick/add-row/save-load paths. `getRosterList` normalizes
  // both shapes into one array; `roster.key` (default 'roster' for a lone/legacy roster) is the
  // storage key -- the first roster in the list still persists to sub.roster for backward
  // compatibility with data saved before multi-roster support existed.
  function getRosterList(config) {
    if (Array.isArray(config.rosters)) {
      return config.rosters.filter(Boolean).map(r => Object.assign({}, r, { key: r.key || 'roster' }));
    }
    if (config.roster) return [Object.assign({}, config.roster, { key: config.roster.key || 'roster' })];
    return [];
  }

  function getRosterRows(sub, index, key) {
    if (!sub) return [];
    if (index === 0) return sub.roster || [];
    return (sub.rosters && sub.rosters[key]) || [];
  }

  function setRosterRows(sub, index, key, rows) {
    if (index === 0) { sub.roster = rows; return; }
    sub.rosters = sub.rosters || {};
    sub.rosters[key] = rows;
  }

  // The record's definition lives in the DB (RecordDefinition tables, seeded from the old
  // inline configs -- see Claude outputs/relational-all-records-plan.md). A page that passes
  // only { recordKey } gets its config assembled by GET /api/record-def/:key.
  async function fetchRecordDef(recordKey) {
    if (!window.FacilityApi) return null;
    return window.FacilityApi.recordDef(recordKey);   // cached copy first, refreshed in background
  }

  async function init(config) {

    if (window.LoginUI) {
      await window.LoginUI.ensureAuthenticated();
    }

    injectStyleOnce();

    if (!config.sections && !config.fields && config.recordKey) {
      const fetched = await fetchRecordDef(config.recordKey);
      if (fetched) Object.assign(config, fetched);
    }
    if (!config.sections && !config.fields) {
      const m = typeof config.mount === 'string' ? document.querySelector(config.mount) : config.mount;
      if (m) m.innerHTML = '<p style="padding:20px;font:600 14px system-ui;color:#9c241d">'
        + 'Could not load this record’s definition. The records API may be starting up — reload in a moment.</p>';
      return;
    }

    const inlineConfig = {
      sections: JSON.parse(JSON.stringify(config.sections || [])),
      roster: config.roster ? JSON.parse(JSON.stringify(config.roster)) : null,
      listColumns: config.listColumns ? config.listColumns.slice() : undefined
    };
    // field specifications: pages that declare their fields inline get their specs from the static snapshot
    if (window.SpecGate) await window.SpecGate.attach(config);

    const rosterList = getRosterList(config);

    const mount = typeof config.mount === 'string' ? document.querySelector(config.mount) : config.mount;
    mount.classList.add('fr-app');

    function toast(msg) {
      const t = el('fr_toast');
      t.textContent = msg;
      t.classList.add('show');
      setTimeout(() => t.classList.remove('show'), 2200);
    }

    const storageKey = 'formrecord:' + config.recordKey;
    let submissions = [];
    let editingId = null;
    // NC from records (nc-raise.js): NCs raised before the submission is saved, thresholds already dealt with, skip flag
    let pendingNc = [], ncHandled = new Set(), ncSkipped = [];
    // Field specifications (spec-gate.js): live feedback + submit gate for fields that carry a `spec`
    const specMap = window.SpecGate ? window.SpecGate.collectSpecs(config) : {};
    // Live fetch: merge DB specs over the JSON snapshot so admin saves are visible immediately (no export run needed)
    if (window.SpecGate && config.recordKey) {
      (window.FacilityApi ? window.FacilityApi.fetch : fetch)('/api/specs/' + encodeURIComponent(config.recordKey))
        .then(r => r.ok ? r.json() : Promise.reject(r.status))
        .then(rows => {
          if (!Array.isArray(rows) || !rows.length) return;
          function buildSpec(row) {
            return {
              min:               row.spec_min ?? null,
              max:               row.spec_max ?? null,
              allowed:           row.allowed_values ? row.allowed_values.split(',').map(s => s.trim()) : null,
              highlightRed:      row.highlight_red,
              showWarningBubble: row.show_warning_bubble,
              gateMode:          row.gate_mode,
              autoNc:            row.auto_nc,
              ncCategory:        row.nc_category,
              ncSeverity:        row.nc_severity,
              ncOptionalSkip:    row.nc_optional_skip,
              labelOverride:     row.label_override ?? null,
              version:           row.version_number ?? null,
            };
          }
          rows.forEach(row => {
            const existing = specMap[row.field_key];
            const spec = buildSpec(row);
            specMap[row.field_key] = {
              spec,
              label: spec.labelOverride || (existing && existing.label) || row.field_key,
              unit:  (existing && existing.unit) || '',
              roster: (existing && existing.roster) || false,
            };
          });
          // Update specNcKeys so liveThresholds() excludes the right fields
          rows.forEach(row => { if (row.auto_nc) specNcKeys.add(row.field_key); });
          // wire() attaches listeners if they were skipped (empty JSON specMap); scan() re-applies to filled values
          const formRoot = el('fr_modalSections');
          if (formRoot && window.SpecGate) {
            window.SpecGate.wire(formRoot, specMap);
            window.SpecGate.scan(formRoot, specMap);
          }
        })
        .catch(() => console.warn('Spec API unavailable — using cached spec values from JSON.'));
    }
    let specAccepted = {};              // out-of-spec signature -> gate result, so a cancelled NC prompt does not re-ask for passkeys
    let specInfo = { details: [], result: null };
    // a field whose spec has autoNc replaces any ncThresholds entry for the same field (one NC prompt, not two)
    const specNcKeys = new Set(Object.keys(specMap).filter(k => specMap[k].spec.autoNc));
    const liveThresholds = () => (config.ncThresholds || []).filter(t => !specNcKeys.has(t.field));

    let formLocked = false;
    let amendId = null;   // id of the submitted/verified record currently open for amendment (null = none)
    let clearArmed = false;
    let clearTimer = null;
    function formHasInput() {
      const c = el('fr_modalSections');
      if (!c) return false;
      return Array.from(c.querySelectorAll('input,select,textarea')).some(i =>
        (i.type === 'checkbox' || i.type === 'radio') ? i.checked : String(i.value || '').trim() !== '');
    }
    function disarmClear() {
      clearArmed = false;
      if (clearTimer) { clearTimeout(clearTimer); clearTimer = null; }
    }
    function onClearClick() {
      const btn = el('fr_cancelBtn');
      if (formLocked || !formHasInput()) { disarmClear(); closeForm(); return; }
      if (clearArmed) { disarmClear(); closeForm(); return; }
      clearArmed = true;
      btn.textContent = 'Tap again to clear';
      clearTimer = setTimeout(() => { clearArmed = false; clearTimer = null; btn.textContent = 'Clear'; }, 4000);
    }
    const hasRoster = rosterList.length > 0;
    function rosterNs(i) { return i === 0 ? 'fr' : 'fr' + i; }
    function rosterDomId(base, i) { return i === 0 ? base : base + '_' + i; }

    // Saves send ONLY the submissions that changed (PUT /api/submissions/<record>/<id>); the server merges each into
    // the stored list, so a save no longer carries -- or overwrites -- everyone else's entries, and the request stays
    // a few KB however much history there is. `synced` is what the server last held for each id.
    const synced = new Map();
    let blobOnly = false;   // once any save fell back to the whole-list write, stay on it for this page session so a queued offline write can never land over a newer per-submission one
    function markSynced() { synced.clear(); submissions.forEach((s) => { if (s && s.id) synced.set(s.id, JSON.stringify(s)); }); }
    async function load(fresh) {
      let raw = null;
      if (fresh && window.FacilityApi) {   // bypass api-backend's 2 s read cache: we have just written
        try {
          const res = await window.FacilityApi.fetch('/api/storage/key/' + encodeURIComponent(storageKey));
          if (res.ok) { const b = await res.json(); raw = b && b.value != null ? b.value : null; }
          else raw = await storeGet(storageKey, true);
        } catch (e) { raw = await storeGet(storageKey, true); }
      } else raw = await storeGet(storageKey, true);
      try { submissions = raw ? JSON.parse(raw) : []; } catch (e) { submissions = []; }
      markSynced();
    }
    async function persist() {
      const changed = submissions.filter((s) => s && s.id && synced.get(s.id) !== JSON.stringify(s));
      // an entry without an id cannot be saved on its own: use the whole-list write
      if (!blobOnly && window.FacilityApi && navigator.onLine !== false && submissions.every((s) => !s || s.id)) {
        if (!changed.length) return true;
        const prefix = storageKey.startsWith('monitoring_log:') ? 'monitoring_log:' : 'formrecord:';
        let failed = false;
        for (const s of changed) {
          let res = null;
          try {
            res = await window.FacilityApi.fetch('/api/submissions/' + encodeURIComponent(config.recordKey) + '/' + encodeURIComponent(s.id), {
              method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ entry: s, prefix })
            });
          } catch (e) { res = null; }
          if (res && res.ok) { synced.set(s.id, JSON.stringify(s)); continue; }
          // A refusal by the server's rules (guards / validation) will never succeed on retry: report it as a failed save.
          if (res && res.status >= 400 && res.status < 500 && [401, 404, 405, 408, 429].indexOf(res.status) === -1) {
            let why = '';
            try { const b = await res.json(); why = (b && b.error) || ''; } catch (e) { /* no body */ }
            window.FacilityApi.lastReject = why || ('The server refused this save (' + res.status + ').');
            return false;
          }
          failed = true; break;
        }
        if (!failed) { window.FacilityApi.lastReject = null; return true; }
        blobOnly = true;   // network/server trouble or an older API: fall through to the whole-list write (which queues offline)
      }
      const ok = await storeSet(storageKey, JSON.stringify(submissions), true);
      if (ok) markSynced();
      return ok;
    }


    function renderDocBadge() {
      el('fr_docRev').textContent =
        window.DocHeader.badgeText(config.recordKey, config.docRevisionStart);
    }

    const instructionsHtml = (config.instructions || []).length ? `
      <div class="fr-panel no-print fr-instr-panel"><div class="fr-panel-head"><h2>Work instructions</h2>
          <button class="fr-btn fr-btn-flat fr-btn-sm fr-instr-toggle" id="fr_instrToggle" type="button">Show</button></div>
        <div class="fr-panel-body fr-instructions">
          ${config.instructions.map(i => `<div class="instr-item"><strong>${esc(i.label)}</strong>${esc(i.text)}</div>`).join('')}
        </div></div>` : '';

    const relatedHtml = (config.relatedLinks || []).length ? `
      <div class="fr-panel no-print"><div class="fr-panel-body">
        ${config.relatedLinks.map(l => `<a href="${esc(l.href)}">→ ${esc(l.label)}</a>`).join('<br>')}
      </div></div>` : '';

    const listCols = config.listColumns || [];
    function labelFor(key) {
      if (key === 'roster:count') return config.entryLog ? 'Steams' : 'No. of pots';
      if (key.indexOf('roster:') === 0) return 'Pots';
      const f = allFields(config).find(x => x.key === key);
      return f ? f.label : key;
    }


    const showVerification = config.showVerificationStrip !== false;
    const verificationHtml = showVerification ? `
        <div class="fr-panel no-print">
          <div class="fr-panel-head">
            <h2>Verification</h2>
            <button type="button" class="fr-btn fr-btn-flat fr-btn-sm fr-reveal-btn no-print" data-reveal="fr_verificationBody" data-label="verification">View verification</button>
          </div>
          <div class="fr-panel-body fr-collapsible" id="fr_verificationBody">
            <div class="fr-notice fr-notice-due" id="fr_verifyGate" style="display:none;"></div>
            <div class="fr-notice fr-notice-due" id="fr_verifyNotice"></div>
            <button type="button" class="fr-btn fr-btn-flat fr-btn-sm fr-reveal-btn no-print" data-reveal="fr_verifySelect" data-label="entries to verify">${isDailyLog(config) ? 'Hide' : 'View'} entries to verify</button>
            <div class="fr-history-list fr-collapsible${isDailyLog(config) ? ' fr-open ml-open fr-daylog-list' : ''}" id="fr_verifySelect" style="margin-bottom:10px;"></div>
            ${window.SignOffBlock.verifyFieldsHtml({ idPrefix: 'fr_verified', gridClass: 'fr-grid fr-grid-4', fieldClass: 'fr-field' })}
            <div class="fr-actions" style="justify-content:flex-start; margin-top:0;">
              <button class="fr-btn fr-btn-primary fr-btn-sm" id="fr_saveVerificationBtn">Log verification</button>
            </div>
            <button type="button" class="fr-btn fr-btn-flat fr-btn-sm fr-reveal-btn no-print" data-reveal="fr_verificationHistory" data-label="verification history">View verification history</button>
            <div class="fr-history-list fr-collapsible" id="fr_verificationHistory"></div>
          </div>
        </div>` : '';

    mount.innerHTML = `
      <div class="fr-top">
        <div class="doc-line">
          <span class="doc-code">${esc(config.docCode)}</span>
          <h1>${esc(config.title)}</h1>
          <span class="doc-rev" id="fr_docRev"></span>
        </div>
        <div style="display:flex;gap:8px;align-items:center;" class="no-print">
        </div>
      </div>
      <div class="fr-body">
        ${instructionsHtml}
        ${relatedHtml}
        <!-- The entry form IS the page: opening a record shows the fields ready to
             complete, matching the paper form. There is no "+ New" button and no modal;
             the same openForm/saveForm code path now fills this always-visible panel. -->
        <div class="fr-panel no-print">
          <div class="fr-panel-head">
            <h2 id="fr_modalTitle" hidden></h2>
          </div>
          <div class="fr-panel-body">
            <div id="fr_modalSections"></div>
            <details class="fr-section-collapsible fr-signoff-block" open>
              <summary class="fr-section-title">Completed by</summary>
              ${window.SignOffBlock.completedByHtml({ byId: 'fr_cb_by', titleId: 'fr_cb_title', dateId: 'fr_cb_date', signatureId: 'fr_cb_signature', gridClass: 'fr-grid fr-grid-4 fr-compact', fieldClass: 'fr-field' })}
            </details>
            ${window.NcRaise ? window.NcRaise.buttonHtml('fr_ncBtn') : ''}
            <div class="fr-actions">
              <button class="fr-btn fr-btn-flat" id="fr_cancelBtn">Clear</button>
              <button class="fr-btn fr-btn-flat" id="fr_saveBtn">Save draft</button>
              <button class="fr-btn fr-btn-primary" id="fr_submitBtn">Submit</button>
            </div>
          </div>
        </div>
        <div class="fr-panel no-print jp-gate-exempt">
          <div class="fr-panel-head">
            <h2>Submissions</h2>
            <button type="button" class="fr-btn fr-btn-flat fr-btn-sm fr-reveal-btn no-print" data-reveal="fr_submissionsBody" data-label="entries">View entries</button>
          </div>
          <div class="fr-panel-body fr-collapsible" id="fr_submissionsBody">
            <div class="fr-filters">
              <label>From <input type="date" id="fr_filterFrom"></label>
              <label>To <input type="date" id="fr_filterTo"></label>
              <input type="text" id="fr_filterSearch" placeholder="Search submissions…">
              <button class="fr-btn fr-btn-flat fr-btn-sm" id="fr_exportJsonBtn">Export JSON</button>
              <button class="fr-btn fr-btn-flat fr-btn-sm" id="fr_printBtn">Print</button>
            </div>
            <div id="fr_table" class="fr-table-wrap"></div>
          </div>
        </div>
        ${verificationHtml}
      </div>
      <div id="fr_printSheet" class="fr-sheet"></div>
      <div class="fr-toast no-print" id="fr_toast"></div>
    `;

    function suggestCompletedBy() {
      // Pre-fill title from the logged-in role
      const role = window.Auth?.getCurrentRole?.() || '';

      // Completed by is NOT suggested: it stays empty until the passkey is submitted (passkey-input.js fills it)
      const titleEl = el('fr_cb_title');
      if (titleEl && !titleEl.value.trim() && role) {
        titleEl.value = (window.SignOffBlock && window.SignOffBlock.roleLabel) ? window.SignOffBlock.roleLabel(role) : role;
      }
    }
    suggestCompletedBy();
    if (typeof document !== 'undefined') document.addEventListener('authSuccess', suggestCompletedBy);


    function isSubmitted(sub) { return !!sub && (sub.status == null || sub.status === 'submitted'); }

    function fmtSubmittedAt(ts) {
      return fmtDateTimeAbbr(ts);
    }

    function subCompletedBy(sub) {
      const cb = sub && sub.completedBy;
      if (cb && typeof cb === 'object' && cb.by && String(cb.by).trim()) return String(cb.by).trim();
      if (cb && typeof cb === 'string' && cb.trim()) return cb.trim();
      const v = sub && sub.values;
      if (!v) return '';
      const k = Object.keys(v).find(key => /(completed|recorded|checked|done|performed).*by|^operator$|^name$/i.test(key) && v[key]);
      return k ? String(v[k]) : '';
    }

    function subJobRef(sub) {
      const v = sub && sub.values;
      if (!v) return '';
      const jobKey = Object.keys(v).find(k => /job.*(no|number)/i.test(k) && v[k]);
      if (jobKey) return { val: String(v[jobKey]).trim(), isJob: true };
      const batchKey = Object.keys(v).find(k => /(batch|lot).*(no|num|id|code)/i.test(k) && v[k]);
      if (batchKey) return { val: String(v[batchKey]).trim(), isJob: false };
      return { val: sub.id ? String(sub.id).slice(0, 8) : '', isJob: false };
    }

    function dateOf(values) {
      if (config.entryLog) { const d = new Date(values.entryDate); return isNaN(d) ? '' : d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
      const dateField = allFields(config).find(f => f.type === 'date');
      return dateField ? (values[dateField.key] || '') : '';
    }

    function filtered() {
      const from = el('fr_filterFrom').value;
      const to = el('fr_filterTo').value;
      const search = el('fr_filterSearch').value.trim().toLowerCase();
      return submissions.filter(s => {
        const d = dateOf(s.values);
        if (from && d && d < from) return false;
        if (to && d && d > to) return false;
        if (search) {
          const hay = JSON.stringify(s.values).toLowerCase();
          if (!hay.includes(search)) return false;
        }
        return true;
      }).sort((a, b) => (dateOf(b.values) || '').localeCompare(dateOf(a.values) || '') || b.createdAt - a.createdAt);
    }

    function renderTable() {
      const list = filtered();
      const wrap = el('fr_table');
      if (!list.length) {
        wrap.innerHTML = `<div class="fr-empty">No submissions yet${submissions.length ? ' matching these filters' : ''}.</div>`;
        return;
      }
      const cols = listCols.length ? listCols : allFields(config).slice(0, 4).map(f => f.key);

      let html = `<table class="fr-table"><thead><tr><th>Submitted</th><th>Completed by</th><th>Job / Ref</th><th>Status</th><th></th></tr></thead><tbody>`;
      list.forEach(sub => {
        const ref = subJobRef(sub);
        const refCell = ref.val
          ? (ref.isJob ? `<strong>${esc(ref.val)}</strong>` : `<span style="color:#8a939b;font-size:11px;">${esc(ref.val)}</span>`)
          : '—';
        html += `<tr>`;
        html += `<td style="white-space:nowrap;font-family:'IBM Plex Mono',monospace;font-size:11.5px;">${fmtSubmittedAt(sub.submittedAt)}</td>`;
        html += `<td>${esc(subCompletedBy(sub) || '—')}</td>`;
        html += `<td>${refCell}</td>`;
        html += `<td>${sub.verification
          ? '<span class="fr-badge fr-badge-ok">✓ Verified</span>'
          : isSubmitted(sub)
            ? '<span class="fr-badge fr-badge-ok">✓ Submitted</span>'
            : '<span class="fr-badge">Draft</span>'}</td>`;
        const canDelete = window.PermissionRules ? window.PermissionRules.can('deleteSubmission') : false;
        const canEdit = isSubmitted(sub) && (window.PermissionRules ? window.PermissionRules.can('editSubmission') : true);
        html += `<td style="white-space:nowrap;">
          <button class="fr-btn fr-btn-flat fr-btn-sm" data-open="${sub.id}">${isSubmitted(sub) ? 'View' : 'Open'}</button>
          ${canEdit ? `<button class="fr-btn fr-btn-flat fr-btn-sm fr-btn-amend" data-amend="${sub.id}" title="${sub.verification ? 'Amend verified record — only the verifier role may do this' : 'Amend this submitted record'}">Edit</button>` : ''}
          <button class="fr-btn fr-btn-flat fr-btn-sm" data-pdf="${sub.id}" title="Print this submission as the paper form">PDF</button>
          ${canDelete ? `<button class="fr-btn fr-btn-sm fr-btn-delete" data-delete="${sub.id}" title="Delete this submission (requires double sign-off)">Delete</button>` : ''}
        </td>`;
        html += `</tr>`;
      });
      html += `</tbody></table>`;
      wrap.innerHTML = html;
      wrap.querySelectorAll('[data-open]').forEach(btn => btn.addEventListener('click', () => openForm(btn.dataset.open)));
      wrap.querySelectorAll('[data-amend]').forEach(btn => btn.addEventListener('click', () => openAmend(btn.dataset.amend)));
      wrap.querySelectorAll('[data-pdf]').forEach(btn => btn.addEventListener('click', () => printSubmission(btn.dataset.pdf)));
      wrap.querySelectorAll('[data-delete]').forEach(btn => btn.addEventListener('click', () => {
        const sub = submissions.find(s => s.id === btn.dataset.delete);
        if (!sub) return;
        const ref = subJobRef(sub);
        const dateStr = fmtSubmittedAt(sub.submittedAt) || '(no date)';
        const summary = [dateStr, ref.val ? `Job ${ref.val}` : '', subCompletedBy(sub) || ''].filter(Boolean).join(' · ');
        const prefix = storageKey.startsWith('monitoring_log:') ? 'monitoring_log:' : 'formrecord:';
        if (window.DeleteSubmissionModal) {
          window.DeleteSubmissionModal.open({
            recordKey: config.recordKey,
            prefix,
            entryId: sub.id,
            summary,
            onDeleted: async () => {
              // Reload submissions from the server.
              try {
                await load(true);   // the entry was deleted on the server: reload the list (and what we consider synced)
              } catch (_) {}
              renderTable();
            }
          });
        } else {
          toast('Delete submission feature is not loaded on this page.');
        }
      }));
    }

    function rosterRowHtml(ns, idx, row, roster) {
      row = row || {};
      const slides = !!roster.slides;
      const cell = c => {
        const id = `${ns}_roster_${idx}_${c.key}`;
        let input = fieldInputHtml(id, slides && c.type === 'time' ? Object.assign({}, c, { seg: true }) : c, row[c.key], row);
        // slides: the unit is a fixed suffix inside the input (visible even when the label wraps); "Now" fills the time
        if (slides && c.unit) input = `<span class="fr-unit-wrap" data-unit="${esc(c.unit)}">${input}</span>`;
        if (slides && c.type === 'time' && !c.readOnly) input = `<span class="fr-now-wrap">${input}<button type="button" class="fr-btn fr-now-btn no-print" data-now="${id}">Now</button></span>`;
        return `<label class="fr-field" data-col="${esc(c.key)}">${esc(c.label)}${c.required || c.requiredWhen ? ' *' : ''}
          ${input}${roster.jobWeights && c.key === roster.jobWeights.column ? '<span class="fr-pot-avail no-print" data-avail></span>' : ''}
        </label>`;
      };
      if (roster.cardRows) {
        const proc = row.process || '';
        const lines = [];
        // slides: Salt / Sugar / Vinegar additions have no field cell -- their values sit in hidden inputs and are
        // edited through the tick + pop-up block under the fields
        const asHidden = c => c.hidden || (slides && c.addition);
        roster.columns.forEach(c => {
          if (asHidden(c)) return;
          const ln = c.layoutRow || 1;
          (lines[ln] = lines[ln] || []).push(c);
        });
        const hiddenIn = roster.columns.filter(asHidden).map(c =>
          `<input type="hidden" id="${ns}_roster_${idx}_${c.key}" value="${esc(c.key === roster.autoNumber ? String(slides ? (row[c.key] == null ? '' : row[c.key]) : idx + 1) : (row[c.key] == null ? '' : row[c.key]))}">`).join('');
        if (slides) {
          const title = proc === 'Blanching' ? 'Blanching' : proc === 'Cooking' ? `${esc(roster.rowTitle || 'Pot')} ${esc(row.potNo || '')} &mdash; Cooking` : 'New slide';
          const stage = proc ? '' : `<div class="fr-stage-choose no-print"><p class="fr-stage-q">Which stage is this slide?</p>
            ${(roster.processChoice.options || []).map(o => `<button type="button" class="fr-btn fr-stage-btn fr-stage-${esc(o)}" data-stage="${esc(o)}">${esc(o)}</button>`).join('')}</div>`;
          const adds = slideAdditions(roster);
          const addBlock = adds.length ? `<div class="fr-additions no-print" data-additions>
            <div class="fr-additions-h">Optional additions</div>
            <div class="fr-additions-btns">${adds.map(a => `<span class="fr-add-item" data-add-item="${esc(a.key)}">
              <button type="button" class="fr-add-tick" data-add="${esc(a.key)}" aria-pressed="false">${esc(a.key.charAt(0).toUpperCase() + a.key.slice(1))}</button>
              <span class="fr-add-sum" data-add-sum="${esc(a.key)}"></span></span>`).join('')}</div></div>` : '';
          return `<div class="fr-roster-row fr-pot-card fr-slide fr-pot-${esc(proc)}" data-roster-row="${idx}">
            <div class="fr-pot-head"><strong class="fr-pot-title">${title}</strong>
              <span class="fr-pot-warn no-print" data-dup-warn></span>
              <button type="button" class="fr-btn fr-btn-flat fr-btn-sm no-print" data-remove-roster-row="${idx}">Remove slide</button></div>
            ${hiddenIn}${stage}
            <div class="fr-slide-grid">${lines.filter(Boolean).map((cols, n) => `<div class="fr-pot-line" data-line="${n}">${cols.map(cell).join('')}</div>`).join('')}</div>
            ${addBlock}
          </div>`;
        }
        {
          const _rNum = roster.titleFrom ? (row[roster.titleFrom] || (idx + 1)) : (idx + 1);
          const _rDateRaw = roster.titleDate && row[roster.titleDate] ? String(row[roster.titleDate]).slice(0, 10) : '';
          const _rDateLbl = _rDateRaw ? (() => { const [,m,d] = _rDateRaw.split('-'); return ' · ' + parseInt(d) + ' ' + ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][parseInt(m)-1]; })() : '';
          return `<div class="fr-roster-row fr-pot-card fr-pot-${esc(proc)}" data-roster-row="${idx}">
          <div class="fr-pot-head"><strong class="fr-pot-title">${esc(roster.rowTitle || 'Row')} ${esc(String(_rNum))}${esc(_rDateLbl)}${proc ? ' &mdash; ' + esc(proc) : ''}</strong>
            <span class="fr-pot-warn no-print" data-dup-warn></span>
            <button type="button" class="fr-btn fr-btn-flat fr-btn-sm no-print" data-remove-roster-row="${idx}">Remove</button></div>
          ${hiddenIn}
          ${lines.filter(Boolean).map((cols, n) => `<div class="fr-pot-line" data-line="${n}">${cols.map(cell).join('')}</div>`).join('')}
        </div>`;
        }
      }
      // cardLayout: on-screen entry only -- each row is a card with the columns grouped into lines
      // (column.layoutRow). Validation, save and the printed table are the normal roster ones.
      if (roster.cardLayout) {
        const lines = [];
        roster.columns.forEach(c => { if (!c.hidden) (lines[c.layoutRow || 1] = lines[c.layoutRow || 1] || []).push(c); });
        // hidden columns (e.g. a seqWithin counter) still need an input to be filled and read
        const hiddenIn = roster.columns.filter(c => c.hidden).map(c =>
          `<input type="hidden" id="${ns}_roster_${idx}_${c.key}" value="${esc(row[c.key] == null ? '' : row[c.key])}">`).join('');
        // fixedGroups: the card is titled by its group (size grade), with "New bin" and a link to
        // what is in the bin (batch-trace for the bin code) instead of Remove.
        const fg = roster.fixedGroups;
        const code = fg && roster.binIdColumn ? String(row[roster.binIdColumn] || '') : '';
        // Tablet: each grade is one tap-to-open row (head = grade, bin code, status); one open at a time.
        // Tablet table: one row per grade -- bin code (grade-n, so no separate grade column) | start | ✓ | full boxes (+) | final | graded.
        // "+ Full box" opens the box pad; each box takes the current bin code and the code counts on.
        if (fg) {
          const col = k => roster.columns.find(c => c.key === k);
          const inp = k => { const c = col(k); return c ? fieldInputHtml(`${ns}_roster_${idx}_${k}`, c, row[k], row) : ''; };
          const hid = k => `<input type="hidden" id="${ns}_roster_${idx}_${k}" value="${esc(row[k] == null ? '' : row[k])}">`;
          const binCol = roster.binIdColumn ? col(roster.binIdColumn) : null;
          const binEditable = binCol && binCol.deriveEditable;
          // deriveEditable: chip shows derived code by default; "Edit" reveals the input (deliberate override).
          // Reset button restores the derived value and returns to chip view.
          const isBGradeManual = fg.bGradeManualSeq && fg.bGradePrefix && String(row[fg.column] || '').startsWith(fg.bGradePrefix);
          const seqOrHid = fg.seqColumn ? (isBGradeManual ? `<input class="fr-input fr-bin-seqno no-print" type="number" inputmode="decimal" id="${ns}_roster_${idx}_${esc(fg.seqColumn)}" value="${esc(row[fg.seqColumn] == null ? '' : row[fg.seqColumn])}" min="1" max="999" placeholder="#">` : hid(fg.seqColumn)) : '';
          const gradeLabel = fg && fg.column ? esc(String(row[fg.column] || '')) : '';
          const chipInner = gradeLabel
            ? `${gradeLabel}${code ? `<small class="fr-bin-coderef"> ${esc(code)}</small>` : ''}`
            : esc(code);
          const binCodeCell = binEditable
            ? `<span class="fr-bin-codecell fr-bin-codecell-edit">
                <span class="fr-bin-code" data-bin-codechip>${chipInner}</span>
                <button type="button" class="fr-bin-editbtn no-print" data-bin-code-edit aria-label="Edit bin code">Edit</button>
                <span data-col="${esc(roster.binIdColumn || '')}" hidden>${roster.binIdColumn ? inp(roster.binIdColumn) : ''}
                  <button type="button" class="fr-bin-resetbtn no-print" data-bin-code-reset aria-label="Reset bin code">Reset</button></span>
              </span>`
            : `<span class="fr-bin-codecell"><span class="fr-bin-code" data-bin-codechip>${chipInner}</span>
              <span data-col="${esc(roster.binIdColumn || '')}" hidden>${roster.binIdColumn ? inp(roster.binIdColumn) : ''}</span>${seqOrHid}</span>`;
          return `<div class="fr-roster-row fr-bin-row" data-roster-row="${idx}" data-state="todo">
            ${hid(fg.column)}${roster.columns.filter(c => c.hidden && c.key !== fg.column && c.key !== fg.seqColumn).map(c => hid(c.key)).join('')}
            ${binCodeCell}
            <span class="fr-bin-cell" data-col="binWeightStart">${inp('binWeightStart')}</span>
            <span class="fr-bin-cell fr-bin-tick" data-col="startConfirmed">${inp('startConfirmed')}</span>
            <span class="fr-bin-cell fr-bin-boxes" data-boxes-for="${ns}_roster_${idx}_fullBoxWeight">
              ${hid('fullBoxWeight')}<span class="fr-bin-boxsum" data-bin-boxsum></span>
              <button type="button" class="fr-bin-boxbtn" data-box-open="${idx}" aria-label="Add full box">+ Box</button></span>
            <span class="fr-bin-cell" data-col="finalBinWeight">${inp('finalBinWeight')}</span>
            <span class="fr-bin-cell fr-bin-graded" data-col="gradedWeight">${inp('gradedWeight')}</span>
          </div>`;
        }
        const head = `<strong class="fr-pot-title">${esc(roster.rowTitle || 'Row')} ${idx + 1}</strong>
            <span class="fr-pot-warn no-print" data-dup-warn></span>
            <button type="button" class="fr-btn fr-btn-flat fr-btn-sm no-print" data-remove-roster-row="${idx}">Remove</button>`;
        return `<div class="fr-roster-row fr-pot-card fr-bin-card" data-roster-row="${idx}">
          <div class="fr-pot-head">${head}</div>
          ${hiddenIn}
          ${lines.filter(Boolean).map((cols, n) => `<div class="fr-pot-line" data-line="${n}">${cols.map(cell).join('')}</div>`).join('')}
        </div>`;
      }
      // compactSizeRange: compact size-range select, job-info-matched number inputs, inline Add weight button
      if (roster.compactSizeRange) {
        const compactCell = c => {
          let h = cell(c);
          if (c.type === 'number') h = h.replace('<input type="number"', '<input type="number" inputmode="decimal"');
          return h;
        };
        const addWeightBtn = `<button type="button" class="fr-roster-add-btn no-print" data-compact-add>Add weight</button>`;
        const cols = roster.columns.map(c =>
          c.key === 'shuckWeight'
            ? `<div class="fr-field-with-btn">${compactCell(c)}${addWeightBtn}</div>`
            : compactCell(c)
        ).join('');
        return `<div class="fr-roster-row" data-roster-row="${idx}">
          ${cols}
          <button type="button" class="fr-btn fr-btn-flat fr-btn-sm" data-remove-roster-row="${idx}">✕</button>
        </div>`;
      }
      const jn = roster.jobNumbered;
      const cellOf = c => {
        if (!jn) return cell(c);
        const v = esc(row[c.key] == null ? '' : row[c.key]);
        if (c.hidden) return `<input type="hidden" id="${ns}_roster_${idx}_${c.key}" value="${v}">`;
        if (c.key === jn.column) {
          const old = String(row.crateNoOld == null ? '' : row.crateNoOld).trim();
          return `<div class="fr-field fr-crate-no" data-col="${esc(c.key)}">${esc(c.label)}
            <span class="fr-crate-val" data-crate-val aria-readonly="true">${v}${old && old !== String(row[c.key]) ? ` <span class="fr-crate-old">(old ${esc(old)})</span>` : ''}</span>
            <input type="hidden" id="${ns}_roster_${idx}_${c.key}" value="${v}"></div>`;
        }
        return cell(c);
      };
      return `<div class="fr-roster-row" data-roster-row="${idx}">
        ${roster.columns.map(cellOf).join('')}
        <button type="button" class="fr-btn fr-btn-flat fr-btn-sm fr-row-del" data-remove-roster-row="${idx}">Delete</button>
      </div>`;
    }


    // roster.quickEntry: one capture line (the roster's own columns + an add button) above the
    // list, instead of a blank row + "+ Add row". quickEntry may be true or
    // { addLabel, autoIncrement: '<numeric column key to prefill with last + 1>' }.
    // capture-line columns: never batchseq/derived; on a jobNumbered roster never the hidden columns or the
    // automatic crate number either (the operator types the weight only)
    const qeColumns = roster => roster.columns.filter(c => c.type !== 'batchseq' && c.type !== 'derived'
      && !(roster.jobNumbered && (c.hidden || c.key === roster.jobNumbered.column)));
    function quickEntryHtml(roster, rosterIndex) {
      const qe = roster.quickEntry === true ? {} : roster.quickEntry;
      const ns = rosterNs(rosterIndex);
      return `${roster.jobNumbered ? `<div class="fr-crate-gate no-print" id="${ns}_qeGate" hidden>Pick the job number first: crate numbers run per job.</div>` : ''}<div class="fr-grid fr-compact fr-quick-entry no-print">
        ${qeColumns(roster).map(c =>
          `<label class="fr-field">${esc(c.label)}${fieldInputHtml(`${ns}_qe_${c.key}`, c, '')}</label>`).join('')}
        <div class="fr-field fr-qe-btn"><button type="button" class="fr-btn" id="${ns}_qeAdd">${esc(qe.addLabel || '+ Add')}</button></div>
      </div>`;
    }
    function wireQuickEntry(roster, rosterIndex, rowsEl) {
      const qe = roster.quickEntry === true ? {} : roster.quickEntry;
      const ns = rosterNs(rosterIndex);
      const cols = qeColumns(roster);
      const inp = key => el(`${ns}_qe_${key}`);
      const addBtn = el(`${ns}_qeAdd`);
      if (!addBtn) return;
      function prefill() {
        const k = qe.autoIncrement;
        if (!k || !inp(k)) return;
        const nums = rowsEl._getRows().map(r => parseFloat(r[k])).filter(n => !isNaN(n));
        inp(k).value = nums.length ? Math.max.apply(null, nums) + 1 : '';
      }
      function add() {
        const row = {};
        cols.forEach(c => { row[c.key] = String(inp(c.key).value || '').trim(); });
        const missing = cols.find(c => row[c.key] === '');
        if (missing) { inp(missing.key).focus(); return; }
        rowsEl._importRows([row]);
        rowsEl.dispatchEvent(new Event('input', { bubbles: true }));
        cols.forEach(c => { inp(c.key).value = ''; });
        prefill();
        const next = cols.find(c => inp(c.key).value === '') || cols[0];
        try { inp(next.key).focus(); } catch (e) {}
      }
      addBtn.addEventListener('click', add);
      cols.forEach(c => inp(c.key).addEventListener('keydown', e => {
        if (e.key === 'Enter') { e.preventDefault(); add(); }
      }));
      prefill();
    }

    function parseCsvText(text) {
      const rows = [];
      let row = [], cell = '', inQuotes = false;
      text = text.replace(/^\uFEFF/, '');
      for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (inQuotes) {
          if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
          else if (c === '"') inQuotes = false;
          else cell += c;
        } else if (c === '"') inQuotes = true;
        else if (c === ',') { row.push(cell); cell = ''; }
        else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
        else if (c !== '\r') cell += c;
      }
      row.push(cell);
      rows.push(row);
      return rows.filter(r => r.some(v => String(v).trim() !== ''));
    }


    function importRosterCsv(text, rosterContainer, roster) {
      const cells = parseCsvText(text);
      if (!cells.length) { alert('That CSV is empty.'); return; }
      const norm = s => String(s == null ? '' : s).trim().toLowerCase().replace(/[^a-z0-9]/g, '');
      const cols = roster.columns;
      const header = cells[0].map(norm);
      const mapping = header.map(h => {
        const col = cols.find(c => norm(c.key) === h || norm(c.label) === h);
        return col ? col.key : null;
      });
      const hasHeader = mapping.some(Boolean);
      const body = hasHeader ? cells.slice(1) : cells;
      const imported = [];
      body.forEach(r => {

        if (r.some(v => norm(v) === 'total' || norm(v) === 'totals')) return;
        const row = {};
        let any = false;
        r.forEach((v, i) => {
          const key = hasHeader ? mapping[i] : (cols[i] ? cols[i].key : null);
          if (!key) return;
          const val = String(v).trim();
          row[key] = val;
          if (val !== '') any = true;
        });
        if (any) imported.push(row);
      });
      if (!imported.length) { alert('No usable rows found in that CSV.'); return; }
      rosterContainer._importRows(imported);
      alert('Imported ' + imported.length + ' row' + (imported.length === 1 ? '' : 's') + '.');
    }

    // Computed fields that name a registry formula (computeFn/computeArgs) -- same code the API
    // validates with. Needs ../lib/compute/registry.js on the page; a no-op without it.
    function refreshComputeFns() {
      if (!window.ComputeRegistry) return;
      const fields = allFields(config);
      const fns = fields.filter(f => f.type === 'computed' && f.computeFn);
      if (!fns.length) return;
      const values = {};
      fields.forEach(f => { const inp = el('fr_f_' + f.key); if (inp) values[f.key] = inp.value; });
      fns.forEach(f => {
        const inp = el('fr_f_' + f.key);
        if (!inp) return;
        const r = window.ComputeRegistry.run(f.computeFn, f.computeArgs || {}, values);
        inp.value = r === '' || r == null ? '' : String(r);
        values[f.key] = inp.value;
      });
    }

    // deriveFormula: { expr: 'ooswKg / jiIntakeWeight * 100', round: 1 } on a top-level field -- plain
    // arithmetic (+ - * / and brackets) over other field keys. Blank until every field it names holds a
    // number (and never NaN / Infinity, e.g. a zero divisor). No eval: a small recursive-descent parser.
    function evalDeriveFormula(formula, values) {
      const toks = String((formula && formula.expr) || '').match(/\s*(\d+\.?\d*|\.\d+|[A-Za-z_][A-Za-z0-9_]*|[-+*/()])/g);
      if (!toks || toks.join('').replace(/\s/g, '') !== String(formula.expr).replace(/\s/g, '')) return '';
      let i = 0, missing = false;
      const peek = () => (toks[i] || '').trim();
      const next = () => (toks[i++] || '').trim();
      function atom() {
        const t = next();
        if (t === '(') { const v = sum(); if (next() !== ')') missing = true; return v; }
        if (t === '-') return -atom();
        if (t === '+') return atom();
        if (/^[\d.]/.test(t)) return parseFloat(t);
        if (!t || !/^[A-Za-z_]/.test(t)) { missing = true; return NaN; }
        const raw = values[t] == null ? '' : String(values[t]).trim().replace(',', '.');
        if (raw === '' || !isFinite(Number(raw))) { missing = true; return NaN; }
        return Number(raw);
      }
      function product() {
        let v = atom();
        while (peek() === '*' || peek() === '/') { const op = next(); const r = atom(); v = op === '*' ? v * r : v / r; }
        return v;
      }
      function sum() {
        let v = product();
        while (peek() === '+' || peek() === '-') { const op = next(); const r = product(); v = op === '+' ? v + r : v - r; }
        return v;
      }
      const out = sum();
      if (missing || i < toks.length || !isFinite(out)) return '';
      const dp = formula.round == null ? 2 : Number(formula.round);
      return out.toFixed(dp);
    }
    // Re-run every deriveFormula field from the values on screen (form input events, and again at save).
    function refreshDeriveFormulas() {
      const fields = allFields(config);
      const derived = fields.filter(f => f.deriveFormula);
      if (!derived.length) return;
      const values = {};
      fields.forEach(f => { const inp = el('fr_f_' + f.key); if (inp) values[f.key] = inp.value; });
      derived.forEach(f => {
        const inp = el('fr_f_' + f.key);
        if (!inp) return;
        const v = evalDeriveFormula(f.deriveFormula, values);
        if (inp.value !== v) inp.value = v;
        values[f.key] = v;
      });
    }

    function renderRosterEditor(existingRows, roster, rosterIndex) {
      const ns = rosterNs(rosterIndex);
      const containerId = rosterDomId('fr_rosterRows', rosterIndex);
      const fid = (i, key) => `${ns}_roster_${i}_${key}`;
      const container = el(containerId);
      let rows = (existingRows || []).slice();
      // A checklist-style roster can pre-list its rows (roster.defaultRows) on a new record.
      // roster.fixedGroups: one fixed card per option of a column (every size grade on a grading
      // log), no add/remove. { column, seqColumn, sources, dateField } -- a new record takes each
      // group's current number (seqColumn) from the latest earlier record; "New bin" counts it up.
      const fg = roster.fixedGroups;
      const bgp = fg && fg.bGradePrefix;
      const fgCol = fg && roster.columns.find(c => c.key === fg.column);
      const fgNew = !!fgCol && !rows.length;
      if (fgNew) (fgCol.options || []).forEach(o => rows.push({ [fg.column]: o }));
      if (!rows.length) (roster.defaultRows || ((roster.quickEntry || roster.startEmpty) ? [] : [{}])).forEach(r => rows.push(Object.assign({}, r)));

      // roster.jobNumbered { column, jobField }: the crate number is automatic. It runs 1,2,3 per JOB and continues
      // across the job's earlier submitted entries; a draft shows provisional numbers, the server assigns the final
      // ones at Submit (src/crate-number-guard.js). Nothing here is typed by the operator.
      const jn = roster.jobNumbered;
      const jobSel = () => (jn ? el('fr_f_' + jn.jobField) : null);
      const jobNow = () => { const s = jobSel(); return s ? String(s.value || '').trim().toUpperCase() : ''; };
      const crateEditable = () => !(editingId && isSubmitted(submissions.find(s => s.id === editingId)));
      function crateStart() {
        const j = jobNow();
        if (!j) return 0;
        let max = 0;
        submissions.forEach(s => {
          if (!isSubmitted(s) || s.id === editingId) return;
          if (String(((s.values || {})[jn.jobField]) || '').trim().toUpperCase() !== j) return;
          getRosterRows(s, rosterIndex, roster.key).forEach(r => { const n = parseInt(r && r[jn.column], 10); if (n > max) max = n; });
        });
        return max + 1;
      }
      function numberCrates() {
        if (!jn || !crateEditable()) return;
        const start = crateStart();
        rows.forEach((r, i) => { r[jn.column] = start ? String(start + i) : ''; });
      }
      // slides: every entry starts on a blank slide that asks Blanching or Cooking
      if (roster.slides && !rows.length) rows.push({});

      // Per-row cross-record group subtotals (e.g. OOSW's per-size-range "whole weight" pulled
      // from the Abalone Receiving baskets for this job). One fetch per job, cached; a column
      // opts in via extraJson.deriveGroupSum = { source, groupBy, sum }.
      const groupSumCol = (roster.columns || []).find(c => c.deriveGroupSum);
      const groupSumsCache = { job: null, data: {} };
      async function loadGroupSums() {
        if (!groupSumCol) return;
        const jobEl = el('fr_f_' + (config.batchField || 'jobNo'));
        const job = jobEl ? String(jobEl.value || '').trim() : '';
        if (job === groupSumsCache.job) return;
        groupSumsCache.job = job;
        groupSumsCache.data = {};
        if (job) {
          try {
            const found = await autofillLookup(
              { source: groupSumCol.deriveGroupSum.source, matchField: 'jobNo' }, job);
            groupSumsCache.data = (found && found.__rosterGroupSums) || {};
          } catch (e) { groupSumsCache.data = {}; }
        }
        renderRosterDerived();
        renderRosterTotals();
      }


      // Computed top-level fields fed by this roster (sumRosterColumn, optionally narrowed by
      // sumRosterWhere), then any computed field naming a registry formula (e.g. yield %).
      function renderComputedFields() {
        const cur = rows.map((_, i) => readRow(i));
        allFields(config).forEach((f) => {
          if (f.type !== 'computed' || !f.sumRosterColumn) return;
          if (!roster.columns.some(c => c.key === f.sumRosterColumn)) return;
          const inp = el(`fr_f_${f.key}`);
          if (inp) inp.value = sumRosterRows(f, cur).toFixed(2);
        });
        refreshComputeFns();
      }

      // roster.jobWeights (REC 7.4.0): live OOSW / available-to-blanch / available-to-cook figures,
      // in the tally under the cards and on each pot card. Screen only (no-print). The server is
      // asked once per job (jwState.base); every keystroke after that is local arithmetic.
      const jw = roster.jobWeights;
      const jwState = { job: null, base: null, timer: null };
      const jwKg = n => String(Math.round(n * 100) / 100);
      function jwFigures() {
        const mEl = jw.manualField ? el('fr_f_' + jw.manualField) : null;
        // readOnly display fields are populated from the server — don't use as a manual override
        const manual = (mEl && !mEl.readOnly) ? parseFloat(mEl.value) : NaN;
        return jobWeightFigures(jwState.job ? jwState.base : null, jw, rows.map((_, i) => readRow(i)), manual);
      }
      function renderJobWeights() {
        if (!jw) return;
        const f = jwFigures();
        const known = f.oosw != null && !!jwState.job;
        // Job info shows the job's OOSW total next to Whole weight (display only -- no record field; its value is
        // copied into the saved values as jiOoswKg so the print sheet can show it)
        {
          const wholeInp = el('fr_f_jiIntakeWeight');
          const wholeBox = wholeInp && (wholeInp.closest('label') || wholeInp.parentElement);
          if (wholeBox) {
            let box = el('fr_ooswDisplay');
            if (!box) {
              box = wholeBox.cloneNode(true);
              box.id = 'fr_ooswDisplay';
              box.removeAttribute('data-col');
              const tn = Array.from(box.childNodes).find(n => n.nodeType === 3 && n.textContent.trim());
              if (tn) tn.textContent = 'OOSW (kg)';
              const inp = box.querySelector('input');
              inp.id = 'fr_ooswDisplayInput'; inp.removeAttribute('name'); inp.readOnly = true; inp.tabIndex = -1;
              wholeBox.parentNode.insertBefore(box, wholeBox.nextSibling);
            }
            const inp = box.querySelector('input');
            const has = f.oosw != null && !!jwState.job;
            inp.value = !jwState.job ? '' : has ? jwKg(f.oosw) : 'Not recorded';
            inp.style.color = jwState.job && !has ? '#8a8f98' : '';
            inp.style.fontStyle = jwState.job && !has ? 'italic' : '';
            box.dataset.kg = has ? jwKg(f.oosw) : '';
          }
        }
        // jw.cookedField: read-only field showing the kg cooked for this JOB so far -- earlier entries plus the Cooking
        // pots on screen. A submitted entry keeps the figure it was saved with.
        if (jw.cookedField) {
          const cEl = el('fr_f_' + jw.cookedField);
          const sub = editingId && submissions.find(x => x.id === editingId);
          if (cEl && !(sub && isSubmitted(sub) && String(cEl.value || '').trim() !== '')) {
            cEl.readOnly = true;
            cEl.value = jwState.job ? jwKg(f.cooked || 0) : '';
          }
        }
        refreshDeriveFormulas();
        const span = (txt, n) => `<span${n != null && n < -1e-9 ? ' style="color:#b30000;font-weight:bold;"' : ''}>${txt}${n != null ? ' ' + jwKg(n) + ' kg' : ''}</span>`;
        if (jw.manualField) {
          const mEl = el('fr_f_' + jw.manualField);
          if (mEl && mEl.readOnly) {
            // Display-only: populate with the auto-fetched OOSW from REC 7.1.5
            const has = f.oosw != null && !!jwState.job;
            mEl.value = !jwState.job ? '' : has ? jwKg(f.oosw) : 'Not recorded';
            mEl.style.color = jwState.job && !has ? '#8a8f98' : '';
            mEl.style.fontStyle = jwState.job && !has ? 'italic' : '';
            const warn = el('fr_manualOoswWarn');
            if (warn) warn.style.display = 'none';
          } else if (mEl) {
            const manual = parseFloat(mEl.value);
            const typed = manual > 0;
            const lab = mEl.closest('label');
            if (lab) {
              let line = el('fr_manualOoswLine'), warn = el('fr_manualOoswWarn');
              if (!line) {
                line = document.createElement('div'); line.id = 'fr_manualOoswLine'; line.className = 'fr-muted no-print'; line.style.cssText = 'font-size:13px;margin-top:4px;';
                warn = document.createElement('div'); warn.id = 'fr_manualOoswWarn'; warn.className = 'no-print'; warn.style.cssText = 'font-size:12.5px;margin-top:4px;color:#8a5a00;background:#fff4d6;border:1px solid #f0c36d;border-radius:6px;padding:3px 8px;';
                warn.textContent = 'OOSW weight not entered — cooking weight cap cannot be checked.';
                lab.appendChild(line); lab.appendChild(warn);
              }
              line.style.display = typed ? '' : 'none';
              if (typed) line.innerHTML = f.availCook < -1e-9
                ? `<span style="color:#b30000;font-weight:bold;">OVER by ${jwKg(-f.availCook)} kg</span>`
                : `Available to cook: <b>${jwKg(f.availCook)} kg</b>`;
              warn.style.display = (typed || known) ? 'none' : '';
            }
            document.querySelectorAll('.fr-section-summary').forEach(sp => {
              if ((sp.getAttribute('data-summary-for') || '').split(',').indexOf(jw.manualField) === -1) return;
              sp.dataset.frExtra = typed ? `Available: ${jwKg(f.availCook)} kg` : '';
            });
          }
        }
        const tally = el(rosterDomId('fr_jobWeights', rosterIndex));
        if (tally) {
          tally.innerHTML = jw.cookFromOosw
            ? (known ? [`OOSW: ${jwKg(f.oosw)} kg`, span('Available to cook:', f.availCook)].join('  ·  ') : 'OOSW not found')
            : [
              known ? `OOSW: ${jwKg(f.oosw)} kg` : 'OOSW not found',
              known ? span('Available to blanch:', f.availBlanch) : '',
              span('Available to cook:', f.availCook)
            ].filter(Boolean).join('  ·  ');
        }
        container.querySelectorAll('.fr-pot-card').forEach(card => {
          const i = Number(card.dataset.rosterRow);
          const out = card.querySelector('[data-avail]');
          const inp = el(fid(i, jw.column));
          if (!out) return;
          if (inp && inp.disabled) { out.textContent = ''; return; }
          const proc = (rows[i] && readRow(i)[jw.processColumn]) || '';
          let txt = '', n = null;
          if (proc === jw.blanch && jw.cookFromOosw) { txt = ''; }
          else if (proc === jw.blanch) { if (known) { txt = 'Available to blanch:'; n = f.availBlanch; } else txt = 'OOSW not found'; }
          else if (proc === jw.cook) { if (jw.cookFromOosw && !known) txt = 'OOSW not found'; else { txt = 'Available to cook:'; n = f.availCook; } }
          out.innerHTML = txt ? span(txt, n) : '';
        });
      }
      function loadJobWeights() {
        if (!jw) return;
        clearTimeout(jwState.timer);
        jwState.timer = setTimeout(async () => {
          const jobEl = el('fr_f_' + (config.batchField || 'jobNo'));
          const job = jobEl ? String(jobEl.value || '').trim() : '';
          if (job === jwState.job && jwState.base) return;
          jwState.job = job;
          jwState.base = null;
          if (job) {
            try { jwState.base = await fetchJobWeightBase(config, jw, job, editingId); } catch (e) { jwState.base = null; }
            if (jwState.job !== job) return;
          }
          renderJobWeights();
        }, 400);
      }
      container._jobWeightFigures = jw ? jwFigures : null;
      if (jw && jw.manualField) {
        const mEl = el('fr_f_' + jw.manualField);
        if (mEl) { mEl.addEventListener('input', renderJobWeights); mEl.addEventListener('change', renderJobWeights); }
      }

      function renderRosterTotals() {
        renderComputedFields();
        renderJobWeights();
        if (roster.totals) {
          const tEl = el(rosterDomId('fr_rosterTotals', rosterIndex));
          if (tEl) tEl.textContent = 'Totals — ' + rosterTotalsText(roster, rows.map((_, i) => readRow(i)));
        }
        if (!roster.totalsRow) return;
        const totals = {};
        roster.totalsRow.forEach(k => { totals[k] = 0; });
        rows.forEach((_, i) => {
          roster.totalsRow.forEach(k => {
            const inp = el(fid(i, k));
            const val = inp ? sumNumList(inp.value) : null;
            if (val !== null) totals[k] += val;
          });
        });
        const totalsEl = el(rosterDomId('fr_rosterTotals', rosterIndex));
        if (totalsEl) {
          totalsEl.innerHTML = 'Totals — ' + roster.totalsRow.map(k => {
            const col = roster.columns.find(c => c.key === k);
            return `${esc(col ? col.label : k)}: ${totals[k].toFixed(2)}`;
          }).join(' &nbsp;·&nbsp; ');
          // Optional percentage-of-a-top-field readout, e.g. OOSW %  =  Σ OOSW weight ÷ job whole weight.
          const p = roster.pctTotal;
          if (p) {
            const ofEl = el('fr_f_' + p.of);
            const denom = ofEl ? parseFloat(ofEl.value) : NaN;
            const numer = totals[p.num] || 0;
            const txt = (!isNaN(denom) && denom > 0) ? (numer / denom * 100).toFixed(2) + '%' : '—';
            totalsEl.innerHTML += ` &nbsp;·&nbsp; <strong>${esc(p.label || 'OOSW %')}: ${txt}</strong>`;
          }
        }
      }


      function renderRosterDerived() {
        const specials = (roster.columns || []).filter(c => c.type === 'batchseq' || c.type === 'derived' || c.deriveJoin || c.deriveDuration || c.deriveBoxSeq);
        if (!specials.length) return;
        const dateEl = el('fr_f_' + (roster.batchSeqDateField || 'date'));
        const batchSeqDate = dateEl ? dateEl.value : '';
        rows.forEach((_, i) => {
          const cur = {};
          roster.columns.forEach(c => {
            const inp = el(fid(i, c.key));
            cur[c.key] = inp ? inp.value : '';
          });
          specials.forEach(c => {
            const inp = el(fid(i, c.key));
            if (!inp) return;
            if (c.type === 'batchseq') {
              inp.value = formatBatchSeq(batchSeqDate, i);
            } else if (c.deriveGroupSum) {
              const g = c.deriveGroupSum;
              const grp = groupSumsCache.data[g.groupBy] || {};
              const cell = grp[String(cur[g.groupBy] || '').trim()] || {};
              const val = cell[g.sum];
              inp.value = (val == null || val === '') ? '' : String(val);
            } else {
              const fg_ = roster.fixedGroups;
              const bgManual = c.deriveBoxSeq && fg_ && fg_.bGradeManualSeq && fg_.bGradePrefix && fg_.column
                && String(cur[fg_.column] || '').startsWith(fg_.bGradePrefix);
              if (c.deriveEditable || bgManual) {
                if (!String(inp.value).trim()) inp.value = computeRowDerived(c, cur);
              } else {
                inp.value = computeRowDerived(c, cur);
              }
            }
            cur[c.key] = inp.value;
          });
        });
      }


      // carryPrev: a column pre-filled from the last recorded value for the same physical item,
      // e.g. a collection bin's start weight = its final weight on the most recent earlier grading
      // log. { match, column, sources, dateField }. An earlier row in this record wins over the
      // server lookup. Only fills when the cell is empty or the item it was pulled for changed,
      // and never once the row's confirm tick (type 'confirm', confirms: <this column>) is set.
      const carryCols = roster.columns.filter(c => c.carryPrev);
      const confirmCols = roster.columns.filter(c => c.type === 'confirm');
      const lockCols = roster.columns.filter(c => c.lockUntil);
      function isConfirmedFor(cur, colKey) {
        return confirmCols.some(k => {
          const cf = Array.isArray(k.confirms) ? k.confirms : [k.confirms];
          return cf.includes(colKey) && cur[k.key] === 'Yes';
        });
      }
      function setCarryHint(inp, text) {
        let hint = el(inp.id + '__hint');
        if (!hint) {
          hint = document.createElement('small');
          hint.id = inp.id + '__hint';
          hint.className = 'fr-carry-hint';
          inp.insertAdjacentElement('afterend', hint);
        }
        hint.textContent = text || '';
      }
      function setCarry(inp, value, hintText) {
        inp.value = String(value);
        setCarryHint(inp, hintText);
        inp.dispatchEvent(new Event('input', { bubbles: true }));
      }
      function renderRosterCarry() {
        if (!carryCols.length) return;
        rows.forEach((_, i) => {
          const cur = readRow(i);
          carryCols.forEach(c => {
            const cp = c.carryPrev;
            const inp = el(fid(i, c.key));
            if (!inp || isConfirmedFor(cur, c.key)) return;
            const key = String(cur[cp.match] || '').trim();
            if (inp.dataset.carryFor === key) return;
            const firstSeen = inp.dataset.carryFor === undefined;
            inp.dataset.carryFor = key;
            if (!key || (firstSeen && String(inp.value).trim())) return;
            for (let j = i - 1; j >= 0; j--) {
              const r = readRow(j);
              if (String(r[cp.match] || '').trim().toUpperCase() === key.toUpperCase()
                && sumNumList(r[cp.column]) !== null) {
                setCarry(inp, r[cp.column], `From row ${j + 1} of this job`);
                if (roster.columns.some(x => x.deriveBoxSeq && x.deriveBoxSeq.base === c.key)) renderRosterDerived();
                return;
              }
            }
            inp.value = '';
            setCarryHint(inp, 'Looking up last weight…');
            const dateEl = cp.dateField ? el('fr_f_' + cp.dateField) : null;
            const before = (dateEl && dateEl.value) || new Date().toISOString().slice(0, 10);
            const path = `/api/roster-last/${encodeURIComponent(cp.column)}?sources=${encodeURIComponent((cp.sources || [config.recordKey]).join(','))}`
              + `&match=${encodeURIComponent(cp.match)}&value=${encodeURIComponent(key)}&before=${encodeURIComponent(before)}`
              + (cp.dateField ? `&dateField=${encodeURIComponent(cp.dateField)}` : '')
              + (editingId ? `&excludeId=${encodeURIComponent(editingId)}` : '');
            (window.FacilityApi ? window.FacilityApi.fetch(path)
              : fetch((window.FACILITY_API_BASE || 'https://processing-department-api.onrender.com') + path))
              .then(res => (res.ok ? res.json() : null))
              .catch(() => null)
              .then(found => {
                if (!document.body.contains(inp) || inp.dataset.carryFor !== key) return;
                if (isConfirmedFor(readRow(i), c.key)) return;
                if (found && found.value != null && found.value !== '') {
                  setCarry(inp, found.value, `Last final weight — job ${found.jobNumber || '?'}`
                    + (found.date ? ` (${fmtDDMMYYYY(found.date)})` : '')
                    + (found.status === 'draft' ? ', still a draft' : ''));
                  if (c.deriveBoxSeq || roster.columns.some(x => x.deriveBoxSeq && x.deriveBoxSeq.base === c.key)) renderRosterDerived();
                } else if (cp.defaults && cp.defaults[key] != null) {
                  setCarry(inp, cp.defaults[key], 'Default tare weight');
                  if (c.deriveBoxSeq || roster.columns.some(x => x.deriveBoxSeq && x.deriveBoxSeq.base === c.key)) renderRosterDerived();
                } else {
                  setCarryHint(inp, 'No earlier weight for this bin — weigh it and enter the start weight');
                }
              });
          });
        });
      }
      // lockUntil: a column stays disabled until the row's confirm tick is set; a confirmed
      // column goes read-only (untick to correct it).
      function applyRowLocks() {
        if (!lockCols.length && !confirmCols.length) return;
        rows.forEach((_, i) => {
          const cur = readRow(i);
          lockCols.forEach(c => {
            const inp = el(fid(i, c.key));
            if (!inp) return;
            const open = cur[c.lockUntil] === 'Yes';
            inp.disabled = !open;
            inp.title = open ? '' : 'Tick the start-weight check first';
            const bx = inp.closest('[data-boxes-for]');
            if (bx) bx.querySelectorAll('.fr-box-new, .fr-box-add, .fr-box-del, .fr-bin-boxbtn').forEach(x => {
              x.disabled = !open;
              x.title = inp.title;
            });
          });
          confirmCols.forEach(c => {
            const cfArr = c.confirms ? (Array.isArray(c.confirms) ? c.confirms : [c.confirms]) : [];
            cfArr.map(k => el(fid(i, k))).filter(Boolean).forEach(t => { t.readOnly = cur[c.key] === 'Yes'; });
          });
        });
      }
      // seqWithin: picking the group (e.g. size grade) on a row with no number yet numbers it
      // next in sequence for that group in this record. Stays editable.
      function autoSeq(e) {
        const t = e && e.target;
        if (!t || !t.id) return;
        roster.columns.filter(c => c.seqWithin).forEach(c => {
          rows.forEach((_, i) => {
            if (t.id !== fid(i, c.seqWithin)) return;
            const inp = el(fid(i, c.key));
            const grp = String(t.value || '').trim();
            if (!inp || String(inp.value).trim() || !grp) return;
            let max = 0;
            rows.forEach((__, j) => {
              if (j === i) return;
              const r = readRow(j);
              if (String(r[c.seqWithin] || '').trim() !== grp) return;
              const n = parseInt(r[c.key], 10);
              if (!isNaN(n) && n > max) max = n;
            });
            inp.value = String(max + 1);
          });
        });
      }
      container.addEventListener('change', (e) => {
        const cb = e.target && e.target.closest && e.target.closest('input[data-confirm-for]');
        if (!cb) return;
        const hidden = el(cb.dataset.confirmFor);
        if (!hidden) return;
        const col = confirmCols.find(c => cb.dataset.confirmFor.endsWith('_' + c.key));
        const prefix = col ? cb.dataset.confirmFor.slice(0, -col.key.length) : '';
        const cfArr = col && col.confirms ? (Array.isArray(col.confirms) ? col.confirms : [col.confirms]) : [];
        const emptyTarget = cfArr.map(k => el(prefix + k)).find(t => t && !String(t.value).trim());
        if (cb.checked && emptyTarget) {
          cb.checked = false;
          toast(cfArr.length > 1 ? 'Enter the bin code and start weight before confirming.' : 'Enter the start weight before confirming it.');
          return;
        }
        hidden.value = cb.checked ? 'Yes' : '';
        hidden.dispatchEvent(new Event('input', { bubbles: true }));
      });

      const canCollapse = roster.collapseRows !== false && !roster.fixedGroups && roster.columns.length > 2;
      const collapsedRows = new Set();
      const dataCols = roster.columns.filter(c => c.type !== 'batchseq');

      function rowHasData(i) {
        return dataCols.some(c => {
          const inp = el(fid(i, c.key));
          return inp && String(inp.value || '').trim() !== '';
        });
      }
      function rowSummaryHtml(i) {
        const bits = [];
        roster.columns.forEach(c => {
          const inp = el(fid(i, c.key));
          const v = inp ? String(inp.value || '').trim() : '';
          if (!v) return;
          bits.push(c.type === 'batchseq' ? esc(v) : `${esc(c.label)}: ${esc(v)}`);
        });
        const shown = bits.slice(0, 5).join('  ·  ') + (bits.length > 5 ? '  ·  …' : '');
        return `<span class="fr-roster-summary-text">${shown || '(empty row)'}</span>`
          + `<button type="button" class="fr-btn fr-btn-flat fr-btn-sm no-print" data-roster-edit="${i}">Edit</button>`;
      }
      function applyCollapse() {
        if (!canCollapse) return;
        container.querySelectorAll('.fr-roster-row').forEach(rowEl => {
          const i = Number(rowEl.dataset.rosterRow);
          const collapse = collapsedRows.has(i) && rowHasData(i);
          let sum = rowEl.querySelector(':scope > .fr-roster-summary');
          if (collapse) {
            if (!sum) {
              sum = document.createElement('div');
              sum.className = 'fr-roster-summary';
              rowEl.insertBefore(sum, rowEl.firstChild);
            }
            const html = rowSummaryHtml(i);
            if (sum.innerHTML !== html) sum.innerHTML = html;
            rowEl.classList.add('fr-roster-row-collapsed');
          } else {
            if (sum) sum.remove();
            rowEl.classList.remove('fr-roster-row-collapsed');
          }
        });
      }

      // cardRows: show only the column groups the row's process needs, and flag a pot number
      // reused for the same process (warning only -- a pot can legitimately run twice).
      function applyRowVisibility() {
        if (!roster.cardRows) return;
        const cur = rows.map((_, i) => readRow(i));
        container.querySelectorAll('.fr-pot-card').forEach(card => {
          const i = Number(card.dataset.rosterRow);
          const row = cur[i] || {};
          card.querySelectorAll('[data-col]').forEach(lab => {
            const c = roster.columns.find(x => x.key === lab.dataset.col);
            lab.style.display = c && rowColVisible(c, row) ? '' : 'none';
          });
          card.querySelectorAll('.fr-pot-line').forEach(g => {
            g.style.display = Array.from(g.querySelectorAll('[data-col]')).some(l => l.style.display !== 'none') ? '' : 'none';
          });
          roster.columns.filter(c => c.naWhen).forEach(c => {
            const inp = el(fid(i, c.key));
            if (!inp) return;
            const na = rowCond(c.naWhen, c, row);
            inp.disabled = na;
            if (na) { inp.value = ''; inp.placeholder = 'N/A'; }
            else inp.placeholder = '';
          });
          const w = card.querySelector('[data-dup-warn]');
          const d = roster.dupWarn;
          if (w && d) {
            const v = String(row[d.column] || '').trim();
            const dup = v && cur.some((r, j) => j !== i && String(r[d.column] || '').trim() === v
              && String(r[d.within] || '') === String(row[d.within] || ''));
            w.textContent = dup ? d.message : '';
            w.style.color = '#b36b00';
          }
        });
      }
      container.addEventListener('click', (e) => {
        const b = e.target.closest && e.target.closest('.fr-seg-btn');
        if (!b) return;
        const wrap = b.closest('[data-seg-for]');
        const hidden = wrap && el(wrap.dataset.segFor);
        if (!hidden) return;
        hidden.value = b.dataset.v;
        wrap.querySelectorAll('.fr-seg-btn').forEach(x => {
          x.classList.toggle('on', x === b);
          x.setAttribute('aria-checked', x === b ? 'true' : 'false');
        });
        hidden.dispatchEvent(new Event('input', { bubbles: true }));
      });

      // carryOnAdd columns (batch numbers): "+ Add pot" pre-fills them from the pot above. `carried`
      // holds "rowIndex:colKey" for values not typed on that row; editing one un-marks it.
      const carried = new Set();
      const carryCols2 = roster.columns.filter(c => c.carryOnAdd);
      function paintCarried() {
        carried.forEach(k => {
          const [i, key] = k.split(':');
          const inp = el(fid(i, key));
          if (inp) setCarryHint(inp, roster.slides ? 'same as last time' : 'carried from pot above');
        });
      }
      container.addEventListener('input', (e) => {
        const t = e.target;
        if (!t || !t.id) return;
        carried.forEach(k => {
          const [i, key] = k.split(':');
          if (t.id === fid(i, key)) { carried.delete(k); setCarryHint(t, ''); }
        });
      });
      container._isCarried = (i, key) => carried.has(i + ':' + key);

      // --- Transposed roster (roster.transposedTable: true) -----------------------------------------
      // Data model is unchanged (rows array, readRow). Only the DOM rendering is transposed:
      // rows = field types (roster.columns), columns = entries (one can per added entry).
      function drawTransposed() {
        const specs = roster._specs || {};
        const colTitle = roster.colTitle || 'Can';

        const headCells = rows.map((_, i) =>
          `<th class="fr-tp-can-head">${esc(colTitle)} ${i + 1}</th>`).join('');

        const bodyRows = roster.columns.map(col => {
          const isSpec = !!col.specFrom;
          const specVal = isSpec ? (specs[col.specFrom] == null ? '—' : specs[col.specFrom]) : null;
          const dataCells = rows.map((row, i) => {
            if (isSpec) return `<td class="fr-tp-spec">${esc(String(specVal))}</td>`;
            const id = fid(i, col.key);
            const ncBadge = col.ncBelow ? `<span class="fr-nc-badge" id="${id}__nc" hidden>NC</span>` : '';
            return `<td class="fr-tp-cell" data-ci="${i}" data-col="${esc(col.key)}">${fieldInputHtml(id, col, row[col.key] == null ? '' : row[col.key], row)}${ncBadge}</td>`;
          }).join('');
          return `<tr data-tr-col="${esc(col.key)}"${isSpec ? ' class="fr-tp-spec-row"' : ''}>
            <th class="fr-tp-row-head">${esc(col.label)}${col.required ? ' *' : ''}</th>
            ${dataCells}
            <td class="no-print"></td>
          </tr>`;
        }).join('');

        const footCells = rows.map((_, i) =>
          `<td class="no-print" style="text-align:center;"><button type="button" class="fr-btn fr-btn-flat fr-btn-sm" data-remove-can="${i}" title="Remove ${esc(colTitle)} ${i + 1}">✕</button></td>`).join('');

        container.innerHTML = `<div class="fr-transposed-wrap" style="overflow-x:auto;">
          <table class="fr-transposed">
            <thead><tr>
              <th></th>${headCells}
              <th class="no-print"><button type="button" class="fr-btn fr-btn-sm" data-add-can style="white-space:nowrap;">+ Add ${esc(colTitle)}</button></th>
            </tr></thead>
            <tbody>${bodyRows}</tbody>
            <tfoot class="no-print"><tr><td></td>${footCells}<td></td></tr></tfoot>
          </table>
        </div>`;

        if (typeof wireYesNo === 'function') wireYesNo(container);
        if (typeof wireJobNumber === 'function') wireJobNumber(container);
        if (typeof wireRecordPick === 'function') wireRecordPick(container, config);

        container.querySelector('[data-add-can]').addEventListener('click', () => {
          rows = rows.map((_, j) => readRow(j));
          rows.push({});
          drawTransposed();
        });
        container.querySelectorAll('[data-remove-can]').forEach(btn => {
          btn.addEventListener('click', () => {
            rows = rows.map((_, j) => readRow(j));
            const i = Number(btn.dataset.removeCan);
            if (rows.length > 1 || confirm('Remove the last ' + colTitle + '?')) {
              rows.splice(i, 1);
              if (!rows.length) rows.push({});
              drawTransposed();
            }
          });
        });
        updateTransposedNc();
        if (container._onDraw) container._onDraw();
      }

      function updateTransposedNc() {
        if (!roster.transposedTable) return;
        const specs = roster._specs || {};
        roster.columns.filter(c => c.ncBelow).forEach(col => {
          rows.forEach((_, i) => {
            const inp = el(fid(i, col.key));
            const badge = el(fid(i, col.key) + '__nc');
            if (!inp || !badge) return;
            const val = parseFloat(inp.value);
            const limit = parseFloat(specs[col.ncBelow]);
            badge.hidden = isNaN(val) || isNaN(limit) || val >= limit;
          });
        });
      }
      // ------------------------------------------------------------------------------------------------

      function draw() {
        if (roster.transposedTable) { drawTransposed(); return; }
        numberCrates();
        if (roster.slides) {
          // pot numbers count Cooking slides only and are automatic; Blanching has none
          let potN = 0;
          rows.forEach(r => { r.potNo = r.process === 'Cooking' ? String(++potN) : ''; });
          if (slideCur > rows.length - 1) slideCur = rows.length - 1;
          if (slideCur < 0) slideCur = 0;
        }
        const bgp = roster.fixedGroups && roster.fixedGroups.bGradePrefix;
        const bgGrades = bgp ? rows.filter(r => String(r[fg && fg.column] || '').startsWith(bgp)).map(r => String(r[fg.column])) : [];
        const bgSelect = bgp && bgGrades.length
          ? `<div class="fr-bin-bgrade-row no-print"><select class="fr-bin-bgrade-select" data-bgrade-select><option value="">+ Add B-grade bin…</option>${bgGrades.map(g => `<option value="${esc(g)}">${esc(g)}</option>`).join('')}</select></div>`
          : '';
        container.innerHTML = (roster.fixedGroups ? `<div class="fr-bin-row fr-bin-thead" aria-hidden="true"><span>${esc(roster.rowTitle || 'Bin')}</span><span>Start kg</span><span>Confirm kg</span><span>Full boxes</span><span>Final kg</span><span>Graded kg</span></div>` : '')
          + rows.map((r, i) => {
            const html = rosterRowHtml(ns, i, r, roster);
            if (bgp && String(r[fg && fg.column] || '').startsWith(bgp)) {
              return html.replace('class="fr-roster-row fr-bin-row"', 'class="fr-roster-row fr-bin-row fr-bin-bgrade" hidden');
            }
            return html;
          }).join('')
          + bgSelect;

              if (typeof wireYesNo === 'function') wireYesNo(container);
              if (typeof wireJobNumber === 'function') wireJobNumber(container);
              if (typeof wireRecordPick === 'function') wireRecordPick(container, config);

              (config.autofill || []).forEach((rule) =>
                applyRestrict(el('fr_modalSections'), rule, rule.__lastFound || null));
              renderRosterDerived();
              renderRosterCarry();
              applyRowLocks();
              renderRosterTotals();
              applyRowVisibility();
              paintCarried();
              if (container._onDraw) container._onDraw();
              container.querySelectorAll('[data-remove-roster-row]').forEach(btn => {
                btn.addEventListener('click', () => {
                  const i = Number(btn.dataset.removeRosterRow);
                  if (roster.cardRows) {
                    const cur = readRow(i);
                    if (roster.columns.some(c => !c.hidden && c.key !== 'process' && String(cur[c.key] || '').trim() !== '')
                      && !confirm('Remove ' + (roster.rowTitle || 'row') + ' ' + (i + 1) + '? Everything entered on it will be lost.')) return;
                  }
                  if (roster.slides) rows = rows.map((_, j) => readRow(j));
                  if (jn) rows = rows.map((_, k) => readRow(k));
                  rows.splice(i, 1);
                  if (roster.slides && i < slideCur) slideCur--;
                  const nc = new Set();
                  carried.forEach(k => { const [ci, ck] = k.split(':'); const n = Number(ci); if (n < i) nc.add(k); else if (n > i) nc.add((n - 1) + ':' + ck); });
                  carried.clear(); nc.forEach(k => carried.add(k));
                  if (!rows.length && !roster.quickEntry && (!roster.startEmpty || roster.slides)) rows.push({});

                  const next = new Set();
                  collapsedRows.forEach(x => { if (x < i) next.add(x); else if (x > i) next.add(x - 1); });
                  collapsedRows.clear(); next.forEach(x => collapsedRows.add(x));
                  draw();
                });
              });
              applyCollapse();
              if (roster.slides) updateSlideUi();
            }

      // Derived cells first so totals read the fresh values (e.g. graded weight -> grade totals).
      container.addEventListener('input', (e) => {
        if (roster.transposedTable) { updateTransposedNc(); return; }
        autoSeq(e);
        renderRosterDerived();
        renderRosterCarry();
        applyRowLocks();
        renderRosterTotals();
        applyRowVisibility();
      });

      // Deleting a row that holds data always asks first, in a bubble next to the Delete button. One listener for the
      // whole page, on window in the capture phase so it runs before record-chrome's undo-toast handler (document,
      // capture). Card rows are left alone: they already confirm in the remove handler above.
      if (!window.__frDelConfirmWired) {
        window.__frDelConfirmWired = true;
        let bubble = null;
        const closeBubble = () => {
          if (!bubble) return;
          bubble.el.remove();
          document.removeEventListener('keydown', bubble.onKey, true);
          window.removeEventListener('resize', closeBubble);
          bubble = null;
        };
        window.addEventListener('click', (e) => {
          const t = e.target;
          if (bubble && !(t.closest && t.closest('.fr-del-bubble'))) closeBubble();
          const btn = t.closest && t.closest('[data-remove-roster-row]');
          if (!btn) return;
          const rowEl = btn.closest('.fr-roster-row');
          if (!rowEl || btn.closest('.fr-pot-card')) return;
          if (btn.__frConfirmed) { btn.__frConfirmed = false; btn.__rtCommit = true; return; }   // confirmed: remove now, no undo toast
          const filled = Array.from(rowEl.querySelectorAll('input, select, textarea'))
            .some(x => x.type !== 'hidden' && x.type !== 'button' && (x.type === 'checkbox' || x.type === 'radio' ? x.checked : String(x.value || '').trim() !== ''));
          if (!filled) return;                                                                    // an empty row just goes
          e.stopImmediatePropagation(); e.preventDefault();
          const box = document.createElement('div');
          box.className = 'fr-del-bubble no-print';
          box.setAttribute('role', 'alertdialog');
          box.setAttribute('aria-label', 'Confirm delete');
          const vals = Array.from(rowEl.querySelectorAll('.fr-crate-val, input:not([type=hidden]), select, textarea'))
            .map(x => String(x.value != null && x.value !== undefined && x.tagName !== 'SPAN' ? x.value : x.textContent || '').trim()).filter(Boolean);
          box.innerHTML = `<div class="fr-del-bubble-msg">Delete this row?<div class="fr-del-bubble-detail">${esc(vals.slice(0, 4).join('  ·  '))}</div></div>`
            + `<div class="fr-del-bubble-actions"><button type="button" class="fr-del-no">Cancel</button><button type="button" class="fr-del-yes">Delete</button></div>`;
          document.body.appendChild(box);
          const r = btn.getBoundingClientRect(), bw = box.offsetWidth, bh = box.offsetHeight;
          const top = r.top - bh - 8 >= 8 ? r.top - bh - 8 : Math.min(r.bottom + 8, window.innerHeight - bh - 8);
          const left = Math.max(8, Math.min(r.right - bw, window.innerWidth - bw - 8));
          box.style.top = Math.max(8, top) + 'px';
          box.style.left = left + 'px';
          const onKey = (ev) => { if (ev.key === 'Escape') { ev.stopPropagation(); closeBubble(); } };
          bubble = { el: box, onKey };
          document.addEventListener('keydown', onKey, true);
          window.addEventListener('resize', closeBubble);
          box.querySelector('.fr-del-no').addEventListener('click', closeBubble);
          box.querySelector('.fr-del-yes').addEventListener('click', () => {
            closeBubble();
            if (!document.body.contains(btn)) return;
            btn.__frConfirmed = true;
            btn.click();
          });
          try { box.querySelector('.fr-del-no').focus(); } catch (err) {}
        }, true);
      }

      function collapseAllExcept(openIdx) {
        if (!canCollapse) return;
        collapsedRows.clear();
        rows.forEach((_, i) => { if (i !== openIdx && rowHasData(i)) collapsedRows.add(i); });
        applyCollapse();
      }
      // A row opened with Edit stays open until focus goes to a DIFFERENT row; losing focus (keyboard opening, layout shift) never closes it. It must
      // not depend on focus landing inside the row: some tablets/browsers leave focus on <body> after the Edit button
      // is replaced, and the focusout handler below would then close the row again straight away.
      let pinnedOpen = -1;
      container.addEventListener('focusin', (e) => {
        if (!canCollapse) return;
        const rowEl = e.target.closest && e.target.closest('.fr-roster-row');
        if (!rowEl) return;
        const n = Number(rowEl.dataset.rosterRow);
        // If focus landed on the Edit button, pin the row immediately.
        // The button is about to be removed from the DOM (applyCollapse strips the summary),
        // so click may not fire on some browsers -- the pin must be set here, not in the click handler.
        const editBtn = e.target.closest && e.target.closest('[data-roster-edit]');
        if (editBtn) pinnedOpen = n;
        else if (n !== pinnedOpen) pinnedOpen = -1;   // focus moved to a different row: the pin is released
        collapseAllExcept(n);
      });

      container.addEventListener('focusout', (e) => {
        if (!canCollapse) return;
        const rowEl = e.target.closest && e.target.closest('.fr-roster-row');
        if (!rowEl) return;
        const i = Number(rowEl.dataset.rosterRow);
        setTimeout(() => {
          if (container.contains(document.activeElement)) return;
          if (i === pinnedOpen) return;
          if (rowHasData(i)) { collapsedRows.add(i); applyCollapse(); }
        }, 0);
      });

      if (roster.compactSizeRange) {
        const rowsContainer = el(rosterDomId('fr_rosterRows', rosterIndex));
        if (rowsContainer) rowsContainer.setAttribute('data-compact', '1');
      }

      container.addEventListener('click', (e) => {
        const compactAdd = e.target.closest && e.target.closest('[data-compact-add]');
        if (compactAdd) {
          const rr = compactAdd.closest('[id^="fr_rosterRows"]');
          if (rr && rr._addRow) rr._addRow();
          return;
        }
        const btn = e.target.closest && e.target.closest('[data-roster-edit]');
        if (!btn) return;
        const i = Number(btn.dataset.rosterEdit);
        pinnedOpen = i;
        collapseAllExcept(i);
        // first column that can take focus (a jobNumbered crate number is a hidden input): focus must land inside the
        // row, otherwise the focusout handler above collapses it again straight away
        const first = dataCols.map(c => el(fid(i, c.key))).find(x => x && x.type !== "hidden" && !x.disabled) || el(fid(i, (dataCols[0] || roster.columns[0]).key));
        if (first) { try { first.focus(); } catch (err) {} }
      });

      const jobWatch = el('fr_f_' + (config.batchField || 'jobNo'));
      if (jobWatch) ['input', 'change'].forEach(ev => {
        jobWatch.addEventListener(ev, renderRosterDerived);
        jobWatch.addEventListener(ev, loadGroupSums);
        if (jw) jobWatch.addEventListener(ev, loadJobWeights);
      });
      // batchseq columns key off roster.batchSeqDateField (default 'date'), a separate field
      // from the job -- re-derive when it changes too, so codes update as soon as it's filled in.
      const batchSeqDateKey = roster.batchSeqDateField || 'date';
      if (batchSeqDateKey !== (config.batchField || 'jobNo')) {
        const dateWatch = el('fr_f_' + batchSeqDateKey);
        if (dateWatch) ['input', 'change'].forEach(ev => dateWatch.addEventListener(ev, renderRosterDerived));
      }
      if (roster.pctTotal) {
        const ofEl = el('fr_f_' + roster.pctTotal.of);
        if (ofEl) ['input', 'change'].forEach(ev => ofEl.addEventListener(ev, renderRosterTotals));
      }
      // transposed roster: watch a top-level field for product specs (roster.specsWatchField)
      // and reload specs from /api/product-data/:code whenever it changes.
      if (roster.transposedTable && roster.specsWatchField) {
        const specWatch = el('fr_f_' + roster.specsWatchField);
        if (specWatch) {
          const loadSpecs = async () => {
            const code = String(specWatch.value || '').trim();
            if (!code) { roster._specs = {}; drawTransposed(); return; }
            try {
              const base = window.FACILITY_API_BASE || 'https://processing-department-api.onrender.com';
              const res = await (window.FacilityApi
                ? window.FacilityApi.fetch(`${base}/api/product-data/${encodeURIComponent(code)}`)
                : fetch(`${base}/api/product-data/${encodeURIComponent(code)}`));
              roster._specs = res.ok ? await res.json() : {};
            } catch (e) { roster._specs = {}; }
            // Fill any top-level fields marked to receive a value from the loaded specs
            if (roster.specsFields) {
              Object.entries(roster.specsFields).forEach(([fieldKey, specKey]) => {
                const inp = el('fr_f_' + fieldKey);
                if (inp) { inp.value = roster._specs[specKey] != null ? String(roster._specs[specKey]) : ''; inp.dispatchEvent(new Event('input', { bubbles: true })); }
              });
            }
            drawTransposed();
          };
          ['change', 'input'].forEach(ev => specWatch.addEventListener(ev, loadSpecs));
          if (String(specWatch.value || '').trim()) loadSpecs();
        }
      }
      // ---- roster.slides (REC 7.4.0 Dry Cooking): one pot per slide ------------------------------------------
      // Every slide stays in the DOM (hidden/shown only, so typed values survive and print is untouched). A numbered
      // chip bar jumps between slides; Next is disabled until the slide is complete and then adds the next one.
      // Salt / Sugar / Vinegar are optional additions (tick -> pop-up for weight + batch code). Batch codes are
      // sticky: remembered per device until the user types a different one.
      let slideCur = 0;
      if (roster.slides) {
        const firstOpen = rows.findIndex(r => slideMissing(roster, r).length);
        slideCur = firstOpen === -1 ? 0 : firstOpen;
      }
      const slideBarId = containerId + '__bar';
      function slideBarEl() {
        let b = el(slideBarId);
        if (!b && container.parentNode) {
          b = document.createElement('div');
          b.id = slideBarId;
          b.className = 'fr-slidebar no-print';
          b.setAttribute('role', 'tablist');
          // the page chrome adds a "n rows" strip before every roster; a slide list has no use for it
          const strip = container.previousElementSibling;
          if (strip && strip.classList.contains('rt-rowcount')) strip.remove();
          container.parentNode.insertBefore(b, container);
          b.addEventListener('click', (e) => {
            const chip = e.target.closest && e.target.closest('[data-slide]');
            if (chip) container._goSlide(Number(chip.dataset.slide));
          });
        }
        return b;
      }
      const slideTouch = () => (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) || 'ontouchstart' in window;
      const slideReduced = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
      // Bring the current slide into view under the sticky header (after the next frame). Touch screens never
      // auto-focus (no keyboard pop-up); other screens focus the first empty field.
      function revealSlide(focusIt) {
        requestAnimationFrame(() => {
          const card = container.querySelector('.fr-slide[data-roster-row="' + slideCur + '"]');
          if (!card) return;
          card.scrollIntoView({ behavior: slideReduced() ? 'auto' : 'smooth', block: 'start' });
          if (focusIt && !slideTouch()) {
            const f = Array.from(card.querySelectorAll('input:not([type=hidden]):not([disabled]), select:not([disabled])'))
              .find(x => x.offsetParent !== null && String(x.value || '').trim() === '');
            if (f) { try { f.focus({ preventScroll: true }); } catch (err) { /* not focusable */ } }
          }
        });
      }
      function updateSlideUi() {
        if (!roster.slides) return;
        const cur = rows.map((_, i) => readRow(i));
        const adds = slideAdditions(roster);
        container.querySelectorAll('.fr-slide').forEach(card => {
          const i = Number(card.dataset.rosterRow), row = cur[i] || {};
          card.classList.toggle('fr-slide-hidden', i !== slideCur);
          // one Blanching stage per entry: once another slide is Blanching, an undecided slide offers Cooking only
          const choose = card.querySelector('.fr-stage-choose');
          if (choose) {
            const taken = cur.some((r, j) => j !== i && r.process === 'Blanching');
            const bb = choose.querySelector('[data-stage="Blanching"]');
            if (bb) bb.style.display = taken ? 'none' : '';
            let note = choose.querySelector('.fr-stage-note');
            if (taken && !note) { note = document.createElement('p'); note.className = 'fr-stage-note'; note.textContent = 'Blanching already recorded for this entry'; choose.appendChild(note); }
            else if (!taken && note) note.remove();
          }
          const block = card.querySelector('[data-additions]');
          if (block) block.style.display = row.process === 'Cooking' ? '' : 'none';
          adds.forEach(a => {
            const kg = row[a.kgCol.key], batch = row[a.batchCol.key];
            const used = !slideBlank(kg) || !slideBlank(batch);
            const btn = card.querySelector('[data-add="' + a.key + '"]');
            const sum = card.querySelector('[data-add-sum="' + a.key + '"]');
            if (btn) { btn.classList.toggle('on', used); btn.setAttribute('aria-pressed', used ? 'true' : 'false'); }
            if (sum) {
              const html = used ? `<span>${esc(kg || '?')} kg &middot; Batch ${esc(batch || '?')}</span> <button type="button" class="fr-add-edit" data-add-edit="${esc(a.key)}">Edit</button>` : '';
              if (sum.innerHTML !== html) sum.innerHTML = html;
            }
          });
        });
        const bar = slideBarEl();
        if (bar) {
          bar.innerHTML = cur.map((r, i) => {
            const miss = slideMissing(roster, r).length;
            const blank = slideIsBlank(roster, r);
            const lbl = r.process === 'Blanching' ? 'B' : r.process === 'Cooking' ? 'Pot ' + esc(r.potNo || '') : 'New';
            const name = r.process === 'Blanching' ? 'Blanching' : r.process === 'Cooking' ? 'Pot ' + esc(r.potNo || '') + ' - Cooking' : 'New slide';
            const mark = blank ? '' : miss ? '<i class="fr-chip-dot" aria-label="incomplete"></i>' : '<i class="fr-chip-tick" aria-label="complete">&#10003;</i>';
            return `<button type="button" role="tab" data-keep-enabled class="fr-chip${i === slideCur ? ' on' : ''}${r.process === 'Blanching' ? ' fr-chip-b' : ''}" data-slide="${i}" title="${name}" aria-label="${name}" aria-selected="${i === slideCur ? 'true' : 'false'}">${lbl}${mark}</button>`;
          }).join('');
        }
        const nav = el(rosterDomId('fr_slideNav', rosterIndex));
        if (nav) {
          const missing = slideMissing(roster, cur[slideCur] || {});
          const nextBtn = nav.querySelector('.fr-slide-next');
          // Blanching (and an unchosen slide) must be complete before Next; Cooking pots overlap, so Next is always open there
          const gated = (cur[slideCur] || {}).process !== 'Cooking';
          if (nextBtn && !formLocked) nextBtn.disabled = gated && missing.length > 0;
          const hint = nav.querySelector('.fr-slide-hint');
          const anyOpen = cur.some(r => !slideIsBlank(roster, r) && slideMissing(roster, r).length);
          if (hint) hint.textContent = gated ? (missing.length ? 'Complete all fields to continue' : '') : (anyOpen ? 'Complete all pots to submit' : '');
        }
      }
      container._goSlide = (i) => {
        if (i < 0 || i >= rows.length) return;
        slideCur = i;
        updateSlideUi();
        revealSlide(false);
      };
      container._slideNext = () => {
        rows = rows.map((_, i) => readRow(i));
        if ((rows[slideCur] || {}).process !== 'Cooking' && slideMissing(roster, rows[slideCur] || {}).length) return;
        if (slideCur < rows.length - 1) slideCur++;
        else { rows.push({}); slideCur = rows.length - 1; }
        draw();
        revealSlide(true);
      };
      container._slideMissing = (i) => slideMissing(roster, readRow(i));
      container._updateSlideUi = updateSlideUi;
      if (roster.slides) {
        const navEl = el(rosterDomId('fr_slideNav', rosterIndex));
        if (navEl) navEl.querySelector('.fr-slide-next').addEventListener('click', () => container._slideNext());
        ['input', 'change', 'click'].forEach(ev => container.addEventListener(ev, () => setTimeout(updateSlideUi, 0)));

        // stage choice: fixed once chosen; pre-fills this stage's batch codes from the sticky store
        container.addEventListener('click', (e) => {
          const b = e.target.closest && e.target.closest('[data-stage]');
          if (!b) return;
          const i = Number(b.closest('.fr-slide').dataset.rosterRow);
          rows = rows.map((_, j) => readRow(j));
          rows[i].process = b.dataset.stage;
          roster.columns.filter(c => c.carryOnAdd && !c.addition && rowColVisible(c, rows[i])).forEach(c => {
            const v = stickyGet(config.recordKey, c.carryGroup || c.key);
            if (v && slideBlank(rows[i][c.key])) { rows[i][c.key] = v; carried.add(i + ':' + c.key); }
          });
          slideCur = i;
          draw();
        });
        // typing a batch code makes it the sticky one
        container.addEventListener('input', (e) => {
          const t = e.target;
          if (!t || !t.id || t.type === 'hidden') return;
          const c = roster.columns.find(x => x.carryOnAdd && t.id.endsWith('_' + x.key));
          if (c) stickySet(config.recordKey, c.carryGroup || c.key, t.value);
        });
        container.addEventListener('click', (e) => {
          const b = e.target.closest && e.target.closest('[data-now]');
          if (!b) return;
          const inp = el(b.dataset.now);
          if (!inp || inp.disabled) return;
          const d = new Date();
          inp.value = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
          inp.dispatchEvent(new Event('input', { bubbles: true }));
        });

        // Optional additions: tick opens the pop-up; a ticked addition shows its summary + Edit; unticking confirms.
        const setHidden = (id, v) => { const x = el(id); if (x) { x.value = v; x.dispatchEvent(new Event('input', { bubbles: true })); } };
        function openAddition(i, key, opener) {
          const a = slideAdditions(roster).find(x => x.key === key);
          if (!a) return;
          const kgId = fid(i, a.kgCol.key), bId = fid(i, a.batchCol.key);
          const oldKg = (el(kgId) || {}).value || '', oldB = (el(bId) || {}).value || '';
          const group = a.batchCol.carryGroup || a.batchCol.key;
          const sticky = stickyGet(config.recordKey, group);
          const title = key.charAt(0).toUpperCase() + key.slice(1);
          const back = document.createElement('div');
          back.className = 'fr-add-pop no-print';
          back.innerHTML = `<div class="fr-add-dialog" role="dialog" aria-modal="true" aria-labelledby="fr_addpop_t">
            <h3 id="fr_addpop_t">${esc(title)}</h3>
            <label>Weight (kg) *<span class="fr-unit-wrap" data-unit="kg"><input type="number" step="0.01" inputmode="decimal" class="fr-addpop-kg" value="${esc(oldKg)}"></span></label>
            <label>Batch code *<input type="text" class="fr-addpop-batch" value="${esc(oldB || sticky)}"></label>
            <small class="fr-addpop-hint">${!oldB && sticky ? 'Same batch code as last time - change it if needed.' : ''}</small>
            <div class="fr-add-actions"><button type="button" class="fr-btn fr-btn-flat" data-pop-cancel>Cancel</button>
              <button type="button" class="fr-btn fr-btn-primary" data-pop-save disabled>Save</button></div></div>`;
          document.body.appendChild(back);
          const kg = back.querySelector('.fr-addpop-kg'), bt = back.querySelector('.fr-addpop-batch');
          const save = back.querySelector('[data-pop-save]'), cancel = back.querySelector('[data-pop-cancel]');
          const valid = () => String(kg.value).trim() !== '' && String(bt.value).trim() !== '';
          const sync = () => { save.disabled = !valid(); };
          const close = () => {
            document.removeEventListener('keydown', onKey, true);
            back.remove();
            if (opener && document.body.contains(opener)) { try { opener.focus({ preventScroll: true }); } catch (err) { /* gone */ } }
          };
          const doSave = () => {
            if (!valid()) return;
            setHidden(kgId, String(kg.value).trim());
            setHidden(bId, String(bt.value).trim());
            stickySet(config.recordKey, group, bt.value);
            carried.delete(i + ':' + a.batchCol.key);
            close();
            updateSlideUi();
          };
          function onKey(ev) {
            if (!document.body.contains(back)) return;
            if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); close(); return; }
            if (ev.key === 'Enter' && ev.target && ev.target.tagName === 'INPUT') { ev.preventDefault(); doSave(); return; }
            if (ev.key === 'Tab') {
              const f = [kg, bt, cancel, save].filter(x => !x.disabled);
              const at = f.indexOf(document.activeElement);
              ev.preventDefault();
              f[(at + (ev.shiftKey ? f.length - 1 : 1)) % f.length].focus();
            }
          }
          document.addEventListener('keydown', onKey, true);
          kg.addEventListener('input', sync); bt.addEventListener('input', sync);
          cancel.addEventListener('click', close);
          save.addEventListener('click', doSave);
          sync();
          setTimeout(() => (String(kg.value).trim() === '' ? kg : bt).focus(), 0);
        }
        container.addEventListener('click', (e) => {
          const tick = e.target.closest && e.target.closest('[data-add]');
          const edit = e.target.closest && e.target.closest('[data-add-edit]');
          const key = (tick && tick.dataset.add) || (edit && edit.dataset.addEdit);
          if (!key) return;
          const card = e.target.closest('.fr-slide');
          const i = Number(card.dataset.rosterRow);
          const a = slideAdditions(roster).find(x => x.key === key);
          const used = a && (String((el(fid(i, a.kgCol.key)) || {}).value || '').trim() !== '' || String((el(fid(i, a.batchCol.key)) || {}).value || '').trim() !== '');
          if (tick && used) {
            if (!confirm('Remove the ' + key + ' addition? Its weight and batch code will be cleared.')) return;
            setHidden(fid(i, a.kgCol.key), ''); setHidden(fid(i, a.batchCol.key), '');
            updateSlideUi();
            return;
          }
          openAddition(i, key, tick || edit);
        });
      }
      draw();
      loadGroupSums();
      loadJobWeights();
      if (fg && fg.seqColumn) loadFixedGroupSeq();

      function loadFixedGroupSeq() {
        const seqColDef = roster.columns.find(c => c.key === fg.seqColumn);
        const baseKey = seqColDef && seqColDef.deriveBoxSeq && seqColDef.deriveBoxSeq.base;
        const baseColDef = baseKey && roster.columns.find(c => c.key === baseKey);
        const dateEl = fg.dateField ? el('fr_f_' + fg.dateField) : null;
        const before = (dateEl && dateEl.value) || new Date().toISOString().slice(0, 10);
        const path = `/api/roster-last-by-group/${encodeURIComponent(fg.seqColumn)}?sources=${encodeURIComponent((fg.sources || [config.recordKey]).join(','))}`
          + `&match=${encodeURIComponent(fg.column)}&before=${encodeURIComponent(before)}`
          + (fg.dateField ? `&dateField=${encodeURIComponent(fg.dateField)}` : '')
          + (editingId ? `&excludeId=${encodeURIComponent(editingId)}` : '');
        (window.FacilityApi ? window.FacilityApi.fetch(path)
          : fetch((window.FACILITY_API_BASE || 'https://processing-department-api.onrender.com') + path))
          .then(res => (res.ok ? res.json() : {}))
          .catch(() => ({}))
          .then(found => {
            found = found || {};
            let anySet = false;
            rows.forEach((_, i) => {
              const g = el(fid(i, fg.column));
              if (!g) return;
              const grade = String(g.value).trim();
              const hit = found[grade];
              const prevBinNo = hit && parseInt(hit.value, 10);
              if (baseKey) {
                // deriveBoxSeq: seed startBinNo so binNo = startBinNo + 1 + boxes
                const baseInp = el(fid(i, baseKey));
                if (!baseInp) return;
                const defs = baseColDef && baseColDef.defaults;
                const defVal = defs && defs[grade] != null ? defs[grade] : 0;
                baseInp.value = String(Math.max(prevBinNo || 0, defVal));
                anySet = true;
              } else {
                const inp = el(fid(i, fg.seqColumn));
                if (!inp || String(inp.value).trim()) return;
                inp.value = String(prevBinNo || 1);
                inp.dispatchEvent(new Event('input', { bubbles: true }));
              }
            });
            if (baseKey && anySet) renderRosterDerived();
          });
      }

      // Grade table (fixedGroups): row state colour, box count/kg, bin code; bin menu + box pad.
      const nBoxes = v => String(v || '').split(/[+,;s]+/).filter(Boolean);
      function paintBinRows() {
        if (!fg) return;
        container.querySelectorAll('.fr-bin-row[data-roster-row]').forEach(tr => {
          const r = readRow(Number(tr.dataset.rosterRow));
          const chip = tr.querySelector('[data-bin-codechip]');
          const binColDef = roster.binIdColumn ? (roster.columns || []).find(c => c.key === roster.binIdColumn) : null;
          const _grade = fg.column ? String(r[fg.column] || '') : '';
          const _code = roster.binIdColumn ? String(r[roster.binIdColumn] || '') : '';
          const _chipHtml = _grade
            ? `${_grade}${_code ? `<small class="fr-bin-coderef"> ${_code}</small>` : ''}`
            : _code;
          if (binColDef && binColDef.deriveEditable) {
            // Only update chip when in chip-view mode (edit span is hidden); never stomp a manual edit in progress.
            const inputSpan = roster.binIdColumn ? tr.querySelector(`[data-col="${CSS.escape(roster.binIdColumn)}"]`) : null;
            const inEditMode = inputSpan && !inputSpan.hidden;
            if (!inEditMode) {
              if (chip) chip.innerHTML = _chipHtml;
              const binInp = inputSpan && inputSpan.querySelector('input');
              if (binInp && !String(binInp.value).trim()) binInp.value = _code;
            }
          } else {
            if (chip) chip.innerHTML = _chipHtml;
          }
          const n = nBoxes(r.fullBoxWeight).length;
          const kg = sumNumList(r.fullBoxWeight);
          const sum = tr.querySelector('[data-bin-boxsum]');
          if (sum) sum.innerHTML = n ? `<b>${n}</b> box${n === 1 ? '' : 'es'}<br>${kg == null ? '?' : kg.toFixed(1)} kg` : '';
          tr.querySelector('.fr-bin-tick').classList.toggle('on', r.startConfirmed === 'Yes');
          tr.dataset.state = String(r.gradedWeight || '').trim() ? 'done' : (r.startConfirmed === 'Yes' || n ? 'busy' : 'todo');
        });
      }
      if (fg) { paintBinRows(); container.addEventListener('input', paintBinRows); }

      // bGradePrefix select: picking a B-grade size from the dropdown reveals just that row.
      if (bgp) {
        container.addEventListener('change', (e) => {
          const sel = e.target.closest('[data-bgrade-select]');
          if (!sel) return;
          const grade = sel.value;
          if (!grade) return;
          container.querySelectorAll('.fr-bin-bgrade').forEach(row => {
            const rowIdx = Number(row.dataset.rosterRow);
            const r = readRow(rowIdx);
            if (String(r[fg.column] || '') === grade) row.hidden = false;
          });
          sel.value = '';
        });
      }

      // deriveEditable bin code: Edit button reveals input, Reset restores derived value and returns to chip.
      if (fg) {
        container.addEventListener('click', (e) => {
          const editBtn = e.target.closest('[data-bin-code-edit]');
          if (editBtn) {
            const cell = editBtn.closest('.fr-bin-codecell-edit');
            if (!cell) return;
            const chip = cell.querySelector('[data-bin-codechip]');
            const inputSpan = cell.querySelector('[data-col]');
            if (chip) chip.hidden = true;
            editBtn.hidden = true;
            if (inputSpan) { inputSpan.hidden = false; const inp = inputSpan.querySelector('input'); if (inp) inp.focus(); }
          }
          const resetBtn = e.target.closest('[data-bin-code-reset]');
          if (resetBtn) {
            const cell = resetBtn.closest('.fr-bin-codecell-edit');
            if (!cell) return;
            const chip = cell.querySelector('[data-bin-codechip]');
            const inputSpan = cell.querySelector('[data-col]');
            const editBtn = cell.querySelector('[data-bin-code-edit]');
            const inp = inputSpan && inputSpan.querySelector('input');
            if (inp) {
              // compute derived value and restore
              const tr = resetBtn.closest('[data-roster-row]');
              const r = tr ? readRow(Number(tr.dataset.rosterRow)) : null;
              const binColDef = roster.binIdColumn ? (roster.columns || []).find(c => c.key === roster.binIdColumn) : null;
              const derived = r && binColDef ? computeRowDerived(binColDef, r) : '';
              inp.value = derived;
              inp.dispatchEvent(new Event('input', { bubbles: true }));
            }
            if (chip) { chip.hidden = false; }
            if (editBtn) { editBtn.hidden = false; }
            if (inputSpan) { inputSpan.hidden = true; }
          }
        });
      }

      // The whole Confirm box is the tap target, not just the small checkbox.
      container.addEventListener('click', (e) => {
        const box = fg && e.target.closest && e.target.closest('.fr-bin-tick .fr-confirm');
        if (!box || e.target.matches('input[type=checkbox]')) return;
        const cb = box.querySelector('input[type=checkbox]');
        if (cb && !cb.disabled) cb.click();
      });

      // One shared bottom sheet for the bin menu and the box pad.
      function binSheet(html) {
        let sh = document.getElementById('fr_binSheet');
        if (!sh) {
          sh = document.createElement('div');
          sh.id = 'fr_binSheet';
          sh.className = 'fr-bin-sheet no-print';
          sh.addEventListener('click', (e) => { if (e.target === sh || e.target.closest('[data-sheet-close]')) sh.hidden = true; });
          document.body.appendChild(sh);
        }
        sh.innerHTML = `<div class="fr-bin-sheet-card" role="dialog" aria-modal="true">${html}</div>`;
        sh.hidden = false;
        return sh;
      }
      container.addEventListener('click', (e) => {
        const o = e.target.closest && e.target.closest('[data-box-open]');
        if (!o || o.disabled) return;
        const i = Number(o.dataset.boxOpen);
        const hidden = el(fid(i, 'fullBoxWeight'));
        const seq = fg.seqColumn ? el(fid(i, fg.seqColumn)) : null;
        const r = readRow(i);
        const grade = String(r[fg.column] || '');
        // Apply codeMap to grade for the bin code label shown on box sheets.
        const _binIdCol = roster.binIdColumn ? roster.columns.find(c => c.key === roster.binIdColumn) : null;
        const _gradeMap = _binIdCol && _binIdCol.deriveJoin && _binIdCol.deriveJoin.codeMap && _binIdCol.deriveJoin.codeMap[fg.column];
        const _mappedGrade = g => (_gradeMap && _gradeMap[g] != null) ? String(_gradeMap[g]) : g;
        // box k's code = {gradeCode}-{seq - n + k}: each box took the bin code of its moment.
        const codeOf = (k, n) => _mappedGrade(grade) + '-' + String((parseInt(seq && seq.value, 10) || 1) - n + k).padStart(2, '0');
        // One box per open: weigh, "Add full box", sheet closes. Tap outside to cancel.
        const n0 = nBoxes(hidden.value).length;
        const sh = binSheet(`<h3>Full box ${esc(codeOf(n0, n0))}</h3>
          <div class="fr-pad-entry"><input type="number" step="0.01" inputmode="decimal" class="fr-pad-new" placeholder="Box weight kg">
          <button type="button" class="fr-btn fr-pad-add">Add full box</button></div>
          <div class="fr-pad-list"></div>`);
        const list = sh.querySelector('.fr-pad-list');
        const nw = sh.querySelector('.fr-pad-new');
        const paint = () => {
          const parts = nBoxes(hidden.value);
          const t = sumNumList(hidden.value);
          const n = parts.length;
          list.innerHTML = n
            ? `<div class="fr-pad-total">${n} box${n === 1 ? '' : 'es'} so far · ${t == null ? '?' : t.toFixed(2)} kg</div>
              <span class="fr-box-chip">Last: <b>${esc(codeOf(n - 1, n))}</b> ${esc(parts[n - 1])} kg<button type="button" class="fr-box-del" data-pad-del="${n - 1}" aria-label="Undo last box">Undo</button></span>`
            : '';
        };
        const bump = d => { if (seq) seq.value = String((parseInt(seq.value, 10) || 1) + d); };
        const commit = () => { paint(); hidden.dispatchEvent(new Event('input', { bubbles: true })); };
        const add = () => {
          const v = parseFloat(nw.value);
          if (!(v > 0)) { nw.focus(); return; }
          hidden.value = String(hidden.value || '').trim() ? hidden.value + ' + ' + v : String(v);
          bump(1);
          commit();
          sh.hidden = true;
        };
        sh.querySelector('.fr-pad-add').addEventListener('click', add);
        nw.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); add(); } });
        list.addEventListener('click', (ev) => {
          const d = ev.target.closest('[data-pad-del]');
          if (!d) return;
          const parts = nBoxes(hidden.value);
          const n = Number(d.dataset.padDel);
          if (n !== parts.length - 1) return;
          if (!confirm(`Remove box ${codeOf(n, parts.length)} (${parts[n]} kg)?`)) return;
          parts.splice(n, 1);
          hidden.value = parts.join(' + ');
          bump(-1);
          commit();
          sh.querySelector('h3').textContent = 'Full box ' + codeOf(parts.length, parts.length);
        });
        paint();
        nw.focus();
      });

      // numlist boxEntry: "+ Full box" records each box's weight; the hidden cell holds "a + b + c".
      function paintBoxes(wrap) {
        const hidden = el(wrap.dataset.boxesFor);
        const parts = String(hidden.value || '').split(/[+,;\s]+/).filter(Boolean);
        const total = sumNumList(hidden.value);
        wrap.querySelector('.fr-box-chips').innerHTML = parts.map((p, n) =>
          `<span class="fr-box-chip">Box ${n + 1}: <b>${esc(p)}</b> kg<button type="button" class="fr-box-del" data-box-del="${n}" aria-label="Remove box ${n + 1}">×</button></span>`).join('')
          + (parts.length ? `<span class="fr-box-sum">${parts.length} box${parts.length === 1 ? '' : 'es'} · ${total == null ? '?' : total.toFixed(2)} kg</span>` : '');
      }
      function addBox(wrap) {
        const nw = wrap.querySelector('.fr-box-new');
        const v = parseFloat(nw.value);
        if (!(v > 0)) { nw.focus(); return; }
        const hidden = el(wrap.dataset.boxesFor);
        hidden.value = String(hidden.value || '').trim() ? hidden.value + ' + ' + v : String(v);
        nw.value = '';
        paintBoxes(wrap);
        hidden.dispatchEvent(new Event('input', { bubbles: true }));
        nw.focus();
      }
      container.addEventListener('click', (e) => {
        const add = e.target.closest && e.target.closest('.fr-box-add');
        const del = e.target.closest && e.target.closest('[data-box-del]');
        const wrap = (add || del) && (add || del).closest('[data-boxes-for]');
        if (!wrap) return;
        if (add) { addBox(wrap); return; }
        const hidden = el(wrap.dataset.boxesFor);
        const parts = String(hidden.value || '').split(/[+,;\s]+/).filter(Boolean);
        const n = Number(del.dataset.boxDel);
        if (!confirm(`Remove box ${n + 1} (${parts[n]} kg)?`)) return;
        parts.splice(n, 1);
        hidden.value = parts.join(' + ');
        paintBoxes(wrap);
        hidden.dispatchEvent(new Event('input', { bubbles: true }));
      });
      container.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' || !e.target.classList || !e.target.classList.contains('fr-box-new')) return;
        e.preventDefault();
        addBox(e.target.closest('[data-boxes-for]'));
      });

      if (canCollapse) {
        rows.forEach((_, i) => { if (rowHasData(i)) collapsedRows.add(i); });
        applyCollapse();
      }
      // recordpick columns persist their status/verified/verifiedDate/href alongside the picked
      // value, off the same hidden fields wireRecordPick keeps live -- read here so it survives
      // save/reload of a draft, same as fillCode/fillName already do.
      function readRow(i) {
        const row = {};
        roster.columns.forEach(c => {
          const inp = el(fid(i, c.key));
          row[c.key] = inp ? inp.value : '';
          if (c.type === 'recordpick') {
            ['status', 'verified', 'verifiedDate', 'href'].forEach(suffix => {
              const sInp = el(fid(i, c.key) + '__' + suffix);
              if (sInp) row['__' + c.key + '_' + suffix] = sInp.value;
            });
          }
        });
        return row;
      }

      container._getRows = () => {
        rows = rows.map((_, i) => readRow(i));
        return rows;
      };
      // jobNumbered: called once the form is fully built (after the disable pass) and whenever the job changes
      container._crateRefresh = (locked, jobChanged) => {
        if (!jn) return;
        const has = !!jobNow();
        const gate = el(ns + '_qeGate');
        if (gate) gate.hidden = has || !!locked;
        if (roster.quickEntry && !locked) {
          qeColumns(roster).forEach(c => { const i = el(ns + '_qe_' + c.key); if (i) i.disabled = !has; });
          const b = el(ns + '_qeAdd'); if (b) b.disabled = !has;
        }
        if (!locked) {
          const before = rows.map(r => r[jn.column]).join(',');
          if (rows.length) { rows = rows.map((_, i) => readRow(i)); draw(); }
          if (jobChanged && rows.length && has && before !== rows.map(r => r[jn.column]).join(',')) toast('Job changed: the crate numbers were recalculated for job ' + jobNow() + '.');
        }
      };
      const js = jobSel();
      if (js) {
        js._crateRefresh = (locked, changed) => container._crateRefresh(locked, changed);
        if (!js.dataset.crateWired) {
          js.dataset.crateWired = '1';
          ['change', 'input'].forEach(ev => js.addEventListener(ev, () => { if (js._crateRefresh) js._crateRefresh(false, true); }));
        }
      }

      container._importRows = (newRows) => {
        rows = rows.map((_, i) => readRow(i))
          .filter(r => roster.columns.some(c => String(r[c.key] || '').trim() !== ''));
        rows = rows.concat(newRows);
        draw();

        if (canCollapse) {
          // every captured row, the new one included, shows as a summary line with Edit only: Delete appears
          // only once a row has been opened with Edit
          pinnedOpen = -1;
          rows.forEach((_, i) => { if (rowHasData(i)) collapsedRows.add(i); });
          applyCollapse();
        }
      };
      // Replace every row (used by lib/entry-flow.js, which owns the on-screen entry panel for REC 7.1.2 / 7.1.5
      // while this roster stays the single store). Same storage shape as typed rows -- nothing else changes.
      container._setRows = (newRows) => {
        rows = (newRows || []).map(r => Object.assign({}, r));
        if (!rows.length && !roster.quickEntry && (!roster.startEmpty || roster.slides)) rows.push({});
        draw();
      };
      container._addRow = (process) => {

        rows = rows.map((_, i) => readRow(i));
        const newRow = {};
        if (roster.cardRows) {
          if (process) newRow.process = process;
          const visibleFor = c => rowColVisible(c, newRow);
          // Columns sharing a carryGroup (the salt batch on both card types) take the most recent
          // value from ANY earlier card; other batch codes from the latest card that has them.
          roster.columns.filter(c => c.carryOnAdd && visibleFor(c)).forEach(c => {
            const g = c.carryGroup || c.key;
            const peers = roster.columns.filter(x => (x.carryGroup || x.key) === g).map(x => x.key);
            for (let j = rows.length - 1; j >= 0; j--) {
              const hit = peers.find(k => String(rows[j][k] || '').trim() !== '');
              if (hit) { newRow[c.key] = rows[j][hit]; carried.add(rows.length + ':' + c.key); return; }
            }
          });
          // A Cooking card straight after a Blanching card is the same pot contents: carry the kg.
          const prev = rows[rows.length - 1];
          roster.columns.filter(c => c.carryFromPrevProcess).forEach(c => {
            if (prev && prev.process === c.carryFromPrevProcess.process && process === c.carryFromPrevProcess.into
              && String(prev[c.key] || '').trim() !== '') {
              newRow[c.key] = prev[c.key];
              // Never pre-fill more than is left to cook (blanched but not yet cooked kg for the job).
              const fig = container._jobWeightFigures ? container._jobWeightFigures() : null;
              if (fig) {
                const room = Math.round(Math.min(parseFloat(prev[c.key]) || 0, fig.availCook) * 100) / 100;
                if (room > 0) newRow[c.key] = String(room); else delete newRow[c.key];
              }
              if (newRow[c.key] !== undefined) carried.add(rows.length + ':' + c.key);
            }
          });
        }
        rows.push(newRow);

        if (canCollapse) rows.forEach((_, i) => { if (rowHasData(i)) collapsedRows.add(i); });
        draw();
        const newIdx = rows.length - 1;
        const first = el(fid(newIdx, (dataCols.find(c => !c.hidden) || roster.columns[0]).key));
        if (roster.cardRows) {
          // Bring the new card into view under the sticky header. Touch screens: no auto-focus, so
          // the on-screen keyboard does not open and cover the card.
          const touch = (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) || 'ontouchstart' in window;
          const card = () => container.querySelector('.fr-pot-card[data-roster-row="' + newIdx + '"]');
          const reveal = () => { const c = card(); if (c) c.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
          // addScrollsToSection: the Add button already scrolled to the roster heading; do not jump to the new card.
          if (!roster.addScrollsToSection) {
            setTimeout(() => {
              reveal();
              if (!touch && first) { try { first.focus({ preventScroll: true }); } catch (err) {} }
              // If smooth scrolling did not land (some browsers throttle the animation), jump there.
              setTimeout(() => {
                const c = card();
                if (c && Math.abs(c.getBoundingClientRect().top - 84) > 40) c.scrollIntoView({ behavior: 'auto', block: 'start' });
              }, 600);
            }, 30);
          }
          return;
        }
        if (first) { try { first.focus(); } catch (err) {} }
      };
    }

    // Amend a submitted (or verified) record: reopens it editable with a mandatory reason + passkey re-sign-off.
    async function openAmend(id) {
      const sub = submissions.find(s => s.id === id);
      if (!sub || !isSubmitted(sub)) return;
      // verified records may only be amended by the verifier role for this record
      if (sub.verification) {
        const gate = await window.SignOffBlock.verifyGate(config.recordKey);
        if (!gate.allowed) {
          toast('Only ' + gate.rolesLabel + ' may amend a verified record. You are signed in as '
            + (gate.role ? window.SignOffBlock.roleLabel(gate.role) : 'not signed in') + '.');
          return;
        }
      }
      amendId = id;
      openForm(id);
    }

    function openForm(id) {
      editingId = id || null;
      if (id !== amendId) amendId = null;   // amend mode only applies to the record it was opened for
      pendingNc = []; ncHandled = new Set(); ncSkipped = []; specAccepted = {};
      const existing = id ? submissions.find(s => s.id === id) : null;
      const amending = !!existing && isSubmitted(existing) && amendId === existing.id;
      const locked = isSubmitted(existing) && !amending;
      const container = el('fr_modalSections');
      let html = (window.NcRaise && existing ? window.NcRaise.bannerHtml(existing.nc_refs) : '') + (locked
        ? `<div class="fr-locked">Submitted${existing.submittedAt
            ? ' on ' + fmtDateTimeAbbr(existing.submittedAt) : ''} — this submission can no longer be changed.</div>`
        : '');
      if (amending) {
        const wasVerified = !!existing.verification;
        html += `<div class="fr-amend-banner" style="padding:10px 13px;margin-bottom:12px;border-left:4px solid #c87800;background:#fff8ee;color:#7a4800;border-radius:0 4px 4px 0;">
          <strong style="font-size:12px;text-transform:uppercase;letter-spacing:.04em;">⚠ Amendment mode</strong>
          <div style="font-size:12px;margin-top:4px;">You are editing a ${wasVerified ? '<strong>verified</strong>' : 'submitted'} record.
            ${wasVerified ? 'Saving will <strong>clear the verification</strong> and return the record to Submitted status.' : ''}
            Every change is logged with a mandatory reason and your passkey sign-off.</div>
          <label class="fr-field" style="margin-top:10px;display:block;">
            <span style="font-weight:600;font-size:12px;">Reason for amendment <span style="color:#a30000;">*</span></span>
            <textarea id="fr_amendReason" rows="2" style="width:100%;margin-top:4px;font-size:12.5px;border:1.5px solid #c87800;border-radius:4px;padding:6px;resize:vertical;" placeholder="Describe what is being corrected and why…"></textarea>
          </label>
        </div>`;
      }
      if (existing && existing.amendments && existing.amendments.length) {
        html += `<details class="fr-section-collapsible"><summary class="fr-section-title">Amendment history (${existing.amendments.length})</summary><div style="font-size:11.5px;">`;
        existing.amendments.slice().reverse().forEach(a => {
          html += `<div style="padding:6px 0;border-bottom:1px solid #e2e4e3;">
            <strong>${esc(a.amendedBy || '—')}</strong>
            <span class="fr-muted"> · ${esc(a.amendedByTitle || '')} · ${a.ts ? fmtDateTimeAbbr(a.ts) : ''}</span>
            ${a.clearedVerification ? '<span class="fr-badge fr-badge-warn" style="margin-left:4px;">Verification cleared</span>' : ''}
            <div style="margin-top:3px;color:#5a6068;font-style:italic;">${esc(a.reason || '(no reason recorded)')}</div>
          </div>`;
        });
        html += `</div></details>`;
      }
      if (existing && existing.values && existing.values.oosWarningAck) {
        html += `<div class="fr-oos-warning" style="color:#b30000;font-weight:bold;">
          ${warningLinesHtml(existing.values.oosWarningNote, 'Batch weight exceeding OOSW - possible batch mix')}</div>`;
      }
      // Entry-log records (REC 7.4.1): hidden/movement/stamp fields are held in hidden inputs (the
      // EntryLog extension draws the movement UI); old-entry legacy values show only when present.
      const elVal = f => existing && existing.values && existing.values[f.key] != null ? String(existing.values[f.key]) : '';
      const elHidden = f => config.entryLog && (f.hidden || f.movement || (f.legacy && f.showWhen && f.showWhen.nonEmpty && elVal(f).trim() === ''));
      const elHiddenInputs = fs => fs.filter(elHidden).map(f => `<input type="hidden" id="fr_f_${f.key}" value="${esc(elVal(f))}">`).join('');
      // Every section is a collapsible block that starts open (sec.collapsible === false opts out;
      // sec.collapsedByDefault is honoured for new entries only; used by the grading Totals sections).
      const sectionKeys = sec => {
        if (sec.summaryFields) return [].concat(sec.summaryFields).map(x => (x && x.key) || x);
        const jf = (sec.fields || []).find(f => f.type === 'jobsearch');
        if (jf) {
          return [jf.key];
        }
        return sec.summaryField ? [].concat(sec.summaryField) : [];
      };
      const wrapSection = (sec, bodyHtml) => {
        if (sec.collapsible === false) return `<div class="fr-section-title">${esc(sec.title)}</div>${bodyHtml}`;
        const keys = sectionKeys(sec);
        const fmtMap = {};
        [].concat(sec.summaryFields || []).forEach(x => { if (x && x.key) fmtMap[x.key] = { label: x.label || '', suffix: x.suffix || '' }; });
        const sfyd = (keys.length ? ` data-summary-for="${esc(keys.join(','))}"` : '') + (Object.keys(fmtMap).length ? ` data-summary-fmt="${encodeURIComponent(JSON.stringify(fmtMap))}"` : '');
        // collapsedByDefault applies to new entries only; existing entries / drafts / submitted views open
        return `<details class="fr-section-collapsible"${sec.collapsedByDefault && !existing ? '' : ' open'}>
            <summary class="fr-section-title">${esc(sec.title)}<span class="fr-section-summary"${sfyd}></span></summary>
            ${bodyHtml}
          </details>`;
      };
      // summaryTable: read-only one-row table. Each column is a field key, or { label, field, fact, type }:
      // `field` is read live from this form, `fact` is the fallback key in /api/dry-monitoring/job-facts/<job>
      // (values held by other records, e.g. cooked weight from REC 7.4.0). Filled in by wireSummaryTables().
      const summaryCols = sec => (sec.summaryTableFields || []).map(c => {
        const col = typeof c === 'string' ? { field: c } : Object.assign({}, c);
        const def = col.field ? allFields(config).find(f => f.key === col.field) : null;
        if (!col.label) col.label = def ? def.label + (def.unit ? ` (${def.unit})` : '') : (col.field || col.fact || '');
        if (!col.type && def) col.type = def.type;
        return col;
      });
      const renderSection = sec => {
        if (sec.summaryTable) {
          return `<table class="fr-summary-table no-print" data-summary-table="${(config.sections || []).indexOf(sec)}"><tbody><tr>${summaryCols(sec).map((c, i) =>
            `<td><span class="fr-summary-lbl">${esc(c.label)}</span><span class="fr-summary-val" data-summary-col="${i}">—</span></td>`).join('')}</tr></tbody></table>`;
        }
        if (sec.trolleyBanner) {
          const _tbVal = existing && existing.values[sec.bannerField] ? esc(existing.values[sec.bannerField]) : '—';
          return `<div class="fr-trolley-banner no-print"><span class="fr-trolley-lbl">${esc(sec.bannerLabel || 'No. of trolleys')}</span><span class="fr-trolley-val">${_tbVal}</span></div>`;
        }
        if (config.entryLog && sec.jobSoFarPanel) return wrapSection(sec, `<div id="fr_jobSoFar"></div>`);
        if (config.entryLog && sec.movementBlock) return wrapSection(sec, `<div id="fr_movements"></div>${elHiddenInputs(sec.fields)}`);
        if (config.entryLog) {
          const shown = sec.fields.filter(f => !elHidden(f));
          if (!shown.length) return elHiddenInputs(sec.fields);
          sec = Object.assign({}, sec, { fields: shown, __hiddenHtml: elHiddenInputs(sec.fields) });
        }
        const compact = sec.fields.length && sec.fields.every(f => f.type === 'computed' || f.readOnly);
        const _gridCols = sec.cols || 2;
        const fieldsHtml = `<div class="fr-grid fr-grid-${_gridCols}${compact ? ' fr-compact' : ''}${sec.viewer ? ' fr-viewer' : ''}">
          ${sec.fields.map(f => {
            const _fid = `fr_f_${f.key}`;
            const _fval = existing ? (existing.values[f.key] ?? '') : (f.defaultNow ? new Date().toISOString().slice(0,10) : (f.default || ''));
            if (f.hidden) return `<input type="hidden" id="${_fid}" value="${esc(_fval)}">`;

            // time+nowButton: plain native input (flat single line, no custom picker bubbles)
            // segmented in sections: native radio inputs styled as buttons (works on all devices)
            let _finp;
            if (f.type === 'time' && f.nowButton && !f.readOnly) {
              _finp = `<span class="fr-now-wrap"><input type="time" id="${_fid}"${_fval ? ` value="${esc(_fval)}"` : ''}><button type="button" class="fr-btn fr-now-btn no-print" data-now="${_fid}">Now</button></span>`;
            } else if (f.type === 'segmented' && !f.readOnly) {
              const _labels = f.optionLabels || {};
              _finp = `<span class="fr-seg-r" data-seg-for="${_fid}" role="radiogroup">${
                (f.options || []).map(o => {
                  const _oid = `${_fid}__r_${esc(o)}`;
                  return `<input type="radio" class="fr-seg-radio-inp" id="${_oid}" name="${_fid}__rg" value="${esc(o)}"${_fval === o ? ' checked' : ''}><label for="${_oid}" class="fr-seg-btn${_fval === o ? ' on' : ''}">${esc(_labels[o] || o)}</label>`;
                }).join('')
              }<input type="hidden" id="${_fid}" value="${esc(_fval)}"></span>`;
            } else {
              _finp = fieldInputHtml(_fid, f, _fval);
            }
            const _ftag = f.type === 'segmented' ? 'div' : 'label';
            return `<${_ftag} class="fr-field${f.wide ? ' wide' : ''}">${esc(f.label)}
            ${_finp}${config.entryLog && f.serverStamp ? `<span class="fr-muted" style="font-size:11.5px;">${existing && existing.values[f.key] ? esc(fmtDateTime(existing.values[f.key])) : 'Stamped automatically when submitted'}</span>` : ''}${f.ncBelowSpec ? `<span class="fr-nc-badge" id="${_fid}__nc" hidden>NC</span>` : ''}
          </${_ftag}>`;
          }).join('')}${sec.__hiddenHtml || ''}
        </div>`;
        return wrapSection(sec, fieldsHtml);
      };
      const { pre: preSecs, post: postSecs } = sectionsAroundRoster(config);
      html += preSecs.map(renderSection).join('');
      if (hasRoster) {
        html += rosterList.map((roster, i) => wrapSection({ title: roster.title, collapsible: roster.collapsible }, `
        ${roster.quickEntry ? quickEntryHtml(roster, i) : ''}
        <div id="${rosterDomId('fr_rosterRows', i)}"${roster.quickEntry ? ' class="fr-qe-list"' : (roster.fixedRows ? ' class="fr-fixed-rows"' : '')}></div>
        ${roster.quickEntry || roster.transposedTable ? '' : `${roster.slides
          ? `<div class="fr-slide-nav no-print" id="${rosterDomId('fr_slideNav', i)}"><span class="fr-slide-hint" aria-live="polite"></span><button type="button" class="fr-btn fr-slide-next" disabled>Next</button></div>`
          : roster.processChoice
          ? `<div class="fr-pot-add no-print" id="${rosterDomId('fr_potChoose', i)}">${roster.processChoice.options.map(o => `<button type="button" class="fr-btn fr-pot-add-btn fr-pot-add-${esc(o)}" data-choose="${esc(o)}">+ Add ${esc(o.toLowerCase())} pot</button>`).join('')}</div>`
          : `<button type="button" class="fr-btn fr-btn-flat fr-btn-sm" id="${rosterDomId('fr_addRosterRowBtn', i)}"${roster.fixedRows ? ' style="display:none;"' : ''}>${esc(roster.addLabel || '+ Add row')}</button>`}
        <button type="button" class="fr-btn fr-btn-flat fr-btn-sm" id="${rosterDomId('fr_importCsvBtn', i)}"${roster.cardRows || roster.fixedGroups || roster.fixedRows ?' style="display:none;"' : ''}>Import CSV</button>
        <input type="file" id="${rosterDomId('fr_csvFile', i)}" accept=".csv,text/csv" style="display:none;">`}
        ${roster.totalsRow || roster.totals ? `<div id="${rosterDomId('fr_rosterTotals', i)}" class="fr-roster-totals${roster.cardRows ? ' fr-pot-totals no-print' : ''}"></div>` : ''}
        ${roster.jobWeights ? `<div id="${rosterDomId('fr_jobWeights', i)}" class="fr-job-weights no-print"></div>` : ''}`)).join('');
      }
      html += postSecs.map(renderSection).join('');
      if (html.indexOf('<details') >= 0) {
        html = `<div class="fr-collapse-ctl no-print"><button type="button" data-fr-collapse="close">Collapse all</button><span aria-hidden="true">·</span><button type="button" data-fr-collapse="open">Expand all</button></div>` + html;
      }

      if (existing && existing.values) {
        const currentKeys = new Set(allFields(config).map(f => f.key));
        const removed = Object.entries(existing.values).filter(([k, v]) => !currentKeys.has(k) && v !== '' && v != null);
        if (removed.length) {
          html += `<div class="fr-section-title">Previously captured</div>
            <div class="fr-grid fr-grid-2">${removed.map(([k, v]) =>
              `<label class="fr-field">${esc(k)}<input type="text" value="${esc(v)}" disabled></label>`).join('')}</div>`;
        }
      }
      formLocked = locked; // slide Next-button state reads this while the roster editor draws
      container.innerHTML = html;
      if (window.NcRaise) window.NcRaise.hydrateBanners(container);
      if (hasRoster) {
        rosterList.forEach((roster, i) => {
          const savedRows = existing ? getRosterRows(existing, i, roster.key) : null;
          renderRosterEditor(config.boxInspection && window.BoxInspection ? window.BoxInspection.mergeRows(savedRows, locked, editingId) : savedRows, roster, i);
          const rowsId = rosterDomId('fr_rosterRows', i);
          if (roster.quickEntry) { wireQuickEntry(roster, i, container.querySelector('#' + rowsId)); return; }
          if (roster.transposedTable) return; // add/remove wired inside drawTransposed()
          const rowsEl = container.querySelector('#' + rowsId);
          if (roster.slides) {
            /* Next is wired inside renderRosterEditor */
          } else if (roster.processChoice) {
            el(rosterDomId('fr_potChoose', i)).querySelectorAll('[data-choose]').forEach(b =>
              b.addEventListener('click', () => rowsEl._addRow(b.dataset.choose)));
          } else
          el(rosterDomId('fr_addRosterRowBtn', i)).addEventListener('click', () => {
            const rows = container.querySelector('#' + rowsId);
            if (!roster.addScrollsToSection) { rows._addRow(); return; }
            // Scroll to the roster section heading, then add the row once the scroll has landed.
            const sec = rows.closest('details.fr-section-collapsible');
            if (sec) sec.open = true;
            const target = sec || rows;
            target.scrollIntoView({ behavior: 'smooth', block: 'start' });
            setTimeout(() => rows._addRow(), 420);
          });
          if (el(rosterDomId('fr_importCsvBtn', i))) el(rosterDomId('fr_importCsvBtn', i)).addEventListener('click',
            () => el(rosterDomId('fr_csvFile', i)).click());
          el(rosterDomId('fr_csvFile', i)).addEventListener('change', function () {
            const file = this.files && this.files[0];
            this.value = '';
            if (!file) return;
            const reader = new FileReader();
            reader.onload = () => importRosterCsv(String(reader.result), container.querySelector('#' + rowsId), roster);
            reader.onerror = () => alert('Could not read that file.');
            reader.readAsText(file);
          });
        });
      }

      if (typeof wireYesNo === 'function') wireYesNo(container);
      // Radio-based segmented fields in sections (fr-seg-r): sync radio change → hidden input + on class
      container.querySelectorAll('.fr-seg-r:not([data-wired])').forEach(group => {
        group.dataset.wired = '1';
        const hidden = group.querySelector('input[type=hidden]');
        const labels = Array.from(group.querySelectorAll('label.fr-seg-btn'));
        group.querySelectorAll('input.fr-seg-radio-inp').forEach(radio => {
          radio.addEventListener('change', () => {
            if (!radio.checked) return;
            hidden.value = radio.value;
            labels.forEach(lbl => lbl.classList.toggle('on', lbl.getAttribute('for') === radio.id));
            hidden.dispatchEvent(new Event('input', { bubbles: true }));
          });
        });
      });
      // Now buttons in section time fields (nowButton:true)
      container.querySelectorAll('.fr-now-btn[data-now]:not([data-wired])').forEach(btn => {
        if (btn.closest('[id^="fr_rosterRows"]')) return;
        btn.dataset.wired = '1';
        btn.addEventListener('click', () => {
          const inp = el(btn.dataset.now);
          if (!inp || inp.disabled) return;
          const d = new Date();
          inp.value = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
          inp.dispatchEvent(new Event('input', { bubbles: true }));
        });
      });
      if (typeof wireJobNumber === 'function') wireJobNumber(container);
      if (typeof wireUpload === 'function') wireUpload(container);
      if (typeof wireBinJobsAutofill === 'function') wireBinJobsAutofill(container, config);
      if (typeof wireRecordPick === 'function') wireRecordPick(container, config);
      if (!existing) allFields(config).filter(f => f.recordDate).forEach(f => {
        const inp = el('fr_f_' + f.key);
        if (inp && !inp.value) { const d = new Date(); inp.value = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
      });
      wireSectionSummaries(container);
      wireSectionSpecs(container, config);
      wireCollapseAll(container);
      if (!locked) { wireJobSearch(container, config, !existing); wireAutofill(container, config); wireJobRouteCheck(container, config); }
      if (!locked) { container.addEventListener('input', refreshComputeFns); refreshComputeFns(); }
      if (!locked) { ['input', 'change'].forEach(ev => container.addEventListener(ev, refreshDeriveFormulas)); refreshDeriveFormulas(); }

      const pickFields = allFields(config).concat(rosterList.reduce((acc, r) => acc.concat(r.columns || []), []));
      const traceJobField = (pickFields.find(f => f.type === 'recordpick' && f.jobField) || {}).jobField
        || config.batchField;
      const traceJobInput = traceJobField ? el('fr_f_' + traceJobField) : null;
      if (traceJobInput && container.querySelector('select[data-recordpick][data-jobtrace]:not([data-jobtrace=""])')) {
        ['change', 'input'].forEach(ev =>
          traceJobInput.addEventListener(ev, () => wireRecordPick(container, config)));
      }

      if (existing && Array.isArray(existing.provisionalFields)) {
        existing.provisionalFields.forEach((k) => markProvisional(container.querySelector('#fr_f_' + k), true));
        renderProvisionalNotice(container);
      }

      // resumeByJob: this record is completed over more than one sitting (e.g. REC 7.1.3 —
      // start times captured now, finish times added later). On a fresh entry, picking a job
      // that already has an unsubmitted draft reopens that draft so the earlier data comes
      // back instead of starting a blank second record for the same job.
      if (!id && !locked && config.resumeByJob) {
        const jobKey = config.batchField || 'jobNo';
        const jobEl = el('fr_f_' + jobKey);
        if (jobEl) {
          const tryResume = () => {
            if (editingId) return;
            const jobNo = String(jobEl.value || '').trim();
            if (!jobNo) return;
            const draft = submissions
              .filter((s) => !isSubmitted(s) && String((s.values || {})[jobKey] || '').trim() === jobNo)
              .sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0))[0];
            if (draft) {
              jobEl.removeEventListener('change', tryResume);
              jobEl.removeEventListener('input', tryResume);
              toast('Continuing the saved draft for job ' + jobNo + '.');
              openForm(draft.id);
            }
          };
          ['change', 'input'].forEach((ev) => jobEl.addEventListener(ev, tryResume));
        }
      }

      if (config.entryLog && window.EntryLog) window.EntryLog.attach({ config, existing, locked, container, el, toast, storeGet,
        submissions: () => submissions, openForm, formHasInput, reload: load });
      // summaryTable sections: repaint on any form input, and re-read the job facts when the job changes
      const summaryTables = Array.from(container.querySelectorAll('[data-summary-table]'));
      if (summaryTables.length) {
        const jobInput = el('fr_f_' + (config.batchField || 'jobNo'));
        let facts = {}, factsJob = null, factsSeq = 0;
        const fmtSummary = (c, raw) => {
          const s = raw == null ? '' : String(raw).trim();
          if (!s) return '—';
          if (c.type === 'date' || c.type === 'timestamp') {
            let day = s;
            if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) {
              const d = new Date(s);
              if (isNaN(d)) return s;
              day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
            }
            return window.DocHeader.fmtDate(day);
          }
          return s;
        };
        const paintSummary = () => summaryTables.forEach(t => {
          const cols = summaryCols(config.sections[Number(t.dataset.summaryTable)]);
          t.querySelectorAll('[data-summary-col]').forEach(cell => {
            const c = cols[Number(cell.dataset.summaryCol)];
            const inp = c.field ? el('fr_f_' + c.field) : null;
            let v = inp ? inp.value : (c.field && existing && existing.values ? existing.values[c.field] : '');
            if ((v == null || String(v).trim() === '') && c.fact && facts[c.fact]) v = facts[c.fact].value;
            cell.textContent = fmtSummary(c, v);
          });
        });
        const loadFacts = async () => {
          const job = jobInput ? String(jobInput.value || '').trim() : '';
          if (job === factsJob) return;
          factsJob = job; facts = {};
          const seq = ++factsSeq;
          paintSummary();
          if (!job) return;
          try {
            const path = `/api/dry-monitoring/job-facts/${encodeURIComponent(job)}`;
            const res = await (window.FacilityApi ? window.FacilityApi.fetch(path)
              : fetch((window.FACILITY_API_BASE || 'https://processing-department-api.onrender.com') + path));
            if (seq !== factsSeq) return;
            if (res.ok) facts = (await res.json()) || {};
            else factsJob = null;
          } catch (e) { if (seq === factsSeq) factsJob = null; /* offline: this form's own values still show */ }
          if (seq === factsSeq) paintSummary();
        };
        const refreshSummary = () => { paintSummary(); loadFacts(); };
        // the form is redrawn into the same container: keep one listener, not one per redraw
        ['input', 'change'].forEach(ev => {
          if (container._frSummaryRefresh) container.removeEventListener(ev, container._frSummaryRefresh);
          container.addEventListener(ev, refreshSummary);
        });
        container._frSummaryRefresh = refreshSummary;
        refreshSummary();
      } else if (container._frSummaryRefresh) {
        ['input', 'change'].forEach(ev => container.removeEventListener(ev, container._frSummaryRefresh));
        container._frSummaryRefresh = null;
      }
      const computedIds = new Set(allFields(config).filter((f) => f.type === 'computed').map((f) => `fr_f_${f.key}`));
      container.querySelectorAll('input,select,textarea,button').forEach(i => { i.disabled = (locked && !i.hasAttribute('data-keep-enabled')) || computedIds.has(i.id); });
      if (locked) container.querySelectorAll('.fr-slide-nav').forEach(n => { n.style.display = 'none'; });
      // the blanket disable pass above re-enabled the Next button: restore its complete/incomplete state
      container.querySelectorAll('[id^="fr_rosterRows"]').forEach(r => { if (r._updateSlideUi) r._updateSlideUi(); });
      if (config.boxInspection && window.BoxInspection) window.BoxInspection.afterRender({ container, locked, el, toast });
      // amend mode: no draft save (a submitted record never reverts to draft) -- only Re-submit / Cancel
      el('fr_saveBtn').style.display = (locked || amending) ? 'none' : '';
      el('fr_submitBtn').style.display = locked ? 'none' : '';
      el('fr_submitBtn').textContent = amending ? 'Re-submit (amend)' : 'Submit';
      el('fr_cancelBtn').textContent = locked ? 'Close' : (amending ? 'Cancel amendment' : 'Clear');
      formLocked = locked;
      if (window.SpecGate) window.SpecGate.scan(container, specMap);
      if (hasRoster) rosterList.forEach((r, i) => { if (r.jobNumbered) { const rc = el(rosterDomId('fr_rosterRows', i)); if (rc && rc._crateRefresh) rc._crateRefresh(locked, false); } });
      // Sign-off block: populate from stored completedBy when viewing a submitted entry,
      // disable fields so they can't be edited, and re-enable for a new or draft entry.
      const _signOffIds = ['fr_cb_by', 'fr_cb_title', 'fr_cb_date', 'fr_cb_signature'];
      if (existing && locked) {
        const _cb = existing.completedBy;
        if (_cb && typeof _cb === 'object') {
          const _fld = (id, val) => { const i = el(id); if (i) i.value = val || ''; };
          _fld('fr_cb_by', _cb.by); _fld('fr_cb_title', _cb.title);
          _fld('fr_cb_date', _cb.date); _fld('fr_cb_signature', _cb.signature);
        }
        _signOffIds.forEach(id => { const i = el(id); if (i) i.disabled = true; });
        const _sob = el('fr_cb_by') && el('fr_cb_by').closest('details');
        if (_sob) _sob.setAttribute('open', '');
      } else {
        _signOffIds.forEach(id => { const i = el(id); if (i) i.disabled = false; });
        if (amending) {
          // the amender signs afresh -- never carry over the original (or a stale) sign-off
          _signOffIds.forEach(id => { const i = el(id); if (i) { i.value = ''; delete i.dataset.verified; const d = el(id + '_display'); if (d) d.innerHTML = ''; } });
          suggestCompletedBy();
        }
      }
      disarmClear();
    }

    // Human-readable list of what an amendment changed (old -> new), for the amendment log and the PDF note.
    function describeAmendChanges(existing, newValues, newRosterRows) {
      const out = [];
      const show = v => { const t = v == null ? '' : String(v).trim(); return t === '' ? '(blank)' : t; };
      const same = (x, y) => String(x == null ? '' : x).trim() === String(y == null ? '' : y).trim();
      allFields(config).forEach(f => {
        if (f.type === 'computed') return;
        const o = (existing.values || {})[f.key], n = newValues[f.key];
        if (!same(o, n)) out.push(`${f.label || f.key}: ${show(o)} → ${show(n)}`);
      });
      if (hasRoster) rosterList.forEach((roster, ri) => {
        const oldRows = getRosterRows(existing, ri, roster.key) || [], newRows = (newRosterRows && newRosterRows[ri]) || [];
        const title = roster.rowTitle || 'Row';
        for (let n = 0; n < Math.max(oldRows.length, newRows.length); n++) {
          if (n >= newRows.length) { out.push(`${roster.title || 'Roster'}: ${title} ${n + 1} removed`); continue; }
          if (n >= oldRows.length) { out.push(`${roster.title || 'Roster'}: ${title} ${n + 1} added`); continue; }
          (roster.columns || []).forEach(c => {
            if (c.type === 'computed' || c.type === 'derived') return;
            const o = oldRows[n][c.key], v = newRows[n][c.key];
            if (!same(o, v)) out.push(`${roster.title || 'Roster'} ${title} ${n + 1} – ${c.label || c.key}: ${show(o)} → ${show(v)}`);
          });
        }
      });
      return out;
    }

    function closeForm() { amendId = null; editingId = null; openForm(null); }


    async function saveForm(finalize) {

      if (!await refreshProvisional(el('fr_modalSections'), config, finalize, toast)) return;
      refreshDeriveFormulas();   // autofill can change a source value without an input event

      const values = {};
      { const oo = el('fr_ooswDisplay'); if (oo && oo.dataset.kg !== undefined) values.jiOoswKg = oo.dataset.kg; }
      let missingRequired = null, missingKey = null;
      let unverifiedRequired = null, unverifiedKey = null;
      let invalidJobNumber = null, invalidJobKey = null;
      let routeConflict = null;
      allFields(config).forEach(f => {
        const inp = el(`fr_f_${f.key}`);
        values[f.key] = inp ? inp.value : '';
        if (f.required && !missingRequired && !String(values[f.key] || '').trim()) { missingRequired = f.label; missingKey = f.key; }
        // A required top-level recordpick field (e.g. an attachment checklist row) must not just
        // be picked -- the real linked record it points to must have reached Verified status,
        // same gate as required recordpick columns inside a roster (see incompleteRoster below).
        if (f.type === 'recordpick' && f.required && String(values[f.key] || '').trim()) {
          const status = (el(`fr_f_${f.key}__status`) || {}).value;
          const verified = (el(`fr_f_${f.key}__verified`) || {}).value === '1';
          if (!recordpickVerified(status, verified)) { unverifiedRequired = f.label; unverifiedKey = f.key; }
        }
        if (f.type === 'jobnumber' && f.validate !== false && values[f.key] &&
            window.Lookups && window.Lookups.batch && !window.Lookups.batch.isValid(values[f.key])) {
          invalidJobNumber = f.label; invalidJobKey = f.key;
        }
      });

      allFields(config).forEach(f => {
        if (!f.matchJobRoute || !window.Lookups || !window.Lookups.batch) return;
        const jobVal = values[f.matchJobRoute];
        if (jobVal && values[f.key] && !window.Lookups.batch.routeMatches(jobVal, values[f.key])) {
          routeConflict = window.Lookups.batch.routeError(jobVal);
        }
      });
      if (missingRequired && finalize) { revealField(el(`fr_f_${missingKey}`)); toast(`"${missingRequired}" is required.`); return; }
      if (unverifiedRequired && finalize) { revealField(el(`fr_f_${unverifiedKey}`)); toast(`"${unverifiedRequired}" must be attached and verified before this can be submitted.`); return; }
      if (invalidJobNumber && finalize) { revealField(el(`fr_f_${invalidJobKey}`)); toast(`"${invalidJobNumber}" is not a valid job number.`); return; }
      if (routeConflict && finalize) { toast(routeConflict); return; }

      // Business rules (see BusinessRules.run / public/data/business-rules.json): every
      // cross-record check for every form lives in that one registry, not in form code or record
      // JSON. A rule can veto the finalize (returns false -> abort, same as the gates above).
      const amendingSub = editingId && amendId === editingId ? submissions.find(s => s.id === editingId) : null;
      const amending = !!amendingSub && isSubmitted(amendingSub);
      let amendReason = '';
      if (amending) {
        if (!finalize) { toast('A submitted record can only be re-submitted, not saved as a draft.'); return; }
        const reasonEl = el('fr_amendReason');
        amendReason = reasonEl ? reasonEl.value.trim() : '';
        if (!amendReason) { if (reasonEl) { revealField(reasonEl); reasonEl.focus(); } toast('A reason for amendment is required before re-submitting.'); return; }
        const sigEl = el('fr_cb_signature');
        if (!sigEl || !sigEl.value.trim() || sigEl.dataset.verified !== 'true') {
          toast('A verified passkey signature is required to amend a submitted record.');
          if (sigEl) revealField(sigEl);
          return;
        }
      }
      let completedBy = null;
      if (finalize) {
        completedBy = {
          by: (el('fr_cb_by').value || '').trim(),
          title: (el('fr_cb_title').value || '').trim(),
          date: (el('fr_cb_date').value || '').trim(),
          signature: (el('fr_cb_signature').value || '').trim()
        };
        if (!completedBy.by || !completedBy.title || !completedBy.date || !completedBy.signature) {
          revealField(['by', 'title', 'date', 'signature'].map(k => el('fr_cb_' + k)).find(i => i && !String(i.value || '').trim()));
          toast('Completed by, title, date and signature are required to submit.');
          return;
        }
      }

      if (config.batchField && window.BatchValidation) {
        const batchValue = values[config.batchField];
        if (batchValue && !window.BatchValidation.isValid(batchValue)) {
          toast(window.BatchValidation.formatError());
          return;
        }
      }
      const rosterRowsByIndex = hasRoster
        ? rosterList.map((roster, i) => el(rosterDomId('fr_rosterRows', i))._getRows())
        : undefined;

      // Card rosters (REC 7.4.0 pots): required columns are enforced per row (respecting
      // requiredWhen), at least minRows rows are needed to finalize, and values typed into a
      // column group the row's process hides are cleared -- after a confirm if any would be lost.
      // recordDate fields: read-only date stamped with the day the entry is completed.
      allFields(config).filter(f => f.recordDate).forEach(f => {
        if (finalize && !amending) { const d = new Date(); values[f.key] = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
      });
      if (rosterRowsByIndex) {
        for (let ri = 0; ri < rosterList.length; ri++) {
          const roster = rosterList[ri];
          if (!roster.cardRows) continue;
          const rows = rosterRowsByIndex[ri];
          if (roster.slides) {
            // a slide nothing was chosen or typed on is ignored; drafts are never blocked
            for (let n = rows.length - 1; n >= 0; n--) if (slideIsBlank(roster, rows[n])) rows.splice(n, 1);
            if (finalize) {
              const rcs = el(rosterDomId('fr_rosterRows', ri));
              for (let n = 0; n < rows.length; n++) {
                const miss = slideMissing(roster, rows[n]);
                if (miss.length) {
                  if (rcs._goSlide) rcs._goSlide(n);
                  toast(`Complete all pots to submit. Slide ${n + 1}${rows[n].process ? ' (' + (rows[n].process === 'Cooking' ? 'Pot ' + rows[n].potNo + ' - Cooking' : 'Blanching') + ')' : ''}: "${miss[0]}" is required.`);
                  return;
                }
              }
              const need = roster.minProcess || {};
              const lack = Object.keys(need).find(k => rows.filter(r => r.process === k).length < need[k]);
              if (lack) { revealField(rcs); toast(`Add at least ${need[lack]} ${lack} slide to "${roster.title}".`); return; }
            }
          }
          if (finalize && !roster.slides) {
            if (roster.minRows && rows.length < roster.minRows) { revealField(el(rosterDomId('fr_rosterRows', ri))); toast(`Add at least ${roster.minRows} ${(roster.rowTitle || 'row').toLowerCase()} to "${roster.title}".`); return; }
            if (roster.enforceRequired) {
              for (let n = 0; n < rows.length; n++) {
                const r = rows[n];
                const miss = roster.columns.find(c => (c.required || (c.requiredWhen && rowCond(c.requiredWhen, c, r)))
                  && rowColVisible(c, r) && String(r[c.key] || '').trim() === '');
                if (miss) {
                  const card = el(rosterDomId('fr_rosterRows', ri)).querySelectorAll('.fr-pot-card, .fr-roster-row')[n];
                  revealField(card || el(rosterDomId('fr_rosterRows', ri)));
                  toast(`${roster.rowTitle || 'Row'} ${n + 1}: "${miss.label}" is required.`); return;
                }
              }
            }
          }
          const rc = el(rosterDomId('fr_rosterRows', ri));
          rows.forEach((r, n) => roster.columns.forEach(c => {
            if (c.carryOnAdd && !rowColVisible(c, r) && rc._isCarried && rc._isCarried(n, c.key)) r[c.key] = '';
          }));
          const lost = [];
          rows.forEach((r, n) => roster.columns.forEach(c => {
            if (c.showWhen && !c.legacy && !rowColVisible(c, r) && String(r[c.key] || '').trim() !== '') lost.push(`${roster.rowTitle || 'Row'} ${n + 1}: ${c.label}`);
          }));
          if (lost.length) {
            if (!confirm(['These values belong to a section that this process does not use and will be cleared:', ''].concat(lost.slice(0, 12), lost.length > 12 ? ['...'] : [], ['', 'OK to clear them and save?']).join(String.fromCharCode(10)))) return;
            rows.forEach(r => roster.columns.forEach(c => {
              if (c.showWhen && !c.legacy && !rowColVisible(c, r)) r[c.key] = '';
            }));
          }
        }
      }

      if (config.entryLog && window.EntryLog) {
        if (!await window.EntryLog.beforeSave({ config, finalize, values, rosterRows: rosterRowsByIndex ? rosterRowsByIndex[0] : [], submissions, editingId, toast })) return;
      }

      // REC 7.4.5: validate inspected boxes and drop untouched ones (in place) before saving.
      if (config.boxInspection && window.BoxInspection && rosterRowsByIndex) {
        if (!await window.BoxInspection.beforeSave({ finalize, values, rows: rosterRowsByIndex[0], toast })) return;
      }

      // Business rules (see public/data/business-rules.json): every cross-record check lives in
      // that one registry. A rule can veto the finalize (returns false -> abort).
      if (finalize) {
        const ok = await runBusinessRules(config, values, editingId, rosterRowsByIndex);
        if (!ok) return;
        // Field specifications: strictest gate across out-of-spec fields (hard_block > double_sign > warn_submit), then one NC prompt per category (autoNc)
        specInfo = { details: [], result: null };
        if (window.SpecGate && Object.keys(specMap).length) {
          const details = window.SpecGate.collect(specMap, values, rosterRowsByIndex, rosterList);
          if (details.length) {
            const sig = details.map(d => d.key + '[' + d.rowIndex + ']=' + d.value).join('|');
            let result = specAccepted[sig];
            if (!result) { result = await window.SpecGate.run(details, { root: el('fr_modalSections') }); if (!result) return; specAccepted[sig] = result; }
            specInfo = { details, result };
            if (window.NcRaise) {
              for (const b of window.SpecGate.ncBreaches(details)) {
                if (ncHandled.has(b.key)) continue;
                const r = await window.NcRaise.open({
                  recordRef: config.docCode, jobNumber: String(values[config.batchField || 'jobNo'] || '').trim(),
                  submissionId: editingId || '', category: b.category, severity: b.severity, description: b.description,
                  allowSkip: b.allowSkip, heading: '⚠ Out of spec — raise an NC'
                });
                if (!r) return;                   // cancelled: back to the form (a spec with nc_optional_skip off cannot be skipped)
                ncHandled.add(b.key);
                if (r.skipped) ncSkipped.push({ check: b.description, reason: r.reason, by: r.by, at: r.at }); else pendingNc.push(r.nc.ncRef);
              }
            }
          }
        }
        // NC from records: an out-of-spec value (config.ncThresholds) or ncAlways prompts an NC; Skip is allowed (stamped nc_skipped)
        if (window.NcRaise && (config.ncThresholds || config.ncAlways || config.ncBadAnswers)) {
          const breaches = window.NcRaise.findBreaches(liveThresholds(), values, rosterRowsByIndex).filter(b => !ncHandled.has(b.key));
          // checklist records: config.ncBadAnswers = [{ field, bad }] -- a roster/top-level answer equal to `bad` is a failed check; one NC lists them all
          if (config.ncBadAnswers) {
            const failed = [];
            config.ncBadAnswers.forEach(rule => {
              const lab = (allFields(config).find(f => f.key === rule.field) || {}).label;
              if (lab && String(values[rule.field] || '').trim() === rule.bad) failed.push(lab + ' = ' + rule.bad);
              rosterList.forEach((roster, ri) => {
                const col = (roster.columns || []).find(c => c.key === rule.field);
                if (!col) return;
                (rosterRowsByIndex[ri] || []).forEach((r, n) => {
                  if (String(r[rule.field] || '').trim() !== rule.bad) return;
                  const first = (roster.columns || []).find(c => c.type === 'text' && String(r[c.key] || '').trim());
                  failed.push((first ? String(r[first.key]).trim() : (roster.rowTitle || 'Row') + ' ' + (n + 1)) + ' — ' + col.label.replace(/\s*\(.*\)\s*$/, '') + ' = ' + rule.bad);
                });
              });
            });
            const badKey = 'bad:' + failed.join('|');
            if (failed.length && !ncHandled.has(badKey)) {
              breaches.push({ key: badKey, category: config.ncBadCategory || 'Equipment failure', severity: config.ncBadSeverity || 'minor',
                description: 'Failed check' + (failed.length > 1 ? 's' : '') + ': ' + failed.slice(0, 15).join('; ') + (failed.length > 15 ? '; … (+' + (failed.length - 15) + ' more)' : '') + '.' });
            }
          }
          if (config.ncAlways && !ncHandled.size && !pendingNc.length && !(editingId && (submissions.find(s => s.id === editingId) || {}).nc_refs)) {
            breaches.push({ key: '__always', category: 'Other', severity: 'minor', description: '' });
          }
          for (const b of breaches) {
            const r = await window.NcRaise.open({
              recordRef: config.docCode, jobNumber: String(values[config.batchField || 'jobNo'] || '').trim(),
              submissionId: editingId || '', category: b.category, severity: b.severity, description: b.description,
              allowSkip: !config.ncAlways, heading: config.ncAlways ? '⚠ Raise NC — every entry on this record is an NC' : '⚠ Out of spec — raise an NC'
            });
            if (!r) return;                       // cancelled: back to the form (ncAlways cannot be skipped)
            ncHandled.add(b.key);
            if (r.skipped) ncSkipped.push({ check: b.description || b.key, reason: r.reason, by: r.by, at: r.at }); else pendingNc.push(r.nc.ncRef);
          }
        }
      }

      // Finalize-only gate: every row in a roster column marked `required: true` (type
      // 'recordpick') must be attached to a specific submission AND that submission verified,
      // before this record can be submitted. Saving a draft is always allowed regardless.
      let incompleteRoster = null;
      if (rosterRowsByIndex && finalize) {
        rosterList.forEach((roster, i) => {
          if (incompleteRoster) return;
          const requiredCols = (roster.columns || []).filter(c => c.type === 'recordpick' && c.required);
          if (!requiredCols.length) return;
          const rows = rosterRowsByIndex[i];
          const incomplete = rows.some(r => requiredCols.some(c => {
            const value = r[c.key];
            if (!value) return true;
            const status = r['__' + c.key + '_status'];
            const verified = r['__' + c.key + '_verified'] === '1' || r['__' + c.key + '_verified'] === true;
            return !recordpickVerified(status, verified);
          }));
          if (incomplete) incompleteRoster = roster;
        });
      }
      if (incompleteRoster && finalize) {
        toast(`All records in "${incompleteRoster.title}" must be attached and verified before this can be submitted.`);
        return;
      }
      // Required confirm ticks (e.g. bin start weight checked) on every row that holds data.
      if (rosterRowsByIndex && finalize) {
        let unconfirmed = null;
        rosterList.forEach((roster, i) => {
          if (unconfirmed) return;
          const reqConfirm = (roster.columns || []).filter(c => c.type === 'confirm' && c.required);
          if (!reqConfirm.length) return;
          const idx = rosterRowsByIndex[i].findIndex(r =>
            (roster.columns || []).some(c => c.type !== 'confirm' && !c.hidden && String(r[c.key] || '').trim() !== '')
            && reqConfirm.some(c => r[c.key] !== 'Yes'));
          if (idx !== -1) unconfirmed = { roster, row: idx + 1, col: reqConfirm[0] };
        });
        if (unconfirmed) {
          toast(`"${unconfirmed.roster.title}" row ${unconfirmed.row}: ${unconfirmed.col.label} must be ticked before submitting.`);
          return;
        }
      }

      if (rosterRowsByIndex) {
        const allRosterRows = rosterRowsByIndex.reduce((acc, rows) => acc.concat(rows), []);
        allFields(config).forEach((f) => {
          if (f.type !== 'computed' || !f.sumRosterColumn) return;
          values[f.key] = sumRosterRows(f, allRosterRows).toFixed(2);
        });

        rosterList.forEach((roster, i) => {
          const rosterCols = roster.columns || [];
          const batchSeqDate = values[roster.batchSeqDateField || 'date'];
          const fg_ = roster.fixedGroups;
          rosterRowsByIndex[i].forEach((r, idx) => {
            rosterCols.forEach((c) => {
              if (c.type === 'batchseq') r[c.key] = formatBatchSeq(batchSeqDate, idx);
              else if ((c.type === 'derived' || c.deriveJoin || c.deriveDuration || c.deriveBoxSeq) && !c.deriveGroupSum) {
                const bgManual = c.deriveBoxSeq && fg_ && fg_.bGradeManualSeq && fg_.bGradePrefix && fg_.column
                  && String(r[fg_.column] || '').startsWith(fg_.bGradePrefix);
                if (c.deriveEditable || bgManual) { if (!String(r[c.key] || '').trim()) r[c.key] = computeRowDerived(c, r); }
                else r[c.key] = computeRowDerived(c, r);
              }
            });
          });
        });
      }
      if (window.ComputeRegistry) {
        allFields(config).forEach((f) => {
          if (f.type !== 'computed' || !f.computeFn) return;
          const r = window.ComputeRegistry.run(f.computeFn, f.computeArgs || {}, values);
          values[f.key] = r === '' || r == null ? '' : String(r);
        });
      }

      const status = finalize ? 'submitted' : 'draft';
      let savedSub;
      if (editingId) {
        const existing = submissions.find(s => s.id === editingId);
        if (isSubmitted(existing) && !amending) { toast('This submission is submitted and can no longer be changed.'); return; }
        const now = Date.now();
        existing.history = existing.history || [];
        existing.history.push({
          ts: now, previousValues: existing.values,
          previousRoster: existing.roster, previousRosters: existing.rosters
        });
        if (amending) {
          existing.amendments = existing.amendments || [];
          existing.amendments.push({
            ts: now,
            amendedBy: completedBy.by,
            amendedByTitle: completedBy.title,
            amendedBySignature: completedBy.signature,
            reason: amendReason,
            changes: describeAmendChanges(existing, values, rosterRowsByIndex),
            previousValues: existing.values,
            previousRoster: existing.roster,
            previousRosters: existing.rosters,
            previousCompletedBy: existing.completedBy,
            previousVerification: existing.verification || null,
            clearedVerification: !!existing.verification
          });
          // an amended record goes back to the verification queue
          delete existing.verification;
        }
        existing.values = values;
        if (hasRoster) rosterList.forEach((roster, i) => setRosterRows(existing, i, roster.key, rosterRowsByIndex[i]));
        existing.updatedAt = now;
        existing.status = status;
        if (finalize) { if (!amending) existing.submittedAt = now; existing.completedBy = completedBy; }
        savedSub = existing;
      } else {
        const sub = {
          id: uid('sub'),
          values,
          status,
          source: 'manual',
          createdAt: Date.now(),
          updatedAt: Date.now(),
          history: [],
          signOffs: []
        };
        if (finalize) { sub.submittedAt = Date.now(); sub.completedBy = completedBy; }
        if (hasRoster) rosterList.forEach((roster, i) => setRosterRows(sub, i, roster.key, rosterRowsByIndex[i]));
        submissions.push(sub);
        savedSub = sub;
      }

      // jobNumbered roster: remember the provisional range the draft showed; the server assigns the final one at Submit
      const crateRoster = rosterList.find(r => r.jobNumbered);
      const crateIdx = crateRoster ? rosterList.indexOf(crateRoster) : -1;
      const crateRange = (sub) => {
        if (!crateRoster || !sub) return null;
        const n = getRosterRows(sub, crateIdx, crateRoster.key).map(r => parseInt(r && r[crateRoster.jobNumbered.column], 10)).filter(x => x > 0);
        return n.length ? [Math.min.apply(null, n), Math.max.apply(null, n)] : null;
      };

      if (pendingNc.length) savedSub.nc_refs = (savedSub.nc_refs || []).concat(pendingNc.filter(r => !(savedSub.nc_refs || []).includes(r)));
      if (ncSkipped.length) { savedSub.nc_skipped = true; savedSub.nc_skips = (savedSub.nc_skips || []).concat(ncSkipped); }
      if (window.SpecGate && finalize) window.SpecGate.stamp(savedSub, specInfo.details, specInfo.result);
      const provisionalKeys = Array.from(el('fr_modalSections').querySelectorAll('[data-provisional="1"]'))
        .map((e) => e.id.replace(/^fr_f_/, ''));
      if (provisionalKeys.length) savedSub.provisionalFields = provisionalKeys;
      else delete savedSub.provisionalFields;

      if (window.Auth && window.Auth.isAuthenticated()) {
        const signOff = window.Auth.createSignOff(status);
        if (signOff && savedSub.signOffs) {
          savedSub.signOffs.push(signOff);
        }
      }
      const ok = await persist();
      if (!ok) {
        const why = window.FacilityApi && window.FacilityApi.lastReject;
        if (config.entryLog) await load(true);   // the server refused: drop the unsaved in-memory copy
        if (why) alert(why); else toast('Save failed — please retry.');
        return;
      }
      // entry-log records: the server stamps dates/steam numbers, so pick up what it actually stored
      if (config.entryLog || crateRoster) { await load(true); savedSub = submissions.find(s => s.id === savedSub.id) || savedSub; }
      const finalRange = finalize ? crateRange(savedSub) : null;
      if (amending && window.NcRaise && window.NcRaise.recordUpdated) window.NcRaise.recordUpdated(savedSub.id); // NC feedback loop
      // After a new finalized submission, check whether any open NCs for the same job/record are now resolved.
      // The server reads ncResolutionCondition from the record def JSON and moves matching NCs to ready_to_close.
      if (finalize && !amending && config.docCode && window.FacilityApi) {
        (function () {
          var resolveBody = JSON.stringify({
            record_ref: config.docCode,
            job_number: String(values[config.batchField || 'jobNo'] || '').trim(),
            submission_id: savedSub.id,
            values: values
          });
          window.FacilityApi.fetch('/api/nc/check-resolution', {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: resolveBody
          }).then(function (r) { return r.ok ? r.json() : null; })
            .then(function (data) {
              if (!data || !data.ncsReady || !data.ncsReady.length) return;
              data.ncsReady.forEach(function (nc) {
                toast('✓ NC ' + nc.nc_ref + ' is ready to close — ' + nc.message);
              });
            })
            .catch(function () {}); // fire-and-forget; never block the UI
        })();
      }

      if (window.Traceability && config.batchField) window.Traceability.indexSubmission(config, savedSub);
      if (config.boxInspection && window.BoxInspection) await window.BoxInspection.refresh(); // inspected boxes leave the list
      if (finalize) {
        ['fr_cb_by', 'fr_cb_title', 'fr_cb_date', 'fr_cb_signature'].forEach(id => { const i = el(id); if (i) { i.value = ''; delete i.dataset.verified; const d = el(id + '_display'); if (d) d.innerHTML = ''; } });
        suggestCompletedBy();
      }
      closeForm();
      renderTable();

      refreshVerification();
      if (finalize && !amending && window.PostSubmitPrompt) window.PostSubmitPrompt.show();
      toast(amending ? 'Record amended and re-submitted for verification.' : finalize ? 'Submitted for verification.' + (finalRange ? ' Crates numbered ' + finalRange[0] + (finalRange[1] !== finalRange[0] ? ' to ' + finalRange[1] : '') + '.' : '') : 'Draft saved.');
    }


    function exportJson() {
      const list = filtered();
      const payload = {
        record: config.title,
        docCode: config.docCode,
        recordKey: config.recordKey,
        exportedAt: new Date().toISOString(),
        submissionCount: list.length,
        submissions: list
      };
      download(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }),
        safeKey(config.title) + '_' + new Date().toISOString().slice(0, 10) + '.json');
    }



    function displayValue(field, raw) {
      if (raw === '' || raw == null) return '';
      if (field && field.type === 'date') return window.DocHeader.fmtDate(raw);
      if (field && field.type === 'timestamp') return fmtDateTime(raw) || String(raw);
      return String(raw);
    }

    // printSummaryTable: the section's fields as one horizontal table -- a header row of labels over a row of
    // values. A blank value falls back to field.printFallback (another stored key), then to its deriveFormula
    // (entries saved before the field existed).
    function sheetSummaryTableHtml(sec, sub, withTitle) {
      const vals = sub.values || {};
      const sf = (sec.fields || []).filter(f => !f.hidden);
      if (!sf.length) return '';
      const blank = x => x == null || String(x).trim() === '';
      const lbl = f => f.label + (f.unit && !f.label.includes('(' + f.unit + ')') ? ' (' + f.unit + ')' : '');
      const stored = k => (blank(vals[k]) && allFields(config).some(f => f.key === k && f.printFallback) ? vals[allFields(config).find(f => f.key === k).printFallback] : vals[k]);
      const val = f => {
        let v = stored(f.key);
        if (blank(v) && f.deriveFormula) {
          const src = {};
          allFields(config).forEach(x => { src[x.key] = stored(x.key); });
          v = evalDeriveFormula(f.deriveFormula, src);
        }
        return displayValue(f, v);
      };
      return `<div>${withTitle ? `<h3>${esc(sec.title)}</h3>` : ''}<table class="fr-sheet-flat fr-sheet-summary"><thead><tr>${sf.map(f => `<th>${esc(lbl(f))}</th>`).join('')}</tr></thead>
        <tbody><tr>${sf.map(f => `<td>${esc(val(f))}</td>`).join('')}</tr></tbody></table></div>`;
    }

    function sheetSectionsHtml(sub, which) {
      const { pre, post } = sectionsAroundRoster(config);
      const secs = which === 'post' ? post : which === 'pre' ? pre : (config.sections || []);
      return secs.map(sec => {
        if (sec.printHidden || sec.summaryTable) return '';
        if (sec.printSummaryTable) return sheetSummaryTableHtml(sec, sub, true);
        if (sec.trolleyBanner) {
          // already printed inside another section's table (e.g. Job info printFields)
          if ((config.sections || []).some(s => (s.printFields || []).includes(sec.bannerField))) return '';
          const _tbRaw = sub.values[sec.bannerField];
          if (!_tbRaw && _tbRaw !== 0) return '';
          return `<table><tbody><tr><td class="fr-sheet-lbl" style="width:50%;">${esc(sec.bannerLabel || 'No. of trolleys')}</td><td style="font-weight:700;">${esc(String(_tbRaw))}</td></tr></tbody></table>`;
        }
        if (config.entryLog && (sec.jobSoFarPanel || sec.movementBlock)) return window.EntryLog ? window.EntryLog.sheetSection(sec, sub, submissions, config) : '';
        const visFields = (sec.fields || []).filter(f => !(config.entryLog && (f.hidden || f.movement || (f.legacy && String(sub.values[f.key] == null ? '' : sub.values[f.key]).trim() === ''))));
        // printFields: extra fields (hidden on screen or from other sections) printed in this section's table
        (sec.printFields || []).forEach(k => {
          const f = (config.sections || []).flatMap(s => s.fields || []).find(x => x.key === k);
          if (f && !visFields.includes(f)) visFields.push(f);
        });
        const sheetVal = (f) => {
          const stored = sub.values[f.key];
          if ((stored == null || stored === '') && f.computeFn && window.ComputeRegistry) {
            const r = window.ComputeRegistry.run(f.computeFn, f.computeArgs || {}, sub.values);
            return r === '' || r == null ? '' : String(r);
          }
          return stored;
        };
        const cell = f => `<td class="fr-sheet-lbl">${esc(f.label)}${f.unit ? ' (' + esc(f.unit) + ')' : ''}</td><td>${esc(displayValue(f, sheetVal(f)))}</td>`;
        // job info section: always 4 columns and no section heading (matches buildSlideSheet behaviour)
        const isJobInfo = sec.title === (config.jobInfoGroup || 'Job info');
        // printCols: N label/value columns → N/2 pairs per row (e.g. printCols 4 = 2 pairs per row)
        const perRow = Math.max(1, Math.floor((sec.printCols || (isJobInfo ? 4 : 2)) / 2));
        let rows = '';
        for (let k = 0; k < visFields.length; k += perRow) {
          const chunk = visFields.slice(k, k + perRow);
          rows += `<tr>${chunk.map(cell).join('')}${'<td></td><td></td>'.repeat(perRow - chunk.length)}</tr>`;
        }
        if (!rows) return '';

        const pageBreak = sec.newPage ? ' style="page-break-before:always;"' : '';
        const titleHtml = (isJobInfo || sec.printNoTitle) ? '' : `<h3>${esc(sec.title)}</h3>`;
        return `<div${pageBreak}>${titleHtml}<table${perRow > 1 ? ' class="fr-sheet-grid"' : ''}><tbody>${rows}</tbody></table></div>`;
      }).join('');
    }

    function sheetRosterHtml(sub) {
      if (!hasRoster) return '';
      return rosterList.map((roster, i) => sheetOneRosterHtml(sub, roster, i)).join('');
    }

    function sheetOneRosterHtml(sub, roster, i) {
      const cols = roster.columns || [];
      // printTable: render a cardRows roster as a flat table on the PDF (all steams in one grid)
      if (roster.cardRows && roster.printTable) {
        const ptCols = cols.filter(c => !c.legacy && !c.printHidden);
        let ptRows = getRosterRows(sub, i, roster.key);
        const hasData = r => ptCols.some(c => String(r[c.key] || '').trim() !== '');
        let steamNote = '';
        // entry-log records (REC 7.4.1): every entry builds on the job so far, so the PDF's steams table lists the
        // job's earlier steams (from its earlier submitted entries) followed by this entry's own, in steam order,
        // with a count of how many steams are complete.
        if (config.entryLog) {
          const own = ptRows.filter(hasData);
          let earlier = [];
          if (window.EntryLog) {
            const job = String((sub.values || {})[config.batchField || 'jobNo'] || '').trim();
            earlier = window.EntryLog.jobState(config, submissions, job, sub.id, window.EntryLog.entryAt(sub)).steams.filter(hasData);
          }
          ptRows = earlier.concat(own).sort((a, b) => (parseInt(a.steamNo, 10) || 0) - (parseInt(b.steamNo, 10) || 0));
          steamNote = `<p style="margin:0 0 4px;"><b>Steams completed for this job: ${ptRows.length}</b>` +
            (earlier.length ? ` (${earlier.length} in earlier entries + ${own.length} in this entry)` : '') + '</p>';
        }
        ptRows = ptRows.filter(hasData);
        const ptBody = (ptRows.length ? ptRows : [{}]).map(r =>
          `<tr>${ptCols.map(c => `<td>${esc(displayValue(c, r[c.key]))}</td>`).join('')}</tr>`).join('');
        return `<h3>${esc(roster.title)}</h3>${steamNote}
          <table class="fr-sheet-flat"><thead><tr>${ptCols.map(c => `<th>${esc(c.label)}${c.unit ? ' (' + esc(c.unit) + ')' : ''}</th>`).join('')}</tr></thead>
          <tbody>${ptBody}</tbody></table>`;
      }
      if (roster.cardRows) {
        const prow = getRosterRows(sub, i, roster.key).filter(r => cols.some(c => !c.legacy && String(r[c.key] || '').trim() !== ''));
        const show = (c, v) => c.type === 'segmented' ? ((c.optionLabels || {})[v] || v) : c.type === 'yesno' ? v : displayValue(c, v);
        const cards = prow.map((r, n) => {
          const trs = cols.filter(c => !c.hidden && rowColVisible(c, r)).map(c => {
            const raw = r[c.key];
            const empty = String(raw == null ? '' : raw).trim() === '';
            if (c.naWhen && rowCond(c.naWhen, c, r)) return `<tr><td class="fr-sheet-lbl" style="color:#999;">${esc(c.label)}</td><td style="color:#999;">N/A</td></tr>`;
            if (empty && c.type !== 'yesno') return '';
            const shown = empty ? 'Not recorded' : show(c, raw);
            return `<tr><td class="fr-sheet-lbl">${esc(c.label)}</td><td>${esc(shown)}</td></tr>`;
          }).join('');
          // slides: "Blanching" (no number) and "Pot n - Cooking" (n counts Cooking slides only), in slide order
          if (roster.slides) {
            const ord = prow.slice(0, n + 1).filter(x => x.process === 'Cooking').length;
            const ttl = r.process === 'Blanching' ? 'Blanching' : r.process === 'Cooking' ? `${esc(roster.rowTitle || 'Pot')} ${ord} &mdash; Cooking` : `${esc(roster.rowTitle || 'Pot')} ${n + 1}`;
            return `<div style="page-break-inside:avoid;"><h4>${ttl}</h4><table><tbody>${trs}</tbody></table></div>`;
          }
          return `<div style="page-break-inside:avoid;"><h4>${esc(roster.rowTitle || 'Row')} ${roster.titleFrom ? esc(r[roster.titleFrom] || (n + 1)) : (n + 1)}${r.process ? ' &mdash; ' + esc(r.process) : ''}</h4><table><tbody>${trs}</tbody></table></div>`;
        }).join('') || '<p>No pots recorded.</p>';
        return `<h3>${esc(roster.title)}</h3>${cards}`;
      }
      const rows = getRosterRows(sub, i, roster.key).filter(r =>
        cols.some(c => String(r[c.key] || '').trim() !== ''));

      const pcols = roster.jobNumbered ? cols.filter(c => !c.hidden) : cols;
      const pcell = (c, r) => {
        const old = roster.jobNumbered && c.key === roster.jobNumbered.column ? String(r.crateNoOld == null ? '' : r.crateNoOld).trim() : '';
        return esc(displayValue(c, r[c.key])) + (old && old !== String(r[c.key]) ? ' (old ' + esc(old) + ')' : '');
      };
      const body = (rows.length ? rows : [{}, {}, {}]).map(r =>
        `<tr>${pcols.map(c => `<td>${pcell(c, r)}</td>`).join('')}</tr>`).join('');
      let totalsRowHtml = '';
      if (roster.totalsRow && rows.length) {
        const totals = {};
        roster.totalsRow.forEach(k => { totals[k] = 0; });
        rows.forEach(r => roster.totalsRow.forEach(k => {
          const val = parseFloat(r[k]);
          if (!isNaN(val)) totals[k] += val;
        }));
        totalsRowHtml = `<tr>${pcols.map((c, ci) => {
          if (roster.totalsRow.includes(c.key)) return `<td><strong>${totals[c.key].toFixed(2)}</strong></td>`;
          return `<td><strong>${ci === 0 ? 'Total' : ''}</strong></td>`;
        }).join('')}</tr>`;
      }
      let pctHtml = '';
      const p = roster.pctTotal;
      if (p && rows.length) {
        const numer = rows.reduce((s, r) => { const n = parseFloat(r[p.num]); return s + (isNaN(n) ? 0 : n); }, 0);
        const denom = parseFloat(sub.values[p.of]);
        const txt = (!isNaN(denom) && denom > 0) ? (numer / denom * 100).toFixed(2) + '%' : '—';
        pctHtml = `<p class="fr-roster-totals"><strong>${esc(p.label || 'OOSW %')}: ${txt}</strong></p>`;
      }
      return `<h3>${esc(roster.title)}</h3>
        <table><thead><tr>${pcols.map(c => `<th>${esc(c.label)}</th>`).join('')}</tr></thead>
        <tbody>${body}${totalsRowHtml}</tbody></table>${pctHtml}`;
    }


    function fmtDateTime(ts) {
      const d = new Date(ts);
      if (isNaN(d)) return '';
      return window.DocHeader.fmtDate(d) + ' ' +
        String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    }


    function sheetSignHtml(sub) {
      const done = isSubmitted(sub);
      const signOff = (sub.signOffs || []).filter(s => s.action === 'submitted').slice(-1)[0];
      const who = done && signOff ? (signOff.by || '') : '';

      const when = done && sub.submittedAt
        ? (config.submitStamp ? fmtDateTime(sub.submittedAt)
                              : window.DocHeader.fmtDate(new Date(sub.submittedAt))) : '';
      // pull the whole Completed by block the operator filled in at submit (name, title, date, signature)
      const cb = sub.completedBy && typeof sub.completedBy === 'object' ? sub.completedBy : null;
      const cbWhen = cb && cb.date ? window.DocHeader.fmtDate(cb.date) : when;
      const amendHtml = (sub.amendments || []).length
        ? `<div class="fr-sheet-amend" style="margin-top:4mm;border:1px solid #c87800;padding:2mm 3mm;font-size:9pt;page-break-inside:avoid;">
            <strong>Amended after submission${sub.amendments.length > 1 ? ' (' + sub.amendments.length + ' times)' : ''}</strong>
            ${sub.amendments.map(am => `<div style="margin-top:1.5mm;"><strong>${am.ts ? esc(fmtDateTimeAbbr(am.ts)) : ''}</strong> — ${esc(am.amendedBy || '')}${am.amendedByTitle ? ' (' + esc(am.amendedByTitle) + ')' : ''}${am.clearedVerification ? ' — verification cleared' : ''}
              <div>Reason: ${esc(am.reason || '(none recorded)')}</div>
              ${am.changes && am.changes.length ? '<div>Changed: ' + am.changes.map(esc).join('; ') + '</div>' : ''}</div>`).join('')}
          </div>` : '';
      return amendHtml + `<table class="fr-sheet-sign"><tbody>
        <tr><td class="fr-sheet-lbl">Completed by:</td><td>${esc(cb && cb.by ? cb.by : who)}</td>
            <td class="fr-sheet-lbl">Title:</td><td>${esc(cb ? cb.title : '')}</td>
            <td class="fr-sheet-lbl">Date:</td><td>${esc(cbWhen)}</td>
            <td class="fr-sheet-lbl">Signature:</td><td>${cb && String(cb.signature || '').trim() ? 'Confirmed' : ''}</td></tr>
        <tr><td class="fr-sheet-lbl">Verified by:</td><td>${esc(sub.verification ? sub.verification.verifiedBy : '')}</td>
            <td class="fr-sheet-lbl">Title:</td><td>${esc(sub.verification ? sub.verification.verifiedSig : '')}</td>
            <td class="fr-sheet-lbl">Date:</td><td>${esc(sub.verification && sub.verification.verifiedDate ? window.DocHeader.fmtDate(sub.verification.verifiedDate) : '')}</td>
            <td class="fr-sheet-lbl">Signature:</td><td>${sub.verification && String(sub.verification.verifiedSignature || '').trim() ? 'Confirmed' : ''}</td></tr>
      </tbody></table>`;
    }

    function oosWarningHtml(sub) {
      if (!sub.values || !sub.values.oosWarningAck) return '';
      return `<p class="fr-oos-warning" style="color:#b30000;font-weight:bold;">
        ${warningLinesHtml(sub.values.oosWarningNote, 'Batch weight exceeding OOSW - possible batch mix')}</p>`;
    }

    // ---- REC 7.4.0 print layout (roster.slides) ------------------------------------------------------------------
    // Spec: MD/rec-7.4.0-print-layout-instructions.md. Job info grid, then one block per BATCH (a Blanching slide plus
    // the Cooking slides after it): batch heading, blanching strip, transposed pots table (field names down the left,
    // one column per pot, 4 pot columns minimum, blank ones left for handwriting), sign-off and the footer.
    function buildSlideSheet(sub, roster, ri) {
      const v = sub.values || {};
      const e = x => esc(x == null ? '' : String(x));
      const signOff = (sub.signOffs || []).filter(s => s.action === 'submitted').slice(-1)[0];
      const done = isSubmitted(sub);
      const who = done && signOff ? (signOff.by || '') : '';
      const when = done && sub.submittedAt ? window.DocHeader.fmtDate(new Date(sub.submittedAt)) : '';
      const fdate = x => (x ? e(window.DocHeader.fmtDate(x)) : '');

      const jr = (l1, v1, l2, v2) => `<tr><td class="dc-l">${l1}</td><td>${v1}</td><td class="dc-l">${l2}</td><td>${v2}</td></tr>`;

      const rows = getRosterRows(sub, ri, roster.key).filter(r => r && ((r.process === 'Blanching' || r.process === 'Cooking')
        || (roster.columns || []).some(c => !c.hidden && !c.legacy && String(r[c.key] == null ? '' : r[c.key]).trim() !== '')));

      const cookedKgTotal = rows.filter(r => r.process === 'Cooking').reduce((sum, r) => {
        const kg = parseFloat(r.abaloneKg);
        return sum + (isNaN(kg) ? 0 : kg);
      }, 0);
      const cookedKgVal = cookedKgTotal > 0 ? e(String(parseFloat(cookedKgTotal.toFixed(2)))) : '<span style="color:#888">Not recorded</span>';
      const ooswVal = v.ooswKg != null ? e(v.ooswKg) : (v.jiOoswKg != null ? e(v.jiOoswKg) : '<span style="color:#888">Not recorded</span>');
      const job = `<table class="dc-job"><colgroup><col style="width:18%"><col style="width:32%"><col style="width:18%"><col style="width:32%"></colgroup><tbody>
        ${jr('Job Number', e(v.jobNo), 'Harvest Farm', e(v.harvestFarm || v.jiReceivedFrom))}
        ${jr('Intake Date', fdate(v.intakeDate || v.jiReceivingDate), 'Whole Weight (kg)', e(v.jiIntakeWeight || v.intakeWeight))}
      </tbody></table>
      <table class="dc-job" style="margin-top:2px"><colgroup><col style="width:18%"><col style="width:32%"><col style="width:18%"><col style="width:32%"></colgroup><tbody>
        ${jr('OOSW (kg)', ooswVal, 'Cooked weight (kg)', cookedKgVal)}
        ${jr('Operator', e(v.operator) || '<span style="color:#888">Not recorded</span>', '', '')}
      </tbody></table>`;

      // batch = one Blanching slide + the Cooking slides that follow it; Cooking before any Blanching has no batch
      const lead = [], batches = [];
      let cur = null;
      rows.forEach(r => {
        if (r.process === 'Blanching') { cur = { blanch: r, pots: [] }; batches.push(cur); }
        else if (cur) cur.pots.push(r);
        else lead.push(r);
      });

      const yn = x => (x === 'Yes' || x === 'No' ? x : e(x));
      const pair = (l, val) => `<td class="dc-l">${l}</td><td>${val}</td>`;
      const blanchStrip = (b) => {
        if (!String(b.blanchTempC == null ? '' : b.blanchTempC).trim()) {
          // old (pre slide) blanching card: the original 6 fields, plus any old value that has no paper slot
          const sea = String(b.blanchSeaWater || '').trim() ? yn(b.blanchSeaWater) : e(b.blanchSeaWaterLtOld);
          const temp = e(b.blanchTempOld);
          const extra = [
            ['Abalone (kg)', e(b.abaloneKg)],
            ['Start / end temp (°C)', [b.blanchStartingTemp, b.blanchEndTemp].filter(x => String(x == null ? '' : x).trim() !== '').map(e).join(' / ')],
            ['Start / end time', [b.blanchStartTime, b.blanchEndTime].filter(x => String(x == null ? '' : x).trim() !== '').map(e).join(' / ')]
          ].map(x => (x[1] ? x : ['', '']));
          return `<table class="dc-strip dc-legacy"><tbody>
            <tr><td class="dc-sec" rowspan="3">Blanching</td>${pair('Sea Water (Lt)', sea)}${pair('pH', e(b.blanchPh))}${pair(extra[0][0], extra[0][1])}</tr>
            <tr>${pair('Salt – Kg', e(b.blanchSaltKg))}${pair('Temperature', temp)}${pair(extra[1][0], extra[1][1])}</tr>
            <tr>${pair('Record batch no.', e(b.blanchBatchNumber))}${pair('Cooking time', e(b.cookingTime))}${pair(extra[2][0], extra[2][1])}</tr>
          </tbody></table>`;
        }
        return `<table class="dc-strip"><tbody><tr><td class="dc-sec">Blanching</td>
          ${pair('Sea water (100 Lt)', yn(b.blanchSeaWater))}${pair('Temperature (°C)', e(b.blanchTempC))}${pair('Time', e(b.blanchTime))}
          ${pair('Salt (kg)', e(b.blanchSaltKg))}${pair('Salt batch no.', e(b.blanchBatchNumber))}</tr></tbody></table>`;
      };

      const sea = r => {
        const a = String(r.cookSeaWater || '').trim() ? yn(r.cookSeaWater) : '';
        const old = String(r.cookSeaWaterLtOld == null ? '' : r.cookSeaWaterLtOld).trim();
        return a + (old ? (a ? ' ' : '') + '(' + e(old) + ' Lt)' : '');
      };
      const fields = [
        ['Abalone (kg)', r => e(r.abaloneKg)],
        ['Sea Water (100 Lt)', sea],
        ['pH', r => e(r.cookPh)],
        ['Salt – kg', r => e(r.saltKg), 'salt'], ['Salt batch no.', r => e(r.saltBatchNumber), 'salt'],
        ['Sugar – kg', r => e(r.sugarKg), 'sugar'], ['Sugar batch no.', r => e(r.sugarBatchNumber), 'sugar'],
        ['Vinegar – kg', r => e(r.vinegarKg), 'vinegar'], ['Vinegar batch no.', r => e(r.vinegarBatchNumber), 'vinegar'],
        ['Start time', r => e(r.startTime)],
        ['Starting temperature (°C)', r => e(r.startingTemp)],
        ['20 min after reaching temp (°C)', r => e(r.temp20MinAfter)],
        ['End of cooking cycle (°C)', r => e(r.endOfCookingTemp)],
        ['Time out', r => e(r.timeOut)],
        ['Total cooking time', r => e(r.totalCookingTime)],
        ['Comments', () => '']
      ];
      // an addition (salt / sugar / vinegar) prints only when it was selected on at least one pot of the table
      const addUsed = (slice, key) => slice.some(r => r && [key + 'Kg', key + 'BatchNumber'].some(k => String(r[k] == null ? '' : r[k]).trim() !== ''));
      // pots numbered within their batch; always whole blocks of 4 columns, blank columns kept for handwriting
      const potsTables = (pots, prefix) => {
        const blocks = Math.max(1, Math.ceil(pots.length / 4));
        let out = '';
        for (let b = 0; b < blocks; b++) {
          const slice = [0, 1, 2, 3].map(n => pots[b * 4 + n] || null);
          const head = slice.map((r, n) => `<th>${r ? e(prefix) + 'Pot ' + (b * 4 + n + 1) : ''}</th>`).join('');
          const body = fields.filter(f => !f[2] || addUsed(slice, f[2])).map(f => `<tr><td class="dc-l">${f[0]}</td>${slice.map(r => `<td>${r ? f[1](r) : ''}</td>`).join('')}</tr>`).join('');
          out += `<table class="dc-pots"><colgroup><col style="width:30%"><col style="width:17.5%"><col style="width:17.5%"><col style="width:17.5%"><col style="width:17.5%"></colgroup>
            <thead><tr><th class="dc-colhead"></th>${head}</tr><tr><th colspan="5" class="dc-cook">Cooking</th></tr></thead><tbody>${body}</tbody></table>`;
        }
        return out;
      };

      let body = '';
      if (lead.length) body += `<div class="dc-batch">${potsTables(lead, '')}</div>`;
      batches.forEach((b, n) => {
        body += `<div class="dc-batch"><div class="dc-bhead">Batch ${n + 1}</div>${blanchStrip(b.blanch)}${potsTables(b.pots, 'Batch ' + (n + 1) + ' — ')}</div>`;
      });
      if (!rows.length) body = `<div class="dc-batch">${potsTables([], '')}</div>`;

      // OOSW override: one bordered line per overridden rule
      const oos = v.oosWarningAck ? String(v.oosWarningNote || 'Cooking pot weight exceeding OOSW - possible batch mix').split('\n').filter(Boolean)
        .map(l => `<div class="dc-oos">⚠ OOSW Override — ${e(l)}<br>Acknowledged by: ${e(who)}</div>`).join('') : '';

      const summary = (config.sections || []).filter(x => x.printSummaryTable).map(x => sheetSummaryTableHtml(x, sub, false)).join('');
      return `<div class="fr-sheet-page fr-dc">${job}${summary}${body}${oos}${sheetSignHtml(sub)}</div>`;
    }

    // Footer of every page of this sheet: REC | Rev | Printed date | Page X of Y (margin box, right aligned, 7 pt)
    function slideFooterCss() {
      const h = window.DocHeader && window.DocHeader.current ? window.DocHeader.current(config.recordKey) : null;
      const rev = h && h.revision !== '' && h.revision != null ? h.revision : (config.docRevisionStart || 1);
      const printed = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).replace(/,/g, '');
      const txt = (config.docCode + ' — ' + config.title + '  |  Rev. ' + rev + '  |  Printed: ' + printed + '  |  Page ').replace(/[\\"]/g, '');
      return '@media print{ @page{ size:A4 portrait; margin:10mm; @bottom-right{ content:"' + txt + '" counter(page) " of " counter(pages);'
        + " font-family:'Segoe UI',system-ui,sans-serif; font-size:7pt; color:#000; border-top:0.5pt solid #000; padding-top:1mm; } } }";
    }

    function buildSheet(sub) {
      const slideRi = hasRoster ? rosterList.findIndex(r => r.slides) : -1;
      if (slideRi >= 0) return buildSlideSheet(sub, rosterList[slideRi], slideRi);
      return `<div class="fr-sheet-page">
        ${sheetSectionsHtml(sub, 'pre')}${sheetRosterHtml(sub)}${sheetSectionsHtml(sub, 'post')}${oosWarningHtml(sub)}${config.entryLog && window.EntryLog ? window.EntryLog.warningHtml(sub) : ''}${sheetSignHtml(sub)}
      </div>`;
    }

    function compactPageCss() {
      return '@media print{ @page{ size:A4 portrait; margin:8mm; } }';
    }

    function withPrintTitle(name, fn) {
      const previousTitle = document.title;
      document.title = name;
      try { fn(); } finally { document.title = previousTitle; }
    }

    function printSheets(list, filename) {
      if (!list.length) { toast('Nothing to print — no submissions match these filters.'); return; }
      const sheetsHtml = list.map(buildSheet).join('');
      const extraCss = (hasRoster && rosterList.some(r => r.slides) ? slideFooterCss() : '')
        + (config.printCompact ? compactPageCss() : '');
      const compactClass = config.printCompact ? ' fr-sheet-compact' : '';

      // Capture doc-header HTML and styles for the popup window
      const docHeaderHtml = (() => {
        if (!window.DocHeader) return '';
        const h = window.DocHeader.current(config.recordKey);
        if (!h) return '';
        return window.DocHeader.blockHtml(h, null, null, '../assets/abagold-logo.png');
      })();
      const docHeaderStyles = (() => {
        const s = document.getElementById('dh-styles');
        return s ? s.textContent : '';
      })();

      // iOS PWA (saved to home screen) blocks both window.open and window.print.
      // Detect standalone mode and show instructions to open in Safari instead.
      if (window.navigator.standalone === true && !window.__pdfOnly) {
        const ov = document.createElement('div');
        ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.7);z-index:99999;display:flex;align-items:center;justify-content:center;padding:20px;box-sizing:border-box;';
        ov.innerHTML = `<div style="background:#fff;border-radius:14px;padding:24px;max-width:340px;width:100%;font-family:system-ui,sans-serif;text-align:center;">
          <div style="font-size:32px;margin-bottom:8px;">📄</div>
          <div style="font-weight:800;font-size:17px;margin-bottom:8px;">Open in Safari to print</div>
          <div style="font-size:14px;color:#555;line-height:1.6;margin-bottom:20px;">
            Tap the <strong>Share</strong> button <span style="font-size:18px;">⎋</span> at the bottom of the screen,<br>
            then tap <strong>"Open in Safari"</strong>.<br><br>
            From Safari you can tap PDF and save as a PDF file.
          </div>
          <button onclick="this.closest('div').parentNode.remove()" style="background:#1d4ed8;color:#fff;border:none;padding:12px 28px;border-radius:8px;font-weight:700;font-size:15px;cursor:pointer;width:100%;">Got it</button>
        </div>`;
        document.body.appendChild(ov);
        return;
      }

      // Open a dedicated print window — works on all devices including phones.
      // On Android Chrome this triggers the native PDF/print dialog.
      // On iOS Safari the user taps Share → Print or Save to PDF from the new page.
      const pw = (window.__pdfOnly && window.__pdfSameTab) ? window.__pdfSameTab() : window.open('', '_blank', 'width=900,height=700');
      if (!pw && window.__pdfOnly && !window.__pdfTapped && window.__pdfTapPrompt) {
        // blocked without a tap (iPhone): ask for one tap, then try again as a real user gesture
        window.__pdfTapped = true;
        window.__pdfTapPrompt(() => { printSheets(list, filename); });
        return;
      }
      if (!pw) {
        // Popup blocked — fall back to in-page print (desktop only)
        el('fr_printSheet').innerHTML = sheetsHtml;
        document.body.classList.add('fr-printing');
        const sheetEl = el('fr_printSheet');
        if (config.printCompact) sheetEl.classList.add('fr-sheet-compact');
        let pageStyle = null, compactStyle = null;
        if (hasRoster && rosterList.some(r => r.slides)) { pageStyle = document.createElement('style'); pageStyle.textContent = slideFooterCss(); document.head.appendChild(pageStyle); }
        if (config.printCompact) { compactStyle = document.createElement('style'); compactStyle.textContent = compactPageCss(); document.head.appendChild(compactStyle); }
        try { withPrintTitle(filename, () => window.print()); }
        finally { document.body.classList.remove('fr-printing'); if (pageStyle) pageStyle.remove(); if (compactStyle) compactStyle.remove(); if (config.printCompact) sheetEl.classList.remove('fr-sheet-compact'); }
        return;
      }

      pw.document.write(`<!doctype html><html><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${filename.replace(/</g,'&lt;')}</title>
<style>
*{box-sizing:border-box;}
body{margin:0;padding:0;background:#fff;}
${STYLE}
/* In the print window the sheet is always visible — no .fr-printing toggle needed */
.fr-sheet{display:block !important;}
@media screen{
  body{padding:12px;}
  .fr-print-bar{
    position:sticky;top:0;z-index:999;
    display:flex;align-items:center;gap:10px;flex-wrap:wrap;
    background:#1a2026;color:#fff;padding:10px 14px;margin:-12px -12px 14px;
    font-family:'Segoe UI',system-ui,sans-serif;font-size:14px;
  }
  .fr-print-bar button{
    padding:7px 18px;font-size:14px;font-weight:600;cursor:pointer;border:none;border-radius:4px;
    background:#2f7a52;color:#fff;
  }
  .fr-print-bar button:hover{background:#246040;}
  .fr-print-bar .fr-pb-hint{font-size:12px;color:#aab;margin-left:4px;}
  .fr-print-bar button+button{margin-left:4px;}
  #fr-img-btn{background:#0f766e;}
  #fr-img-btn:hover{background:#0d6460;}
  #fr-img-btn:disabled{opacity:.6;cursor:wait;}
}
@media print{
  .fr-print-bar{display:none !important;}
}
${docHeaderStyles || ''}
${extraCss}
</style>
</head><body>
<div class="fr-print-bar">
  <button onclick="try{if(window.parent!==window)window.parent.document.title=document.title;}catch(e){}window.print()">⬇ Save / Print PDF</button>
  <button id="fr-img-btn" onclick="saveAsImage('fr-img-btn','${filename}')">📷 Save as Image</button>
  <span class="fr-pb-hint">iOS: tap Share → Print or Save to PDF</span>
</div>
${docHeaderHtml ? `<div style="margin-bottom:6px;">${docHeaderHtml}</div>` : ''}
<div class="fr-sheet${compactClass}">${sheetsHtml}</div>
<script>
function saveAsImage(btnId,filename){
  var btn=document.getElementById(btnId);
  if(btn){btn.disabled=true;btn.textContent='Capturing…';}
  var target=document.querySelector('.fr-sheet')||document.body;
  var scr=document.createElement('script');
  scr.src='https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js';
  scr.onload=function(){
    html2canvas(target,{scale:2,useCORS:true,backgroundColor:'#fff'}).then(function(canvas){
      canvas.toBlob(function(blob){
        var file=new File([blob],filename+'.png',{type:'image/png'});
        if(navigator.canShare&&navigator.canShare({files:[file]})){
          navigator.share({files:[file],title:filename}).catch(function(){fallbackDl(canvas,filename);});
        } else { fallbackDl(canvas,filename); }
        if(btn){btn.disabled=false;btn.textContent='📷 Save as Image';}
      },'image/png');
    }).catch(function(){
      if(btn){btn.disabled=false;btn.textContent='📷 Save as Image';}
      alert('Could not capture image. Use the PDF button instead.');
    });
  };
  scr.onerror=function(){
    if(btn){btn.disabled=false;btn.textContent='📷 Save as Image';}
    alert('Image library failed to load. Check your connection.');
  };
  document.head.appendChild(scr);
}
function fallbackDl(canvas,filename){
  var a=document.createElement('a');
  a.href=canvas.toDataURL('image/png');
  a.download=filename+'.png';
  a.click();
}
<\/script>
</body></html>`);
      pw.document.close();
      pw.focus();
      // Auto-print removed — user taps the green button in the popup tab.
      // pw.print() was triggering a second "auto print blocked" dialog on mobile.
    }


    // ── Daily verification log + monthly PDF ──────────────────────────────────────────────
    const dailyLog = isDailyLog(config);
    const logWhen = (s) => s.submittedAt || s.createdAt || 0;
    const logDayOf = (s) => facilityDayOf(logWhen(s));
    const logMs = (s) => +new Date(logWhen(s)) || 0;
    const jobLog = isJobLog(config);
    const jobOf = (s) => String((s.values || {})[config.batchField || 'jobNo'] || '').trim();

    // One row per submission with its field values. o.pick adds a tick box on rows still awaiting
    // verification; o.showDate adds the date (monthly log); o.topRows sits above the column
    // headings inside thead, so it repeats on every printed page.
    // Job-grouped records (o.omit drops the job-constant columns shown in the group heading) also
    // get one line per roster row (steam) and a Movements column.
    function dayLogTableHtml(list, o) {
      o = o || {};
      const filled = v => String(v == null ? '' : v).trim() !== '';
      const cols = allFields(config).filter(f => f && f.key && !f.hidden && !f.movement && f.type !== 'heading' && f.type !== 'note'
        && (!o.omit || o.omit.indexOf(f.key) === -1)
        && (!f.legacy || list.some(s => filled((s.values || {})[f.key]))));
      const moves = jobLog ? allFields(config).filter(f => f && f.movement) : [];
      const rdef = jobLog && config.roster ? config.roster : null;
      const rcols = rdef ? (rdef.columns || []).filter(c => !c.legacy && (!c.hidden || c.key === rdef.titleFrom || c.key === rdef.titleDate)) : [];
      const cell = v => {
        if (Array.isArray(v)) v = v.join(', ');
        else if (v && typeof v === 'object') v = v.value != null ? v.value : (v.label != null ? v.label : '');
        return (v === '' || v == null) ? '—' : v;
      };
      let html = `<table class="fr-table"><thead>${o.topRows || ''}<tr>${o.pick ? '<th></th>' : ''}${o.showDate ? '<th>Date</th>' : ''}<th>Time</th><th>Completed by</th>${cols.map(f => `<th>${esc(f.label || f.key)}</th>`).join('')}${rcols.map(c => `<th>${esc(c.label || c.key)}${c.unit ? ` (${esc(c.unit)})` : ''}</th>`).join('')}${moves.length ? '<th>Movements</th>' : ''}<th>Verified</th></tr></thead><tbody>`;
      list.slice().sort((a, b) => logMs(a) - logMs(b)).forEach(sub => {
        const vf = sub.verification || null;
        const vals = sub.values || {};
        const rrows = rdef ? (sub.roster || []) : [];
        const rs = rrows.length > 1 ? ` rowspan="${rrows.length}"` : '';
        html += `<tr>`;
        if (o.pick) html += `<td${rs}>${vf ? '' : `<input type="checkbox" class="fr-verify-pick" value="${esc(sub.id)}" aria-label="Verify this entry">`}</td>`;
        if (o.showDate) html += `<td${rs} style="white-space:nowrap;">${esc(logDayOf(sub))}</td>`;
        html += `<td${rs} style="white-space:nowrap;">${esc(facilityTimeOf(logWhen(sub)))}</td>`;
        html += `<td${rs}>${esc(subCompletedBy(sub) || '—')}</td>`;
        cols.forEach(f => {
          html += `<td${rs} class="${f.type === 'textarea' ? 'fr-daylog-text' : ''}">${esc(cell(vals[f.key]))}</td>`;
        });
        rcols.forEach(c => { html += `<td>${esc(cell((rrows[0] || {})[c.key]))}</td>`; });
        if (moves.length) {
          const done = moves.filter(f => /^(y|yes|true)$/i.test(String(vals[f.key] == null ? '' : vals[f.key]).trim()))
            .map(f => esc((f.movement && f.movement.done) || f.label || f.key));
          html += `<td${rs}>${done.length ? done.join('<br>') : '—'}</td>`;
        }
        html += `<td${rs}>${vf ? `✓ ${esc(vf.verifiedBy || '')}${vf.verifiedDate ? `<br><span class="fr-muted" style="font-size:10px;">${esc(vf.verifiedDate)}</span>` : ''}` : '<span class="fr-muted">Awaiting</span>'}</td>`;
        html += `</tr>`;
        rrows.slice(1).forEach(r => { html += `<tr>${rcols.map(c => `<td>${esc(cell(r[c.key]))}</td>`).join('')}</tr>`; });
      });
      return html + `</tbody></table>`;
    }

    // Every submission of one calendar month (facility time), oldest first. The current month
    // runs from the 1st to today; ym ('YYYY-MM') picks an earlier month, printed in full.
    function printMonthlyLog(ym) {
      const today = facilityDayOf(Date.now());
      if (!/^\d{4}-\d{2}$/.test(ym || '')) ym = today.slice(0, 7);
      const list = submissions.filter(s => isSubmitted(s) && logDayOf(s).slice(0, 7) === ym && logDayOf(s) <= today);
      if (!list.length) {
        toast(`No submissions in ${monthLabel(ym)} to print.`);
        if (window.__pdfOnly && window.__pdfFail) window.__pdfFail(`No submissions in ${monthLabel(ym)} to print.`);
        return;
      }
      const sheetEl = el('fr_printSheet');
      if (!sheetEl) return;
      const heading = `${config.title} — ${monthLabel(ym)}`;
      const h = window.DocHeader ? window.DocHeader.current(config.recordKey) : null;
      const lastDay = list.reduce((d, s) => (logDayOf(s) > d ? logDayOf(s) : d), '');
      const topRows = (h ? `<tr class="fr-monthlog-dh"><td colspan="99">${window.DocHeader.blockHtml(h, null, null, '../assets/abagold-logo.png')}</td></tr>` : '')
        + `<tr><th colspan="99" class="fr-monthlog-title">${esc(heading)}<small>Monthly log · ${list.length} ${list.length === 1 ? 'submission' : 'submissions'} · ${esc(longDayLabel(ym + '-01'))} to ${esc(longDayLabel(ym === today.slice(0, 7) ? today : lastDay))}</small></th></tr>`;
      sheetEl.innerHTML = dayLogTableHtml(list, { showDate: true, topRows });
      const pageStyle = document.createElement('style');
      pageStyle.textContent = '@media print{ @page{ size:A4 landscape; margin:10mm; } body.fr-printing #dh-print-header{ display:none !important; } }';
      document.head.appendChild(pageStyle);
      document.body.classList.add('fr-printing');
      try { withPrintTitle(safeKey(config.title) + '_' + ym, () => window.print()); }
      finally {
        document.body.classList.remove('fr-printing');
        pageStyle.remove();
        sheetEl.innerHTML = '';
      }
    }

    function printPdf() {
      // job-grouped records (drying process) keep their normal printing; only verification changes
      if (dailyLog && !jobLog) return printMonthlyLog();
      printSheets(filtered(),
        safeKey(config.title) + '_' + new Date().toISOString().slice(0, 10));
    }

    function printSubmission(id) {
      const sub = submissions.find(s => s.id === id);
      if (!sub) return;
      // daily-log records: an entry's PDF is the monthly log of the month it was submitted in
      // (job-grouped records keep the single-entry sheet on the row's own PDF button)
      if (dailyLog && !jobLog) return printMonthlyLog(logDayOf(sub).slice(0, 7));
      const jobNo = safeKey(String((config.batchField && sub.values && sub.values[config.batchField]) || ''));
      const tsSource = sub.submittedAt || sub.createdAt;
      const submitTs = tsSource
        ? (() => {
            const d = new Date(tsSource);
            const date = d.toISOString().slice(0, 10);
            const hh = String(d.getUTCHours()).padStart(2, '0');
            const mm = String(d.getUTCMinutes()).padStart(2, '0');
            return date + '_' + hh + '-' + mm;
          })()
        : (dateOf(sub.values) || new Date().toISOString().slice(0, 10));
      const parts = [safeKey(config.docCode), jobNo, submitTs].filter(Boolean);
      printSheets([sub], parts.join('_'));
    }


    let refreshVerification = () => {};
    if (showVerification) {
      let verifyGate = { allowed: true, signedIn: true, roles: [], rolesLabel: '' };

      async function loadVerifyGate() {
        try { verifyGate = await window.SignOffBlock.verifyGate(config.recordKey); }
        catch (e) { verifyGate = { allowed: true, signedIn: true, roles: [], rolesLabel: '' }; }
        applyVerifyGate();
      }

      function applyVerifyGate() {
        const btn = el('fr_saveVerificationBtn');
        if (btn) {
          btn.disabled = !verifyGate.allowed;
          btn.title = verifyGate.allowed ? '' : window.SignOffBlock.gateMessage(verifyGate);
        }
        const line = el('fr_verifyGate');
        if (!line) return;
        if (verifyGate.allowed) { line.style.display = 'none'; line.innerHTML = ''; return; }
        line.style.display = '';
        line.textContent = window.SignOffBlock.gateMessage(verifyGate) + ' ';
        if (!verifyGate.signedIn && window.LoginUI && window.LoginUI.showLoginModal) {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'fr-btn fr-btn-flat fr-btn-sm';
          b.textContent = 'Sign in';
          b.addEventListener('click', () => window.LoginUI.showLoginModal());
          line.appendChild(b);
        }
      }

      function pendingForVerification() {
        return submissions.filter(s => isSubmitted(s) && !s.verification);
      }

      // Daily-log records: the verifier reviews whole calendar days. Today is always shown with
      // every submission made so far (verified ones included, for context); earlier days appear
      // while they still hold entries awaiting verification. One sign-off covers every ticked entry.
      function renderDailyVerifySelect(target) {
        const today = facilityDayOf(Date.now());
        const byDay = {};
        submissions.filter(isSubmitted).forEach(s => { const d = logDayOf(s) || ''; (byDay[d] || (byDay[d] = [])).push(s); });
        const dayPending = d => (byDay[d] || []).filter(s => !s.verification).length;
        const days = Object.keys(byDay).filter(d => d === today || dayPending(d) > 0);
        if (days.indexOf(today) === -1) days.push(today);
        days.sort().reverse();
        let groups = days.map(d => ({ label: longDayLabel(d) + (d === today ? ' (today)' : ''), list: byDay[d] || [] }));
        let omit = null;
        if (jobLog) {
          // one block per job number that still has an entry awaiting verification, showing every
          // entry of that job (verified ones included, for context); most recently active job first
          const byJob = {};
          submissions.filter(isSubmitted).forEach(s => { const j = jobOf(s); (byJob[j] || (byJob[j] = [])).push(s); });
          const lastMs = j => byJob[j].reduce((m, s) => Math.max(m, logMs(s)), 0);
          const infoSec = (config.sections || []).find(sec => sec.title === (config.jobInfoGroup || 'Job info')) || {};
          omit = (infoSec.fields || []).map(f => f.key);
          const sumKeys = [].concat(infoSec.summaryField || []).filter(k => k !== (config.batchField || 'jobNo'));
          groups = Object.keys(byJob).filter(j => byJob[j].some(s => !s.verification))
            .sort((a, b) => lastMs(b) - lastMs(a))
            .map(j => {
              const extra = sumKeys.map(k => byJob[j].map(s => String((s.values || {})[k] || '').trim()).filter(Boolean).pop()).filter(Boolean);
              return { label: (j ? 'Job ' + j : '(no job number)') + (extra.length ? ' · ' + extra.join(' · ') : ''), list: byJob[j] };
            });
          if (!groups.length) {
            target.innerHTML = `<div class="fr-history-item fr-muted">No submitted entries are waiting to be verified.</div>`;
            return;
          }
        }
        const unit = n => jobLog ? (n === 1 ? 'entry' : 'entries') : (n === 1 ? 'submission' : 'submissions');
        const totalPending = groups.reduce((n, g) => n + g.list.filter(s => !s.verification).length, 0);
        let html = totalPending ? `<div class="fr-history-item"><label style="font-weight:700;">
            <input type="checkbox" id="fr_verifyAll"> Select all (${totalPending})</label></div>` : '';
        groups.forEach(g => {
          const list = g.list, n = list.length, p = list.filter(s => !s.verification).length;
          html += `<div class="fr-daylog-day">
            <div class="fr-daylog-head">
              <label>${p ? '<input type="checkbox" class="fr-verify-day">' : ''}${esc(g.label)}</label>
              <span class="fr-muted">${n} ${unit(n)} · ${p ? p + ' awaiting verification' : (n ? 'all verified' : 'nothing submitted yet')}</span>
            </div>
            ${n ? `<div class="fr-daylog-table">${dayLogTableHtml(list, { pick: true, omit, showDate: jobLog })}</div>` : ''}
          </div>`;
        });
        target.innerHTML = html;
        const picks = root => Array.prototype.slice.call(root.querySelectorAll('.fr-verify-pick'));
        const sync = () => {
          target.querySelectorAll('.fr-daylog-day').forEach(block => {
            const box = block.querySelector('.fr-verify-day');
            if (box) box.checked = picks(block).every(cb => cb.checked);
          });
          const all = el('fr_verifyAll');
          if (all) all.checked = picks(target).length > 0 && picks(target).every(cb => cb.checked);
        };
        target.addEventListener('change', ev => {
          const t = ev.target;
          if (t.id === 'fr_verifyAll') picks(target).forEach(cb => { cb.checked = t.checked; });
          else if (t.classList.contains('fr-verify-day')) picks(t.closest('.fr-daylog-day')).forEach(cb => { cb.checked = t.checked; });
          sync();
        });
      }

      function renderVerifySelect() {
        const target = el('fr_verifySelect');
        if (!target) return;
        if (dailyLog) {
          // fresh node each render so the delegated change listener is not attached twice
          const fresh = target.cloneNode(false);
          target.parentNode.replaceChild(fresh, target);
          return renderDailyVerifySelect(fresh);
        }
        const pending = pendingForVerification();
        if (!pending.length) {
          target.innerHTML = `<div class="fr-history-item fr-muted">No submitted entries are waiting to be verified.</div>`;
          return;
        }
        target.innerHTML = `<div class="fr-history-item"><label style="font-weight:700;">
            <input type="checkbox" id="fr_verifyAll"> Select all (${pending.length})</label></div>` +
          pending.map(s => `<div class="fr-history-item"><label>
            <input type="checkbox" class="fr-verify-pick" value="${esc(s.id)}">
            ${esc(dateOf(s.values) || '(no date)')}</label></div>`).join('');
        el('fr_verifyAll').addEventListener('change', ev => {
          target.querySelectorAll('.fr-verify-pick').forEach(cb => { cb.checked = ev.target.checked; });
        });
      }

      async function renderVerificationHistory() {
        const hist = await window.SignOffBlock.getVerificationHistory(config.recordKey);
        renderVerifySelect();
        const notice = el('fr_verifyNotice');
        const pendingCount = pendingForVerification().length;
        if (pendingCount) {
          notice.innerHTML = `${pendingCount} submitted ${pendingCount === 1 ? 'entry is' : 'entries are'} awaiting verification.`;
          notice.classList.add('show');
        } else {
          notice.innerHTML = '';
          notice.classList.remove('show');
        }
        applyVerifyGate();
        const target = el('fr_verificationHistory');
        if (!hist.length) { target.innerHTML = `<div class="fr-history-item fr-muted">No verification logged yet.</div>`; return; }
        target.innerHTML = hist.slice().reverse().map(v => `
          <div class="fr-history-item"><span>${window.SignOffBlock.historyLine(v)}</span></div>`).join('');
      }

      el('fr_saveVerificationBtn').addEventListener('click', async () => {
        verifyGate = await window.SignOffBlock.verifyGate(config.recordKey);
        applyVerifyGate();
        if (!verifyGate.allowed) { toast(window.SignOffBlock.gateMessage(verifyGate)); return; }

        const values = window.SignOffBlock.readVerifyInputs('fr_verified');
        if (!window.SignOffBlock.validateVerifyInputs(values)) { toast('Verified by, title, date and signature are all required.'); return; }

        const picked = [...document.querySelectorAll('.fr-verify-pick:checked')].map(cb => cb.value);
        if (pendingForVerification().length && !picked.length) { toast('Tick at least one entry to verify.'); return; }

        const record = await window.SignOffBlock.logVerification({ recordKey: config.recordKey, values, picked });

        if (picked.length) {
          const set = new Set(picked);
          submissions.forEach(s => { if (set.has(s.id)) s.verification = record; });

          if (!await persist()) { toast('Verification could not be saved — please retry.'); return; }
          renderTable();
        }
        toast(picked.length ? `Verification logged for ${picked.length} ${picked.length === 1 ? 'entry' : 'entries'}.` : 'Verification logged.');
        window.SignOffBlock.clearVerifyInputs('fr_verified');
        renderVerificationHistory();
      });
      refreshVerification = renderVerificationHistory;
      loadVerifyGate();
      if (typeof document !== 'undefined') {
        document.addEventListener('authSuccess', () => { loadVerifyGate(); });
      }
    }

    el('fr_cancelBtn').addEventListener('click', onClearClick);
    el('fr_saveBtn').addEventListener('click', () => saveForm(false));
    if (el('fr_ncBtn')) {
      const ncNote = () => { const n = el('fr_ncBtn_note'); if (n) n.textContent = pendingNc.length ? 'NC raised: ' + pendingNc.join(', ') + ' — linked when this record is saved.' : ''; };
      el('fr_ncBtn').addEventListener('click', async () => {
        const jobEl = el('fr_f_' + (config.batchField || 'jobNo'));
        const existing = editingId ? submissions.find(s => s.id === editingId) : null;
        const r = await window.NcRaise.open({ recordRef: config.docCode, jobNumber: jobEl ? jobEl.value.trim() : '', submissionId: existing ? existing.id : '' });
        if (!r || !r.nc) return;
        if (existing) {
          // already saved: stamp it now (also for a submitted record -- the link is not a change to its data)
          existing.nc_refs = (existing.nc_refs || []).concat(r.nc.ncRef);
          const ok = await persist();
          toast(ok ? r.nc.ncRef + ' raised and linked to this record.' : r.nc.ncRef + ' raised, but it could not be linked to the record — note it on the form.');
          if (ok && isSubmitted(existing)) openForm(existing.id);
          else if (ok) { pendingNc.push(r.nc.ncRef); ncNote(); }
        } else {
          pendingNc.push(r.nc.ncRef); ncHandled.add('__manual'); ncNote();
          toast(r.nc.ncRef + ' raised — it will be linked when you save.');
        }
      });
    }
    if (window.NcRaise && config.ncThresholds) window.NcRaise.wireInline(el('fr_modalSections'), liveThresholds(), f => 'fr_f_' + f);
    if (window.SpecGate) window.SpecGate.wire(el('fr_modalSections'), specMap);
    el('fr_submitBtn').addEventListener('click', () => saveForm(true));
    el('fr_exportJsonBtn')?.addEventListener('click', exportJson);
    el('fr_printBtn')?.addEventListener('click', printPdf);
    const instrToggle = el('fr_instrToggle');
    if (instrToggle) {
      instrToggle.addEventListener('click', () => {
        const panel = instrToggle.closest('.fr-instr-panel');
        const open = panel.classList.toggle('fr-open');
        instrToggle.textContent = open ? 'Hide' : 'Show';
      });
    }
    ['filterFrom', 'filterTo', 'filterSearch'].forEach(suffix => {
      el(`fr_${suffix}`).addEventListener('input', renderTable);
    });


    openForm(null);





    if (window.storage && window.storage.whenReady) await window.storage.whenReady();
    await mountDocHeader(config);
    renderDocBadge();
    // Lazy-load submissions: only fetch on init when a deep link needs them.
    // Otherwise load is deferred until the user clicks "View entries", avoiding
    // a full formrecord fetch on every page open (major network transfer saving).
    const _deepLinkId = (location.hash || '').replace(/^#/, '').trim() || new URLSearchParams(location.search).get('entry') || '';
    if (_deepLinkId || config.entryLog || config.boxInspection) {
      await load();
      renderTable();
    } else {
      // Expose lazy loader on the table element so the reveal handler (outside this closure) can call it.
      const _tableWrap = el('fr_table');
      if (_tableWrap) _tableWrap._lazyLoad = async () => { await load(); renderTable(); };
    }
    refreshVerification();
    loadReferencedIn(config);
    if (config.recordKey) checkCertRevisionBanner(config.recordKey);
    // REC 7.4.5: the roster fills itself with the closed boxes awaiting inspection.
    if (config.boxInspection && window.BoxInspection) { await window.BoxInspection.refresh(); if (!editingId) openForm(null); }

    // Deep link from Batch Traceability etc.: #<submissionId> opens that entry
    // (read-only if already submitted) rather than a blank new-entry form.
    openFromHash();
    window.addEventListener('hashchange', openFromHash);
    function openFromHash() {
      let id = (location.hash || '').replace(/^#/, '');
      try { id = decodeURIComponent(id); } catch (e) { /* keep raw */ }
      id = id.trim();
      // ?entry=<id> (Submissions Log View/PDF links) works the same as #<id>; ?print=1 then prints it
      const qs = new URLSearchParams(location.search);
      const fromQuery = !id && !!qs.get('entry');
      if (fromQuery) id = qs.get('entry').trim();
      if (!id) return;
      if (!submissions.some(s => s.id === id)) {
        toast('That entry has not reached this device yet.');
        if (window.__pdfOnly && window.__pdfFail) window.__pdfFail('That entry could not be loaded. Check your connection and access key, then try again.');
        return;
      }
      // printonly=1 (Awaiting Verification "View PDF"): print straight from the loaded entry without
      // opening the editable form. A white cover hides the page (print output is built separately).
      const printOnly = fromQuery && qs.get('print') === '1' && qs.get('printonly') === '1';
      if (printOnly) window.__pdfOnly = true;
      if (printOnly && !document.getElementById('pdfCover')) {
        const st = document.createElement('style');
        st.textContent = '@media print{#pdfCover{display:none!important}}';
        document.head.appendChild(st);
        const cover = document.createElement('div');
        cover.id = 'pdfCover';
        cover.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#fff;display:flex;align-items:center;justify-content:center;font:600 15px "Segoe UI",system-ui,sans-serif;color:#1d2b38;';
        // blank cover: nothing to read, just the print dialog
        document.body.appendChild(cover);
        window.addEventListener('afterprint', () => {
          try {
            const q = new URLSearchParams(location.search);
            if (q.get('closeAfter') === '1') {
              const _t = window.opener || (window.parent !== window ? window.parent : null);
              if (_t) _t.postMessage({ pdfReady: 1 }, location.origin);
            }
            window.close();
          } catch (e) { /* ignore */ }
        });
      }
      if (!printOnly) {
        openForm(id);
        const panel = el('fr_modalSections');
        if (panel && panel.scrollIntoView) panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      if (fromQuery && qs.get('print') === '1' && !openFromHash.printed) {
        openFromHash.printed = true;
        setTimeout(() => printSubmission(id), 400);
      }
    }
  }


  async function loadReferencedIn(config) {
    if (!config.docCode) return;
    if (window.PermissionRules && !window.PermissionRules.can('viewDocuments')) return;
    const recordKey = (config.docCode || '').replace(/\s+/g, '-').toUpperCase();
    const API_BASE = window.FACILITY_API_BASE || 'https://processing-department-api.onrender.com';
    const apiKey = (() => { try { return localStorage.getItem('facility_api_key') || ''; } catch { return ''; } })();
    try {
      const h = {};
      if (apiKey) h.Authorization = 'Bearer ' + apiKey;
      const res = await fetch(API_BASE + '/api/refs/by-target?type=record&key=' + encodeURIComponent(recordKey), { headers: h });
      if (!res.ok) return;
      const refs = await res.json();
      if (!Array.isArray(refs) || !refs.length) return;
      const panel = document.createElement('section');
      panel.className = 'ref-panel';
      panel.innerHTML = '<h3 class="ref-panel__title">Referenced in</h3>'
        + '<ul class="ref-panel__list">'
        + refs.map(r => {
            const href = '../sops/' + encodeURIComponent(r.sourceKey) + '.html';
            const title = r.sourceTitle || r.sourceKey;
            const ctx = r.contextText ? '<span class="ref-panel__ctx">' + String(r.contextText).replace(/</g, '&lt;') + '</span>' : '';
            return '<li><a href="' + href + '" class="ref-panel__link">' + String(title).replace(/</g, '&lt;') + '</a>' + ctx + '</li>';
          }).join('')
        + '</ul>';
      const header = document.querySelector('.fr-header');
      if (header && header.parentNode) header.parentNode.insertBefore(panel, header.nextSibling);
      else (config.mount instanceof Element ? config.mount : document.querySelector(config.mount || '#frRoot'))
            ?.prepend(panel);
    } catch (e) { /* non-fatal */ }
  }

  async function mountDocHeader(config) {
    if (!window.DocHeader) return null;
    try {
      return await window.DocHeader.mountPrintHeader({
        recordKey: config.recordKey,
        defaults: {
          document: config.title,
          docNumber: config.docCode
          // revisionDate and revisionStart come from MasterIndexData via doc-header.js
        }
      });
    } catch (e) { console.error('title block unavailable', e); return null; }
  }


  if (!window.__revealToggleWired) {
    window.__revealToggleWired = true;
    document.addEventListener('click', function (ev) {
      var btn = ev.target && ev.target.closest ? ev.target.closest('[data-reveal]') : null;
      if (!btn) return;
      var target = document.getElementById(btn.getAttribute('data-reveal'));
      if (!target) return;
      ev.preventDefault();
      var open = target.classList.toggle('ml-open');
      target.classList.toggle('fr-open', open);
      btn.textContent = (open ? 'Hide ' : 'View ') + btn.getAttribute('data-label');
      // Lazy-load the submissions list the first time "View entries" is opened.
      if (open && btn.getAttribute('data-reveal') === 'fr_submissionsBody') {
        var wrap = document.getElementById('fr_table');
        if (wrap && !wrap._listLoaded && wrap._lazyLoad) {
          wrap._listLoaded = true;
          wrap.innerHTML = '<div class="fr-empty">Loading…</div>';
          wrap._lazyLoad();
        }
      }
    });
  }

  // Cert-revision banner: shown when a pending CertRecordReview exists for this record.
  async function checkCertRevisionBanner(recordKey) {
    try {
      var apiBase = (window._apiBase || 'https://processing-department-api.onrender.com').replace(/\/$/, '');
      var res = await fetch(apiBase + '/api/cert-revisions/pending-for-record/' + encodeURIComponent(recordKey));
      if (!res.ok) return;
      var pending = await res.json();
      if (!pending || !pending.length) return;

      var banner = document.createElement('div');
      banner.className = 'fr-cert-review-banner';
      banner.innerHTML =
        '<div class="fr-cert-review-banner__icon">⚠️</div>' +
        '<div class="fr-cert-review-banner__body">' +
          '<strong>Certification update — review required</strong>' +
          '<p>This form\'s standard(s) have been updated. A QA Manager or Quality Supervisor ' +
          'must confirm it still complies before new entries are made.</p>' +
          '<ul>' + pending.map(function(r) {
            return '<li><strong>' + (r.certLabel||'') + '</strong> → v' + (r.newVersion||'') +
              ' (' + new Date(r.detectedDate).toLocaleDateString('en-ZA') + ')</li>';
          }).join('') + '</ul>' +
          '<button class="fr-cert-review-banner__btn" data-reviews=\'' + JSON.stringify(pending).replace(/'/g,'&#39;') + '\'>' +
            'Mark as reviewed' +
          '</button>' +
        '</div>';

      var container = document.querySelector('.fr-record-container') || document.querySelector('main') || document.body;
      container.insertBefore(banner, container.firstChild);

      banner.querySelector('.fr-cert-review-banner__btn').addEventListener('click', function(e) {
        var reviews = JSON.parse(e.currentTarget.dataset.reviews);
        openCertReviewDialog(reviews, banner);
      });
    } catch(err) {
      console.warn('cert banner check failed:', err);
    }
  }

  function openCertReviewDialog(reviews, banner) {
    var overlay = document.createElement('div');
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.4);z-index:9999;display:flex;align-items:center;justify-content:center';

    var box = document.createElement('div');
    box.style.cssText = 'background:#fff;border-radius:8px;padding:24px;max-width:480px;width:90%;font-family:inherit;font-size:13px';
    box.innerHTML =
      '<h3 style="margin:0 0 12px;font-size:15px;color:#1d2b38">Sign off certification review</h3>' +
      '<p style="color:#5c6771;margin:0 0 14px">' + reviews.map(function(r){ return r.certLabel + ' → v' + r.newVersion; }).join(', ') + '</p>' +
      '<label style="display:block;font-size:12px;font-weight:600;margin-bottom:4px">Outcome</label>' +
      '<select id="crOutcome" style="width:100%;padding:7px;border:1px solid #d1d5db;border-radius:4px;font-size:13px;margin-bottom:10px">' +
        '<option value="reviewed-no-change">No change required — form still complies</option>' +
        '<option value="updated">Form has been updated to comply</option>' +
      '</select>' +
      '<label style="display:block;font-size:12px;font-weight:600;margin-bottom:4px">Note</label>' +
      '<textarea id="crNote" rows="2" style="width:100%;padding:7px;border:1px solid #d1d5db;border-radius:4px;font-size:13px;box-sizing:border-box;margin-bottom:10px" placeholder="Optional review note…"></textarea>' +
      '<label style="display:block;font-size:12px;font-weight:600;margin-bottom:4px">Your name *</label>' +
      '<input id="crName" style="width:100%;padding:7px;border:1px solid #d1d5db;border-radius:4px;font-size:13px;box-sizing:border-box;margin-bottom:10px" placeholder="Full name">' +
      '<label style="display:block;font-size:12px;font-weight:600;margin-bottom:4px">Passkey *</label>' +
      '<input id="crPasskey" style="width:100%;padding:7px;border:1px solid #d1d5db;border-radius:4px;font-size:13px;box-sizing:border-box;margin-bottom:16px" placeholder="Your initials-code">' +
      '<div id="crMsg" style="margin-bottom:10px"></div>' +
      '<div style="display:flex;gap:8px">' +
        '<button id="crSubmitBtn" style="padding:8px 18px;background:#1d2b38;color:#fff;border:none;border-radius:4px;cursor:pointer;font-size:13px;font-weight:600">Submit sign-off</button>' +
        '<button id="crCancelBtn" style="padding:8px 14px;background:#f3f4f6;border:none;border-radius:4px;cursor:pointer;font-size:13px">Cancel</button>' +
      '</div>';

    overlay.appendChild(box);
    document.body.appendChild(overlay);

    box.querySelector('#crCancelBtn').addEventListener('click', function() { document.body.removeChild(overlay); });

    box.querySelector('#crSubmitBtn').addEventListener('click', async function() {
      var outcome = box.querySelector('#crOutcome').value;
      var note    = box.querySelector('#crNote').value.trim();
      var name    = box.querySelector('#crName').value.trim();
      var passkey = box.querySelector('#crPasskey').value.trim();
      var msgEl   = box.querySelector('#crMsg');

      if (!name || !passkey) { msgEl.innerHTML = '<span style="color:#dc2626">Name and passkey are required.</span>'; return; }

      this.disabled = true;
      msgEl.innerHTML = '<span style="color:#6b7280">Saving…</span>';

      var apiBase = (window._apiBase || 'https://processing-department-api.onrender.com').replace(/\/$/, '');
      var ok = true;
      for (var i = 0; i < reviews.length; i++) {
        try {
          var r = await fetch(apiBase + '/api/cert-revisions/record-review/' + reviews[i].reviewId, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: outcome, reviewedBy: name, reviewNote: note || null, passkey }),
          });
          if (!r.ok) { var d = await r.json(); throw new Error(d.error || r.statusText); }
        } catch(err) { ok = false; msgEl.innerHTML = '<span style="color:#dc2626">' + err.message + '</span>'; this.disabled = false; return; }
      }
      if (ok) {
        document.body.removeChild(overlay);
        if (banner && banner.parentNode) banner.parentNode.removeChild(banner);
      }
    });
  }

  window.FormRecord = { init, checkCertRevisionBanner };
})();
