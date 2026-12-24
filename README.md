# Campaign Link Builder

Build and check UTM-tagged campaign links in bulk, with a naming convention your whole team follows.

**Live demo:** https://kunal-martech.github.io/campaign-link-builder/

![Campaign Link Builder showing sample results](docs/screenshot.png)

*Sample data. Runs entirely in your browser.*

## The problem

GA4 groups traffic into channels (Paid Search, Email, Paid Social and so on) using the `utm_source` and `utm_medium` on your links. Small inconsistencies cause real reporting problems:

- `Email` and `email` show up as two separate rows in GA4 reports.
- `utm_medium=cpc` with `utm_source=newsletter` does not land in Email. Neither does `utm_medium=email-blast`: GA4's Email rule only matches `email`, `e-mail`, `e_mail` or `e mail` exactly.
- A link like `page#offer?utm_source=...` puts the tags after the `#`, so they are never sent to GA4.
- `spring-sale`, `spring_sale` and `Spring Sale` split one campaign into three.

Spreadsheet templates help, but they rarely check anything. This tool builds links from a pasted table and audits links that are already live, against one shared naming convention.

## What it does

**Build links**
- Paste rows from Google Sheets, Excel or a CSV (url, source, medium, campaign, term, content). A header row is optional; common header names such as `utm_source` or `Landing page` are recognised.
- Cleans values to your convention: lowercase, spaces become `-` or `_` (your choice).
- Keeps existing query parameters and `#fragments`, and replaces any old utm tags instead of duplicating them.
- Warns when a source or medium is not on your allowed list, when a link uses `http://`, and when a source/medium pair is likely to be grouped into an unexpected GA4 channel.
- Shows the expected GA4 default channel for each link.
- Download everything as CSV.

**Audit links**
- Paste live links, one per line.
- Flags: missing `utm_source` / `utm_medium` / `utm_campaign`, duplicate or conflicting parameters, typos in parameter names (`utm_campain`, `utm-source`), wrong casing (`UTM_Source`), empty values, capital letters, spaces, broken or double encoding, tags placed after a `#`, `&amp;` copied from HTML, `http://` links, sources or mediums not on your allowed lists, and duplicate links.
- Across the whole list: the same value written with different casing (`Facebook` vs `facebook`) or spelling (`spring-sale` vs `spring_sale`).

**Naming convention**
- Separator, lowercase, allowed sources and mediums, and whether off-list values are ignored, warned about or treated as errors.
- Defaults are GA4-friendly (for example `google / cpc`, `newsletter / email`, `facebook / paid_social`).
- Saved in your browser's localStorage. Only the convention is saved, never the links you paste.

## Privacy

Everything runs in your browser. There is no server, no analytics and no external scripts or fonts; a Content-Security-Policy blocks requests to other sites. Pasted data is not stored.

## How to use

1. Open the [live demo](https://kunal-martech.github.io/campaign-link-builder/) (or open `index.html` locally).
2. Optional: open **Naming convention**, adjust the lists, and save.
3. **Build links**: paste your rows or click **Load sample**, then **Build links**. Fix anything marked Errors or Warnings, then **Download CSV**.
4. **Audit links**: paste live URLs, click **Audit links**, and work through the flagged rows.

Channel names are a best-effort prediction based on a simplified version of Google's [default channel group rules](https://support.google.com/analytics/answer/9756891). The built-in lists of search, social and video sites are a subset of Google's. Cross-network, Paid/Organic Shopping and AI Assistant are not modelled. Check GA4 for the final word.

## Command line (Node.js 18+)

No install needed beyond Node.js.

```sh
node cli.js build sample.csv -o tagged.csv
node cli.js build sample.csv --separator _ --convention convention.example.json
node cli.js audit urls.example.txt -o audit.csv
cat urls.example.txt | node cli.js audit -
node cli.js --help
```

A one-line summary is printed to stderr. Exit code is `0` when no row has errors, `1` when at least one does (handy in CI), and `2` for usage errors. `sample.csv` contains deliberate mistakes, so building it exits with `1`.

`links.js` also works as a module: `const links = require('./links.js'); links.buildLinks(rows)`.

## Tests

```sh
npm test
```

60 tests using Node's built-in test runner (no dependencies), covering parsing, normalising, building, channel prediction, auditing, CSV export and the CLI.

Measured on an Apple M1 with Node 25.9 (five runs each): parsing, building and exporting 10,000 rows took 64–95 ms; auditing 10,000 URLs took 41–121 ms (the slowest was the first, cold run).

## Files

| File | Purpose |
| --- | --- |
| `index.html`, `style.css`, `app.js` | The web page |
| `links.js` | All checking and building logic (browser and Node) |
| `cli.js` | Command-line tool |
| `test/` | Tests |
| `sample.csv` | Example data (example.com) with deliberate mistakes |
| `docs/product-notes.md` | Problem, users, scope decisions and success metrics |

## Licence

MIT. See [LICENSE](LICENSE).

Built with AI coding assistance.
