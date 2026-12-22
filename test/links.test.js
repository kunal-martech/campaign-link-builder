'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../links.js');

const codes = (r) => r.issues.map((i) => i.code);
const has = (r, code, field) => r.issues.some((i) => i.code === code && (!field || i.field === field));
const ROW = { url: 'https://www.example.com/pricing', source: 'google', medium: 'cpc', campaign: 'spring-sale' };

// ------------------------------------------------------------ convention

test('normalizeConvention fills defaults and cleans lists', () => {
  const c = L.normalizeConvention({ separator: '*', allowedSources: ' Google, BING\nGoogle ', enforceAllowed: 'bogus' });
  assert.equal(c.separator, '-');
  assert.deepEqual(c.allowedSources, ['google', 'bing']);
  assert.equal(c.enforceAllowed, 'warn');
  assert.equal(c.lowercase, true);
  assert.deepEqual(c.allowedMediums, L.DEFAULT_CONVENTION.allowedMediums);
});

test('normalizeConvention does not mutate the defaults', () => {
  const c = L.normalizeConvention({});
  c.allowedSources.push('zzz');
  assert.ok(!L.DEFAULT_CONVENTION.allowedSources.includes('zzz'));
});

// ------------------------------------------------------------ parseTable

test('parseTable reads tab-separated text pasted from a spreadsheet', () => {
  const t = L.parseTable('url\tsource\tmedium\tcampaign\nhttps://a.com\tgoogle\tcpc\tx');
  assert.deepEqual(t.headers, ['url', 'source', 'medium', 'campaign']);
  assert.deepEqual(t.rows, [{ url: 'https://a.com', source: 'google', medium: 'cpc', campaign: 'x' }]);
});

test('parseTable reads comma and semicolon delimiters', () => {
  assert.equal(L.parseTable('url,source\nhttps://a.com,g').rows[0].source, 'g');
  assert.equal(L.parseTable('url;source\nhttps://a.com;g').rows[0].source, 'g');
});

test('parseTable handles quotes, escaped quotes, embedded delimiters and newlines', () => {
  const t = L.parseTable('url,campaign,content\n"https://a.com/?a=1,2","say ""hi""","line1\nline2"\n');
  assert.equal(t.rows.length, 1);
  assert.equal(t.rows[0].url, 'https://a.com/?a=1,2');
  assert.equal(t.rows[0].campaign, 'say "hi"');
  assert.equal(t.rows[0].content, 'line1\nline2');
});

test('parseTable strips BOM, handles CRLF and skips blank lines', () => {
  const t = L.parseTable('﻿url,source\r\n\r\nhttps://a.com,g\r\n\r\nhttps://b.com,h\r\n');
  assert.equal(t.rows.length, 2);
  assert.equal(t.headers[0], 'url');
  assert.equal(t.rows[1].url, 'https://b.com');
});

test('parseTable maps header aliases case-insensitively', () => {
  const t = L.parseTable('Landing Page,UTM_Source,utm_medium,Campaign Name,Keyword,utm_content,UTM ID\nhttps://a.com,g,cpc,c,k,ct,7');
  assert.deepEqual(t.rows[0], { url: 'https://a.com', source: 'g', medium: 'cpc', campaign: 'c', term: 'k', content: 'ct', id: '7' });
});

test('parseTable assumes column order when there is no header row', () => {
  const t = L.parseTable('https://a.com,google,cpc,spring,kw,ad1');
  assert.equal(t.rows.length, 1);
  assert.deepEqual(t.rows[0], { url: 'https://a.com', source: 'google', medium: 'cpc', campaign: 'spring', term: 'kw', content: 'ad1' });
});

test('parseTable reports an unterminated quote and handles empty input', () => {
  assert.equal(L.parseTable('url,source\n"https://a.com,g').errors.length, 1);
  assert.deepEqual(L.parseTable(''), { headers: [], rows: [], errors: [] });
});

// ------------------------------------------------------------ normalizeValue

test('normalizeValue: whitespace, case, collapse and trim with hyphen separator', () => {
  assert.equal(L.normalizeValue('  Spring   Sale  '), 'spring-sale');
  assert.equal(L.normalizeValue('a - b'), 'a-b');
  assert.equal(L.normalizeValue('--x--'), 'x');
});

