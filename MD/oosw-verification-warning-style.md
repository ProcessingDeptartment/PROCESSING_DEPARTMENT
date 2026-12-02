# OOSW Verification Warning Style Fix

## What changed

On the awaiting verification page, when cooked weight exceeds OOSW, the warning
was rendering as a bold red badge with a dark red background block.

Replaced with plain inline red text: the value displays in red with
`— OOSW is higher by X%` appended. No background, no bold block.

## Files changed

- `public/pages/awaiting-verification.html`

## Commit

`59098891` — fix: replace bold red OOSW block with plain red inline text on verification preview
