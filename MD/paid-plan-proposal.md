# Paid Plan Proposal — Processing Department Paperless System

_Draft v1 · 2026-12-01 · Prices are USD list prices checked on this date, excluding VAT. Convert to ZAR at the current rate before presenting. All cost totals below are estimates, not quotes._

---

## 1. Summary

The system is a production food-safety records system (130+ forms, sign-offs, traceability, 5-year retention) running on free tiers. The free tiers have three limits that matter operationally:

| Free-tier limit | Effect today |
|---|---|
| Render free web service sleeps after 15 min idle | First request after idle takes ~10 s; record data will not load while the API is asleep |
| Neon free plan: capped storage, capped compute hours, short restore window | Photos stored in the DB fill it; hitting a limit suspends compute or blocks writes |
| No uptime / support guarantee on free tiers | A compliance system with no SLA or support route |

**Recommendation:** Option B below (about **$45–70/month**, roughly **R800–1,300/month** at ~R18/USD — verify the rate). It removes the cold starts, gives the database room and a longer restore window, and moves photos out of Postgres.

---

## 2. Current state (what is free today)

| Component | Today | Source |
|---|---|---|
| Static site (`facility-site`) | Render Static Site, $0, no sleep | `render.yaml` |
| API (`facility-api`) | Render `plan: free` web service, Node/Express + Prisma | `render.yaml` |
| Database | Neon Free, Postgres via Prisma | README, SYSTEM-OVERVIEW |
| Source / deploy | GitHub, auto-deploy to Render on push to `main` | CLAUDE.md |
| Photos | Stored inside Neon (decision on moving them still open) | `MD/REMINDER-photo-storage.md` |
| Compliance backup | `scripts/backup.js` → OneDrive; archive scripts → T: drive | SYSTEM-OVERVIEW §14, `MD/10_Archive-System.md` |

Database growth signal: the SQL restore dumps in the repo root grew from ~32 MB (2 Nov) to ~41 MB (6 Nov) to ~99 MB (25 Nov). Dump size is not DB size, but the trend is steep. Confirm actual DB size and compute-hours used in the Neon console before finalising.

**Discrepancy to resolve:** the repo docs say Neon free = 0.5 GB and a 6-hour restore window. Neon's current published free plan states 1 GB per project and 100 CU-hours per project, with different restore windows quoted in different docs. Check the real figures in the Neon console and update the repo docs.

---

## 3. Options

### Option A — Minimum paid (fix sleep + give the DB headroom)

| Item | Plan | Est. monthly |
|---|---|---|
| API | Render Starter (0.5 CPU, 512 MB, always on) — $7 | $7 |
| Database | Neon Launch, usage-based, scale-to-zero on | ~$5–15 |
| Photos | Unchanged for now (in DB) | — |
| **Total** | | **~$12–22** |

Risk: 512 MB RAM may be tight for `src/index.js` (~74 KB router) with Prisma and `exceljs`. Watch memory after upgrade; step up to Standard if it restarts.

### Option B — Recommended production

| Item | Plan | Est. monthly |
|---|---|---|
| API | Render Standard (1 CPU, 2 GB, always on) — $25 | $25 |
| Database | Neon Launch, scale-to-zero **off**, ~0.25–0.5 CU always on (see maths) | ~$19–39 |
| DB storage | $0.35/GB-month, e.g. 5 GB | ~$2 |
| Photos | Cloudflare R2 (now viable on a paid account): 10 GB free, then $0.015/GB-month, zero egress | ~$0–2 |
| Uptime monitoring | Free-tier monitor (e.g. UptimeRobot) | $0 |
| **Total** | | **~$46–68** |

Neon maths: Launch is $0.106 per CU-hour. 0.25 CU × 730 h = 182.5 CU-h ≈ **$19.35**. 0.5 CU always on ≈ **$38.70**. If scale-to-zero stays on and the DB is only used in shifts (say 16 h/day), 0.25 CU ≈ **$12.70**, at the cost of a short wake-up delay after idle.

