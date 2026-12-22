'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const L = require('../links.js');

const ROOT = path.join(__dirname, '..');
const CLI = path.join(ROOT, 'cli.js');
const run = (args, input) => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', input });
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'clb-'));

test('cli build: sample.csv round trip writes CSV, summary and exit code 1 for error rows', () => {
  const r = run(['build', path.join(ROOT, 'sample.csv')]);
  assert.equal(r.status, 1); // sample.csv contains one row with missing fields
  const header = r.stdout.split('\r\n')[0];
  assert.equal(header, 'url,source,medium,campaign,term,content,tagged_url,channel,status,issues');
  assert.match(r.stdout, /utm_source=google&utm_medium=cpc&utm_campaign=spring-sale&utm_term=project-software&utm_content=ad-a/);
  assert.match(r.stdout, /demo\?ref=nav&utm_source=partner&utm_medium=referral&utm_campaign=partner-launch&utm_content=banner#pricing-table/);
  assert.match(r.stderr, /build: 12 rows, \d+ ok, \d+ with warnings, 1 with errors/);
});

test('cli build: -o writes a file and output matches the library', () => {
  const dir = tmp();
  const out = path.join(dir, 'out.csv');
  const r = run(['build', path.join(ROOT, 'sample.csv'), '-o', out]);
  assert.equal(r.stdout, '');
  const parsed = L.parseTable(fs.readFileSync(out, 'utf8'));
  assert.equal(parsed.rows.length, 12);
  const expected = L.buildLinks(L.parseTable(fs.readFileSync(path.join(ROOT, 'sample.csv'), 'utf8')).rows).results[0].url;
  assert.equal(parsed.rows[0].tagged_url, expected);
});

test('cli build: reads stdin and applies --separator _', () => {
  const r = run(['build', '-', '--separator', '_'], 'url,source,medium,campaign\nhttps://www.example.com/,google,cpc,Spring Sale\n');
  assert.equal(r.status, 0);
  assert.match(r.stdout, /utm_campaign=spring_sale/);
});

test('cli build: --convention file switches allowed-list enforcement to error', () => {
  const dir = tmp();
  const conv = path.join(dir, 'conv.json');
  fs.writeFileSync(conv, JSON.stringify({ allowedSources: ['google'], enforceAllowed: 'error' }));
  const r = run(['build', '-', '--convention', conv], 'url,source,medium,campaign\nhttps://www.example.com/,bing,cpc,x\n');
  assert.equal(r.status, 1);
  assert.match(r.stdout, /not on your allowed source list/);
});

test('cli audit: plain text file, one URL per line', () => {
  const dir = tmp();
  const f = path.join(dir, 'urls.txt');
  fs.writeFileSync(f, 'https://www.example.com/?utm_source=google&utm_medium=cpc&utm_campaign=c\nhttps://www.example.com/?utm_source=google\n');
  const r = run(['audit', f]);
  assert.equal(r.status, 1);
  assert.equal(r.stdout.split('\r\n')[0], 'url,source,medium,campaign,channel,status,issues');
  assert.match(r.stdout, /utm_medium is missing/);
  assert.match(r.stderr, /audit: 2 rows, 1 ok, 0 with warnings, 1 with errors/);
});

test('cli audit: CSV with a url column from stdin; clean input exits 0', () => {
  const r = run(['audit', '-'], 'url,note\nhttps://www.example.com/?utm_source=newsletter&utm_medium=email&utm_campaign=c,x\n');
  assert.equal(r.status, 0);
  assert.match(r.stdout, /,Email,ok,/);
});

test('cli: usage errors exit with code 2 and --help exits 0', () => {
  assert.equal(run([]).status, 2);
  assert.equal(run(['nope', 'x']).status, 2);
  assert.equal(run(['build']).status, 2);
  assert.equal(run(['build', '/no/such/file.csv']).status, 2);
  assert.equal(run(['build', '-', '--separator', 'x'], '').status, 2);
  assert.equal(run(['build', '-', '--bogus'], '').status, 2);
  const h = run(['--help']);
  assert.equal(h.status, 0);
  assert.match(h.stdout, /Usage:/);
});

test('cli: empty input is a usage error (exit 2)', () => {
  assert.equal(run(['build', '-'], '').status, 2);
  assert.equal(run(['audit', '-'], '\n\n').status, 2);
});