test('normalizeValue: underscore separator, lowercase off, keeps non-ASCII letters', () => {
  assert.equal(L.normalizeValue('Spring  Sale', { separator: '_' }), 'spring_sale');
  assert.equal(L.normalizeValue('Spring Sale', { lowercase: false }), 'Spring-Sale');
  assert.equal(L.normalizeValue('Café Düsseldorf'), 'café-düsseldorf');
  assert.equal(L.normalizeValue(null), '');
});

// ------------------------------------------------------------ buildLink

test('buildLink creates a tagged URL with encoded values', () => {
  const r = L.buildLink({ ...ROW, term: 'running shoes', content: 'a&b' });
  assert.equal(r.url, 'https://www.example.com/pricing?utm_source=google&utm_medium=cpc&utm_campaign=spring-sale&utm_term=running-shoes&utm_content=a%26b');
  assert.deepEqual(r.params, { utm_source: 'google', utm_medium: 'cpc', utm_campaign: 'spring-sale', utm_term: 'running-shoes', utm_content: 'a&b' });
  assert.equal(r.channel, 'Paid Search');
});

test('buildLink preserves existing query params and puts the fragment last', () => {
  const r = L.buildLink({ ...ROW, url: 'https://www.example.com/p?ref=nav&x=1#section' });
  assert.equal(r.url, 'https://www.example.com/p?ref=nav&x=1&utm_source=google&utm_medium=cpc&utm_campaign=spring-sale#section');
});

test('buildLink replaces existing utm params without duplicating them', () => {
  const r = L.buildLink({ ...ROW, url: 'https://www.example.com/p?UTM_Source=old&utm_medium=x&a=1' });
  assert.equal(r.url, 'https://www.example.com/p?a=1&utm_source=google&utm_medium=cpc&utm_campaign=spring-sale');
  assert.equal(r.issues.filter((i) => i.code === 'existing_utm_replaced').length, 2);
  assert.equal(r.issues.find((i) => i.code === 'existing_utm_replaced').severity, 'warning');
});

test('buildLink accepts a bare domain and adds https plus a root slash', () => {
  const r = L.buildLink({ ...ROW, url: 'example.com' });
  assert.equal(r.url, 'https://example.com/?utm_source=google&utm_medium=cpc&utm_campaign=spring-sale');
  assert.ok(has(r, 'url_scheme_added'));
});

test('buildLink flags missing fields as errors and returns no url', () => {
  const r = L.buildLink({ url: 'https://a.example.com', source: '', medium: ' ', campaign: '' });
  assert.equal(r.url, null);
  assert.deepEqual(codes(r).filter((c) => c.startsWith('missing')), ['missing_source', 'missing_medium', 'missing_campaign']);
  assert.ok(r.issues.every((i) => i.severity === 'error'));
});

test('buildLink rejects a missing, malformed or non-http URL', () => {
  assert.ok(has(L.buildLink({ ...ROW, url: '' }), 'missing_url'));
  assert.ok(has(L.buildLink({ ...ROW, url: 'https://exa mple.com' }), 'invalid_url'));
  assert.ok(has(L.buildLink({ ...ROW, url: 'not a url' }), 'invalid_url'));
  assert.ok(has(L.buildLink({ ...ROW, url: 'javascript:alert(1)' }), 'invalid_url_protocol'));
  assert.ok(has(L.buildLink({ ...ROW, url: 'ftp://example.com/f' }), 'invalid_url_protocol'));
  assert.equal(L.buildLink({ ...ROW, url: 'localhost' }).url !== null, true);
});

test('buildLink warns on http and keeps the link', () => {
  const r = L.buildLink({ ...ROW, url: 'http://www.example.com/' });
  assert.ok(has(r, 'url_not_https'));
  assert.equal(r.url, 'http://www.example.com/?utm_source=google&utm_medium=cpc&utm_campaign=spring-sale');
});

test('buildLink reports normalised values as info', () => {
  const r = L.buildLink({ ...ROW, medium: 'CPC', campaign: 'Spring Sale' });
  assert.equal(r.params.utm_medium, 'cpc');
  assert.equal(r.params.utm_campaign, 'spring-sale');
  assert.deepEqual(r.issues.filter((i) => i.code === 'value_normalized').map((i) => i.severity), ['info', 'info']);
});

test('buildLink encodes spaces as %20 in the base URL, never as +', () => {
  const r = L.buildLink({ ...ROW, url: 'https://www.example.com/a b' });
  assert.ok(r.url.startsWith('https://www.example.com/a%20b?'));
  assert.ok(has(r, 'url_whitespace'));
  assert.ok(!r.url.includes('+'));
});