### Option C — Hardened / audit-ready

| Item | Plan | Est. monthly |
|---|---|---|
| API | Render Standard or Pro ($25 / $85) | $25–85 |
| Render workspace | Pro, $25 per user per month (team access, if needed) | $25–75 |
| Database | Neon Scale, $0.222/CU-hour (0.25 CU 24/7 ≈ $40; 1 CU ≈ $162), adds uptime SLA and compliance features | ~$40–165 |
| Storage + photos | As Option B | ~$2–5 |
| **Total** | | **~$95–330** |

Only worth it if an auditor or customer requires a contractual SLA or compliance attestations. Ask the QA/compliance owner whether that is a requirement before pitching this tier.

---

## 4. What stays free (no change needed)

- **Static site** on Render: remains $0.
- **GitHub:** private repos and the auto-deploy hook work on the free plan; confirm nothing relies on paid-only features.
- **T: drive archive + OneDrive backups:** already owned, keep as the independent compliance copy. Paid hosting does not replace it.
- **Microsoft Entra ID** (planned login): covered by the existing Microsoft 365 licence per the repo notes; confirm with IT.

---

## 5. Items not costed (need input)

- **ERPNext** (nightly sync from Syspro, from 1 July 2027): hosting or licence cost is a separate proposal. Not included here.
- **Email** (`nodemailer` is a dependency): which SMTP provider is used and whether it is free-tier.
- **Rand pricing, VAT, forex card/payment method** for USD-billed services (Render, Neon, Cloudflare). Finance needs to decide the payment route.
- **Number of Render workspace users** needed (affects Option C only).

---

## 6. Migration plan (for Claude Code to execute after approval)

These are instructions, not yet done. Do them in order; each step is independently reversible.

1. **Pre-checks:** in the Neon console record current DB size, compute-hours used and branch/restore settings. Run `scripts/backup.js` and a full archive (`node scripts/archive-all.mjs --csv-all`) so a fresh off-platform copy exists.
2. **Neon:** upgrade the project to Launch in the console (billing change only — connection string and data unchanged). Set a spending notification. Decide scale-to-zero on/off per Option A vs B.
3. **Render API:** change `facility-api` in `render.yaml` from `plan: free` to the chosen plan (`starter` for A; Standard for B — note Render renamed plan IDs in Aug 2026, e.g. `0.5c-512mb`, `1c-2g`, so check the current ID in Render's docs before editing). Commit and push; confirm the Blueprint sync applies it.
4. **Verify:** hit the API after 20+ minutes idle and confirm no cold start; watch memory/restarts for 48 h.
5. **Photos (Option B):** replace in-DB photo storage with R2 per the open decision in `MD/REMINDER-photo-storage.md` (option 1, thumbnail in DB + full photo elsewhere, can point at R2 instead of T:). Needs its own spec before coding.
6. **Docs:** update `README.md`, `MD/SYSTEM-OVERVIEW.md` §13–14 and `CLAUDE.md` to remove "API sleeps on free tier" language once done.

Rollback: Render plan and Neon plan can be moved back down at any time; billing is prorated.

---

## 7. Decisions needed from management

1. Approve Option A, B or C (or "A now, B after photos are moved").
2. Who owns the billing accounts (Render, Neon, Cloudflare) and with which payment method.
3. Monthly budget cap and who receives spending alerts.
4. Whether any audit or customer requires an uptime SLA (decides if Option C is on the table).

---

## Sources

- Render pricing: https://render.com/pricing.md
- Neon plans and rates: https://neon.com/docs/introduction/limits , https://neon.com/faqs/free-plan-limits-and-quotas
- Cloudflare R2 pricing: https://developers.cloudflare.com/r2/pricing/
- Repo files read: `render.yaml`, `package.json`, `README.md`, `CLAUDE.md`, `MD/SYSTEM-OVERVIEW.md`, `MD/REMINDER-photo-storage.md`, `MD/10_Archive-System.md`
