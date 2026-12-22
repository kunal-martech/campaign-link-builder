#!/usr/bin/env node
/*
 * campaign-links - command line front end for links.js (no dependencies).
 *
 *   node cli.js build input.csv [-o out.csv] [--separator _] [--convention conv.json]
 *   node cli.js audit urls.txt  [-o out.csv]
 *
 * Use "-" as the input to read stdin. CSV goes to stdout unless -o is given.
 * Exit codes: 0 ok, 1 at least one row has errors, 2 usage error.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const links = require('./links.js');

const HELP = `campaign-links - build and audit GA4 campaign (utm) links

Usage:
  campaign-links build <input.csv|-> [-o out.csv] [--separator - | _] [--convention conv.json]
  campaign-links audit <urls.txt|->  [-o out.csv]

Input:
  build   CSV/TSV with columns url, source, medium, campaign (term, content, id optional).
  audit   one URL per line, or a CSV with a "url" column.
  "-"     reads from stdin.

Options:
  -o, --output <file>     write CSV to a file (default: stdout)
  --separator <- | _>     replace spaces with this character (build only)
  --convention <file>     JSON naming convention (separator, lowercase,
                          allowedSources, allowedMediums, enforceAllowed)
  -h, --help              show this help

Exit codes: 0 ok, 1 one or more rows have errors, 2 usage error.
`;

class UsageError extends Error {}

function parseArgs(argv) {
  const opts = { command: null, input: null, output: null, separator: null, convention: null, help: false };
  const positional = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const value = () => {
      if (i + 1 >= argv.length) throw new UsageError('Option ' + a + ' needs a value.');
      return argv[++i];
    };
    if (a === '-h' || a === '--help') opts.help = true;
    else if (a === '-o' || a === '--output') opts.output = value();
    else if (a === '--separator') opts.separator = value();
    else if (a === '--convention') opts.convention = value();
    else if (a.startsWith('-') && a !== '-') throw new UsageError('Unknown option: ' + a);
    else positional.push(a);
  }
  opts.command = positional[0] || null;
  opts.input = positional[1] || null;
  if (positional.length > 2) throw new UsageError('Too many arguments.');
  return opts;
}

function readInput(file) {
  try {
    return fs.readFileSync(file === '-' ? 0 : file, 'utf8');
  } catch (e) {
    throw new UsageError('Cannot read ' + (file === '-' ? 'stdin' : file) + ': ' + e.message);
  }
}

function loadConvention(opts) {
  let conv = {};
  if (opts.convention) {
    try { conv = JSON.parse(readInput(opts.convention)); } catch (e) {
      throw new UsageError('Bad convention file: ' + e.message);
    }
  }
  if (opts.separator !== null) {
    if (opts.separator !== '-' && opts.separator !== '_') throw new UsageError('--separator must be "-" or "_".');
    conv.separator = opts.separator;
  }
  return conv;
}

function statusOf(issues) {
  if (issues.some((i) => i.severity === 'error')) return 'error';
  return issues.some((i) => i.severity === 'warning') ? 'warning' : 'ok';
}

function issueText(issues) {
  return issues.map((i) => i.severity + ': ' + i.message).join(' | ');
}

function runBuild(text, conv) {
  const table = links.parseTable(text);
  const out = links.buildLinks(table.rows, conv);
  const rows = out.results.map((r) => ({
    url: r.input.url, source: r.input.source, medium: r.input.medium, campaign: r.input.campaign,
    term: r.input.term, content: r.input.content,
    tagged_url: r.url, channel: r.channel, status: statusOf(r.issues), issues: issueText(r.issues)
  }));
  const columns = ['url', 'source', 'medium', 'campaign', 'term', 'content', 'tagged_url', 'channel', 'status', 'issues'];
  return { rows, columns, out, notes: table.errors };
}

function runAudit(text, conv) {
  // A CSV with a url header column, otherwise one URL per line.
  const hasHeader = /^\s*"?(url|base[ _-]?url|link|landing[ _-]?page)"?\s*([,;\t]|$)/i.test(text.replace(/^﻿/, ''));
  const urls = hasHeader ? links.parseTable(text).rows.map((r) => r.url || '') : text;
  const out = links.auditUrls(urls, conv);
  const rows = out.results.map((r) => ({
    url: r.url, source: r.params.utm_source, medium: r.params.utm_medium, campaign: r.params.utm_campaign,
    channel: r.channel, status: statusOf(r.issues), issues: issueText(r.issues)
  }));
  return { rows, columns: ['url', 'source', 'medium', 'campaign', 'channel', 'status', 'issues'], out, notes: [] };
}

function main(argv) {
  let opts;
  try {
    opts = parseArgs(argv);
    if (opts.help) { process.stdout.write(HELP); return 0; }
    if (opts.command !== 'build' && opts.command !== 'audit') {
      throw new UsageError(opts.command ? 'Unknown command: ' + opts.command : 'Missing command (build or audit).');
    }
    if (!opts.input) throw new UsageError('Missing input file (use - for stdin).');

    const text = readInput(opts.input);
    const res = opts.command === 'build' ? runBuild(text, loadConvention(opts)) : runAudit(text, loadConvention(opts));
    if (!res.rows.length) throw new UsageError('No rows found in the input.');
    const csv = links.toCSV(res.rows, res.columns) + '\r\n';
    if (opts.output) {
      try { fs.writeFileSync(opts.output, csv); } catch (e) { throw new UsageError('Cannot write ' + opts.output + ': ' + e.message); }
    } else process.stdout.write(csv);

    const s = res.out.summary;
    for (const n of res.notes) process.stderr.write('note: ' + n + '\n');
    for (const li of res.out.listIssues) process.stderr.write('note: ' + li.message + '\n');
    process.stderr.write(path.basename(process.argv[1] || 'campaign-links') + ' ' + opts.command + ': ' + s.total + ' rows, ' +
      s.ok + ' ok, ' + s.warnings + ' with warnings, ' + s.errors + ' with errors\n');
    return s.errors > 0 ? 1 : 0;
  } catch (e) {
    if (!(e instanceof UsageError)) throw e;
    process.stderr.write('Error: ' + e.message + '\nRun with --help for usage.\n');
    return 2;
  }
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));
module.exports = { main, parseArgs };