test('allowed list: warn, error and off modes', () => {
  const row = { ...ROW, source: 'myspace' };
  const warn = L.buildLink(row, { enforceAllowed: 'warn' });
  assert.equal(warn.issues.find((i) => i.code === 'source_not_allowed').severity, 'warning');
  assert.ok(warn.url);
  const err = L.buildLink(row, { enforceAllowed: 'error' });
  assert.equal(err.issues.find((i) => i.code === 'source_not_allowed').severity, 'error');
  assert.equal(err.url, null);
  assert.ok(!has(L.buildLink(row, { enforceAllowed: 'off' }), 'source_not_allowed'));
  assert.ok(has(L.buildLink({ ...ROW, medium: 'weird' }), 'medium_not_allowed', 'medium'));
});

test('buildLink honours underscore separator and lowercase off', () => {
  const r = L.buildLink({ ...ROW, campaign: 'Spring Sale' }, { separator: '_', lowercase: false });
  assert.ok(r.url.endsWith('utm_campaign=Spring_Sale'));
});

// ------------------------------------------------------------ channels

test('classifyChannel maps common pairs to GA4 default channels', () => {
  const c = L.classifyChannel;
  assert.equal(c('google', 'cpc'), 'Paid Search');
  assert.equal(c('Bing', 'PPC'), 'Paid Search');
  assert.equal(c('newsletter', 'email'), 'Email');
  assert.equal(c('email', 'email'), 'Email');
  assert.equal(c('facebook', 'paid_social'), 'Paid Social');
  assert.equal(c('linkedin', 'social'), 'Organic Social');
  assert.equal(c('google', 'organic'), 'Organic Search');
  assert.equal(c('somesite', 'display'), 'Display');
  assert.equal(c('blog', 'referral'), 'Referral');
  assert.equal(c('shareasale', 'affiliate'), 'Affiliates');
  assert.equal(c('youtube', 'cpc'), 'Paid Video');
  assert.equal(c('twilio', 'sms'), 'SMS');
  assert.equal(c('podcast', 'audio'), 'Audio');
  assert.equal(c('app', 'push'), 'Mobile Push Notifications');
  assert.equal(c('foo', 'bar'), 'Unassigned');
});

test('checkChannel flags newsletter + cpc and email source with paid medium', () => {
  assert.deepEqual(L.checkChannel('newsletter', 'cpc').map((i) => i.code), ['channel_email_mismatch']);
  assert.deepEqual(L.checkChannel('email', 'cpc').map((i) => i.code), ['channel_email_mismatch']);
  assert.deepEqual(L.checkChannel('newsletter', 'email'), []);
});

test('checkChannel flags unknown medium as Unassigned risk and stays quiet for good pairs', () => {
  assert.deepEqual(L.checkChannel('foo', 'banana').map((i) => i.code), ['channel_unassigned']);
  assert.deepEqual(L.checkChannel('google', 'cpc'), []);
  assert.deepEqual(L.checkChannel('', 'cpc'), []);
  assert.equal(L.checkChannel('taboola', 'cpc')[0].code, 'channel_paid_other');
});

test('buildLink surfaces channel risks and channel name', () => {
  const r = L.buildLink({ ...ROW, source: 'newsletter', medium: 'cpc' });
  assert.ok(has(r, 'channel_email_mismatch'));
  assert.equal(r.channel, 'Paid Other');
  assert.equal(L.buildLink({ ...ROW, source: 'foo', medium: 'bar' }).channel, 'Unassigned');
});

// ------------------------------------------------------------ buildLinks

test('buildLinks summarises results and finds duplicate links', () => {
  const out = L.buildLinks([ROW, ROW, { ...ROW, source: '' }, { ...ROW, url: 'http://www.example.com/', source: 'bing' }]);
  assert.deepEqual(out.summary, { total: 4, ok: 2, warnings: 1, errors: 1 });
  const dup = out.listIssues.find((i) => i.code === 'duplicate_url');
  assert.deepEqual(dup.rows, [1, 2]);
});

