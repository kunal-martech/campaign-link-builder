# Product notes

Short notes on why this exists and what was left out. No user research has been done yet; the points below come from hands-on agency work with GA4 and campaign tagging, and are assumptions to test.

## Problem

Campaign links are usually tagged by hand or from a spreadsheet template, often by several people. Typical results: mixed casing (`Email` vs `email`), several spellings of one campaign, utm tags placed after a `#`, and source/medium pairs that GA4 files under an unexpected channel or under Unassigned. These errors are found weeks later in reports, when the data cannot be fixed.

Existing free builders (including Google's Campaign URL Builder) tag one link at a time and do not enforce a team convention or audit links that are already live.

## Users

- **Primary:** marketing executives and agency account managers who create many tagged links per campaign (ads, email, social, partners).
- **Secondary:** analysts who own the GA4 setup and want everyone to follow one convention.
- **Constraint:** many of them cannot install software or share client data with a third-party service. Hence a static page with no server.

## Scope decisions

| Cut | Why |
| --- | --- |
| Accounts, shared cloud conventions | Needs a backend and handling of client data. A convention can be shared today by copying the lists; a JSON export/import is the next step. |
| URL shortening | Needs a third-party API and sends data off the device. |
| Checking that landing pages load / redirects keep tags | Browsers block most cross-site requests; would need a server or proxy. |
| Full GA4 channel rules (Shopping, Cross-network, AI Assistant, Google's complete site lists) | Large, changes over time, and partly depends on campaign names and long site lists. A simplified subset covers the common pairs; the README says it is a prediction. |
| Google Ads / Meta auto-tagging (gclid, fbclid) checks | Different problem; out of scope for v1. |
| Framework, build step, npm dependencies | Zero setup for users and contributors; GitHub Pages serves the files as they are. |

## Success metrics (proposed, not yet measured)

The tool has no analytics by design, so these would be measured with willing teams or through opt-in feedback:

1. **Share of tagged sessions in GA4 "Unassigned"** for a team using the tool, before vs after (target: down).
2. **Number of distinct spellings per campaign** in a GA4 campaign report over a quarter (target: one).
3. **Audit findings on a team's live links** at first run vs one month later (target: fewer errors).
4. **Time to tag a 50-link launch** vs the team's current spreadsheet (measured in a timed session).
5. Proxy for adoption: GitHub stars, forks and issues opened.

## Known limitations

- Channel prediction is simplified (see README).
- Allowed lists are exact matches; no fuzzy suggestions yet.
- Very large pastes (tens of thousands of rows) show only the first 500 rows on screen; the CSV contains all rows.