test('buildLinks flags campaign spelling variants and (without lowercase) case variants', () => {
  const a = L.buildLinks([{ ...ROW, campaign: 'spring sale' }, { ...ROW, campaign: 'spring_sale', source: 'bing' }]);
  assert.ok(a.listIssues.some((i) => i.code === 'spelling_variants' && i.field === 'campaign'));
  const b = L.buildLinks([{ ...ROW, campaign: 'Spring' }, { ...ROW, campaign: 'spring', source: 'bing' }], { lowercase: false });
  assert.ok(b.listIssues.some((i) => i.code === 'inconsistent_case' && i.field === 'campaign'));
  assert.deepEqual(L.buildLinks([]).summary, { total: 0, ok: 0, warnings: 0, errors: 0 });
});

// ------------------------------------------------------------ audit

test('auditUrl passes a clean tagged URL', () => {
  const r = L.auditUrl('https://www.example.com/p?utm_source=google&utm_medium=cpc&utm_campaign=spring-sale');
  assert.deepEqual(r.issues, []);
  assert.equal(r.channel, 'Paid Search');
  assert.deepEqual(r.params, { utm_source: 'google', utm_medium: 'cpc', utm_campaign: 'spring-sale' });
});

test('auditUrl: no utm tags is info; partial tags are errors', () => {
  const none = L.auditUrl('https://www.example.com/');
  assert.deepEqual(codes(none), ['no_utm_tags']);
  assert.equal(none.issues[0].severity, 'info');
  const partial = L.auditUrl('https://www.example.com/?utm_source=google');
  assert.deepEqual(codes(partial), ['missing_utm_medium', 'missing_utm_campaign']);
  assert.ok(partial.issues.every((i) => i.severity === 'error'));
});

test('auditUrl: duplicate keys and conflicting values', () => {
  const same = L.auditUrl('https://www.example.com/?utm_source=google&utm_source=google&utm_medium=cpc&utm_campaign=c');
  assert.deepEqual(codes(same), ['duplicate_param']);
  const diff = L.auditUrl('https://www.example.com/?utm_source=google&utm_source=bing&utm_medium=cpc&utm_campaign=c');
  assert.deepEqual(codes(diff), ['duplicate_param', 'conflicting_param']);
});

test('auditUrl: fragment before query hides the tags from GA4', () => {
  const r = L.auditUrl('https://www.example.com/page#top?utm_source=google&utm_medium=cpc&utm_campaign=c');
  assert.deepEqual(codes(r), ['fragment_before_query']);
  assert.equal(r.issues[0].severity, 'error');
  assert.equal(L.auditUrl('https://www.example.com/p?utm_source=google&utm_medium=cpc&utm_campaign=c#top').issues.length, 0);
});

test('auditUrl: double-encoded and malformed percent encoding', () => {
  const dbl = L.auditUrl('https://www.example.com/?utm_source=google&utm_medium=cpc&utm_campaign=spring%2520sale');
  assert.ok(has(dbl, 'double_encoded', 'campaign'));
  const bad = L.auditUrl('https://www.example.com/?utm_source=google&utm_medium=cpc&utm_campaign=100%sale');
  assert.ok(has(bad, 'malformed_encoding', 'campaign'));
  assert.equal(bad.issues.find((i) => i.code === 'malformed_encoding').severity, 'error');
});

test('auditUrl: spaces and plus signs in values', () => {
  assert.ok(has(L.auditUrl('https://www.example.com/?utm_source=google&utm_medium=cpc&utm_campaign=spring+sale'), 'space_in_value'));
  assert.ok(has(L.auditUrl('https://www.example.com/?utm_source=google&utm_medium=cpc&utm_campaign=spring%20sale'), 'space_in_value'));
});

test('auditUrl: key typos, wrong casing and separators', () => {
  const typo = L.auditUrl('https://www.example.com/?utm_source=google&utm_medium=cpc&utm_campain=c');
  assert.ok(has(typo, 'utm_key_typo'));
  assert.ok(has(typo, 'missing_utm_campaign'));
  assert.match(typo.issues.find((i) => i.code === 'utm_key_typo').message, /utm_campaign/);
  assert.ok(has(L.auditUrl('https://www.example.com/?utm-source=a&utm_medium=cpc&utm_campaign=c'), 'utm_key_typo'));
  assert.ok(has(L.auditUrl('https://www.example.com/?utmsource=a&utm_medium=cpc&utm_campaign=c'), 'utm_key_typo'));
  const cased = L.auditUrl('https://www.example.com/?UTM_Source=google&utm_medium=cpc&utm_campaign=c');
  assert.deepEqual(codes(cased), ['utm_key_case']);
});

test('auditUrl: uppercase values and empty values', () => {
  assert.ok(has(L.auditUrl('https://www.example.com/?utm_source=Facebook&utm_medium=cpc&utm_campaign=c'), 'uppercase_value', 'source'));
  const empty = L.auditUrl('https://www.example.com/?utm_source=google&utm_medium=&utm_campaign=c');
  assert.equal(empty.issues.find((i) => i.code === 'empty_param').severity, 'error');
  assert.ok(!has(empty, 'missing_utm_medium'));
});

test('auditUrl: missing campaign, http, unparseable and whitespace', () => {
  assert.ok(has(L.auditUrl('https://www.example.com/?utm_source=google&utm_medium=cpc'), 'missing_utm_campaign'));
  assert.ok(has(L.auditUrl('http://www.example.com/?utm_source=google&utm_medium=cpc&utm_campaign=c'), 'url_not_https'));
  assert.ok(has(L.auditUrl('https://'), 'invalid_url'));
  assert.ok(has(L.auditUrl('https://www.example.com/a b?utm_source=google&utm_medium=cpc&utm_campaign=c'), 'url_whitespace'));
});

test('auditUrl reports channel risks', () => {
  const r = L.auditUrl('https://www.example.com/?utm_source=newsletter&utm_medium=cpc&utm_campaign=c');
  assert.deepEqual(codes(r), ['channel_email_mismatch']);
  assert.equal(r.channel, 'Paid Other');
});

// ------------------------------------------------------------ auditUrls

test('auditUrls accepts text (blank lines ignored) or arrays', () => {
  const u1 = 'https://www.example.com/?utm_source=google&utm_medium=cpc&utm_campaign=c';
  const fromText = L.auditUrls('\n' + u1 + '\r\n   \nhttps://www.example.com/\n');
  assert.equal(fromText.results.length, 2);
  assert.deepEqual(fromText.summary, { total: 2, ok: 2, warnings: 0, errors: 0 });
  assert.equal(L.auditUrls([u1, ' ']).results.length, 1);
});

test('auditUrls list issues: duplicates, case variants, spelling variants', () => {
  const base = 'https://www.example.com/?utm_medium=cpc&';
  const out = L.auditUrls([
    base + 'utm_source=Facebook&utm_campaign=spring_sale',
    base + 'utm_source=facebook&utm_campaign=spring-sale',
    base + 'utm_source=facebook&utm_campaign=spring-sale'
  ]);
  const byCode = (c, f) => out.listIssues.find((i) => i.code === c && (!f || i.field === f));
  assert.deepEqual(byCode('duplicate_url').rows, [2, 3]);
  assert.deepEqual(byCode('inconsistent_case', 'source').values.sort(), ['Facebook', 'facebook']);
  assert.deepEqual(byCode('spelling_variants', 'campaign').values.sort(), ['spring-sale', 'spring_sale']);
});

test('auditUrls flags Email vs email medium', () => {
  const out = L.auditUrls([
    'https://a.example.com/?utm_source=n&utm_medium=Email&utm_campaign=c',
    'https://b.example.com/?utm_source=n&utm_medium=email&utm_campaign=c'
  ]);
  assert.ok(out.listIssues.some((i) => i.code === 'inconsistent_case' && i.field === 'medium'));
});

// ------------------------------------------------------------ toCSV

test('toCSV quotes commas, quotes and newlines and uses CRLF', () => {
  const csv = L.toCSV([{ a: 'x,y', b: 'say "hi"', c: 'l1\nl2' }, { a: 1, b: null, c: undefined }], ['a', 'b', 'c']);
  assert.equal(csv, 'a,b,c\r\n"x,y","say ""hi""","l1\nl2"\r\n1,,');
});

test('toCSV guards against spreadsheet formula injection but not URLs', () => {
  const csv = L.toCSV([{ a: '=HYPERLINK("x")', b: '+1', c: '-2', d: '@cmd', e: 'https://a.com/?x=1', f: 'safe' }], ['a', 'b', 'c', 'd', 'e', 'f']);
  const line = csv.split('\r\n')[1];
  assert.equal(line, `"'=HYPERLINK(""x"")",'+1,'-2,'@cmd,https://a.com/?x=1,safe`);
  assert.equal(L.toCSV([{ a: '\tx' }], ['a']).split('\r\n')[1], "'\tx");
});

// ------------------------------------------------------------ performance

test('performance: build + audit 10,000 rows stays fast', () => {
  const rows = [];
  for (let i = 0; i < 10000; i++) {
    rows.push({ url: 'https://www.example.com/p/' + i + '?ref=nav#x', source: i % 2 ? 'Google' : 'newsletter', medium: i % 2 ? 'cpc' : 'email', campaign: 'Spring Sale ' + (i % 50) });
  }
  const t0 = process.hrtime.bigint();
  const built = L.buildLinks(rows);
  const audited = L.auditUrls(built.results.map((r) => r.url));
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  assert.equal(built.results.length, 10000);
  assert.equal(audited.results.length, 10000);
  assert.equal(audited.summary.errors, 0);
  assert.ok(ms < 2000, 'took ' + ms.toFixed(0) + ' ms');
});

// ------------------------------------------------------------ review fixes

test('Email channel needs an exact email source or medium (GA4 rule)', () => {
  assert.equal(L.classifyChannel('newsletter', 'email'), 'Email');
  assert.equal(L.classifyChannel('e-mail', 'blast'), 'Email');
  assert.notEqual(L.classifyChannel('crm', 'email_newsletter'), 'Email');
  const r = L.buildLink({ ...ROW, source: 'crm', medium: 'email-blast' }, { enforceAllowed: 'off' });
  assert.ok(has(r, 'channel_email_mismatch'));
});

test('Referral is evaluated before Email, firebase source is Mobile Push', () => {
  assert.equal(L.classifyChannel('email', 'referral'), 'Referral');
  assert.equal(L.classifyChannel('firebase', 'notification-x'), 'Mobile Push Notifications');
  assert.equal(L.classifyChannel('firebase', 'abc'), 'Mobile Push Notifications');
});

test('short third-party utm keys are not flagged as errors', () => {
  const r = L.auditUrl('https://www.example.com/?utm_source=google&utm_medium=cpc&utm_campaign=c&utm_cid=1');
  assert.ok(!r.issues.some((i) => i.severity === 'error'));
  const t = L.auditUrl('https://www.example.com/?utm_source=google&utm_medium=cpc&utm_campain=c');
  assert.ok(has(t, 'utm_key_typo'));
  const e = L.auditUrl('https://www.example.com/?utm-source=google&utm_medium=cpc&utm_campaign=c');
  assert.equal(e.issues.find((i) => i.code === 'utm_key_typo').severity, 'error');
});

test('audit flags utm tags after # without a ?, and &amp; copied from HTML', () => {
  const f = L.auditUrl('https://www.example.com/#utm_source=google&utm_medium=cpc&utm_campaign=c');
  assert.ok(has(f, 'fragment_before_query'));
  const a = L.auditUrl('https://www.example.com/?utm_source=google&amp;utm_medium=cpc&amp;utm_campaign=c');
  assert.ok(has(a, 'html_entity_amp'));
  assert.ok(!has(a, 'missing_utm_medium'));
});

test('audit applies the allowed lists only when a convention is passed', () => {
  const u = 'https://www.example.com/?utm_source=zzz&utm_medium=cpc&utm_campaign=c';
  assert.ok(!has(L.auditUrl(u), 'source_not_allowed'));
  assert.ok(has(L.auditUrl(u, L.DEFAULT_CONVENTION), 'source_not_allowed'));
  const res = L.auditUrls('url\n"' + u + '"', {});
  assert.equal(res.results.length, 1);
  assert.ok(has(res.results[0], 'source_not_allowed'));
});

test('build rows with errors have no link and no channel', () => {
  const r = L.buildLink({ ...ROW, url: '' });
  assert.equal(r.url, null);
  assert.equal(r.channel, '');
});

test('site lists match whole site names, not any part of a host', () => {
  assert.equal(L.classifyChannel('x.org', 'referral'), 'Referral');
  assert.equal(L.classifyChannel('ig.example.com', 'referral'), 'Referral');
  assert.equal(L.classifyChannel('x.com', 'referral'), 'Organic Social');
  assert.equal(L.classifyChannel('m.facebook.com', 'referral'), 'Organic Social');
  assert.equal(L.classifyChannel('google.co.in', 'organic'), 'Organic Search');
});

test('Direct needs medium (none) or (not set)', () => {
  assert.equal(L.classifyChannel('(direct)', '(none)'), 'Direct');
  assert.notEqual(L.classifyChannel('(direct)', ''), 'Direct');
});
