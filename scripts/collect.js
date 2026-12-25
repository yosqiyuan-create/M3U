#!/usr/bin/env node
/* M3U by Urushihara - 収集
   GitHubを探して、公式に無料公開されているM3U一覧の住所を data/list.json に書き出す。
   使い方: node scripts/collect.js [出力フォルダ]
   追加の部品は不要（Node 20以上と git だけで動く）。 */
'use strict';
const fs = require('fs'), os = require('os'), path = require('path');
const { execFile } = require('child_process');
const C = require('../core.js');

const OUT = process.argv[2] || path.join(__dirname, '..', 'data');
const TOKEN = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '';
const MAX_REPOS = 5000, FILES_PER_REPO = 60, LISTS_PER_REPO = 30, MAX_LINKS = 400;
const REF = 'https://raw.githubusercontent.com/';
// 配信元を確かめるための公開の住所録（一覧としては出さない）
const REFERENCES = [
  REF + 'nexonic-technologies/nexonic-iptv/main/playlists/all.m3u',
  REF + 'Free-TV/IPTV/master/playlist.m3u8',
  REF + 'freecasthub/public-iptv/main/playlist.m3u',
  REF + 'iptv-org/iptv/gh-pages/index.m3u'
];
// 必ず見る置き場（検索に出ない日があっても見落とさないため）
const ALWAYS = ['fanmingming/live', 'akiralereal/iptv', 'chrisbenincasa/tunarr', 'zwc456baby/iptv_alive', 'LITUATUI/M3UPT', 'hujingguang/ChinaIPTV',
  'iptv-ch/iptv-ch.github.io', 'NoXqc/VesperTV', 'junguler/m3u-radio-music-playlists', 'abusaeeidx/IPTV-Scraper-Zilla', 'siamform/yumeiro', 'xN1ckuz/OpenIPTVItaly', 'BuddyChewChew/app-m3u-generator'];
const day = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
const REPO_QUERIES = [
  'topic:iptv', 'topic:m3u', 'topic:m3u8', 'topic:iptv-m3u', 'topic:iptv-playlist', 'topic:m3u-playlist', 'topic:iptv-channels', 'topic:free-iptv',
  'iptv m3u', 'iptv playlist', 'm3u playlist', 'free iptv', 'legal iptv', 'fast channels m3u', 'pluto tv m3u', 'samsung tv plus', 'xumo m3u',
  'free tv channels m3u', 'public tv m3u', 'lista iptv', 'listas m3u', 'tv abierta m3u', 'tdt m3u', 'iptv italia', 'iptv france', 'iptv deutschland',
  'iptv brasil', 'iptv india', 'iptv indonesia', 'iptv turkey', 'iptv arabic', 'iptv russia', 'iptv japan', 'iptv korea', 'iptv philippines',
  'iptv vietnam', 'news channels m3u', 'radio m3u', 'internet radio playlist m3u', 'webcam m3u', 'religious tv m3u', 'local news m3u', 'youtube live m3u', '電視 m3u', 'テレビ m3u'
];
const CODE_QUERIES = [
  'pluto.tv extension:m3u', 'amagi.tv extension:m3u', 'wurl extension:m3u', 'youtube.com extension:m3u', 'nasa extension:m3u', 'nhkworld extension:m3u',
  'france24 extension:m3u', 'dw.com extension:m3u', 'rtve extension:m3u', 'aljazeera extension:m3u', 'archive.org extension:m3u', 'radio extension:m3u',
  'pluto.tv extension:m3u8', 'amagi.tv extension:m3u8', 'EXTINF youtube extension:m3u8', 'cbsnews extension:m3u', 'redbull extension:m3u', 'arte extension:m3u'
];

const sleep = ms => new Promise(r => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const readJson = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };

async function pool(items, size, fn) {
  let i = 0; await Promise.all(Array.from({ length: size }, async () => { while (i < items.length) { const x = items[i++]; await fn(x); } }));
}
const git = (args, cwd) => new Promise((ok, ng) => execFile('git', args, {
  cwd, timeout: 90000, maxBuffer: 64e6, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_ASKPASS: 'true' }
}, (e, out, err) => e ? ng(new Error(String(err || e.message).trim().split('\n').pop())) : ok(out)));

async function getText(url, max = 12e6) {
  for (let k = 0; ; k++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(30000), headers: { 'user-agent': 'm3u-list-collector' } });
      if ((r.status === 429 || r.status >= 500) && k < 3) { await sleep(3000 * (k + 1)); continue; }
      if (!r.ok || +(r.headers.get('content-length') || 0) > max) return '';
      const t = await r.text(); return t.length > max ? '' : t;
    } catch { if (k >= 1) return ''; await sleep(1000); }
  }
}
async function api(kind, q, page, sort) {
  const url = `https://api.github.com/search/${kind}?q=${encodeURIComponent(q)}&per_page=100&page=${page}${sort ? '&sort=' + sort : ''}`;
  for (let k = 0; k < 4; k++) {
    const r = await fetch(url, { signal: AbortSignal.timeout(30000), headers: { accept: 'application/vnd.github+json', 'user-agent': 'm3u-list-collector', ...(TOKEN ? { authorization: 'Bearer ' + TOKEN } : {}) } });
    if (r.ok) return r.json();
    if (r.status === 403 || r.status === 429) {
      const reset = +(r.headers.get('x-ratelimit-reset') || 0) * 1000 - Date.now(), after = +(r.headers.get('retry-after') || 0) * 1000;
      await sleep(Math.min(70000, Math.max(5000, after, reset + 1000))); continue;
    }
    throw new Error(`GitHubの検索 HTTP ${r.status}: ${(await r.text()).slice(0, 300)}`);
  }
  throw new Error('GitHubの検索の回数制限が続いています');
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const errors = [], prev = readJson(path.join(OUT, 'list.json')) || readJson(path.join(__dirname, '..', 'data', 'list.json')) || { lists: [] };
  const prevHosts = readJson(path.join(OUT, 'hosts.json')) || readJson(path.join(__dirname, '..', 'data', 'hosts.json')) || { hosts: [], own: [] };

  // 1. 配信元の住所録
  const hosts = new Set(), own = new Set(); let refOk = 0;
  for (const u of REFERENCES) {
    const ch = C.parse(await getText(u, 40e6)); if (ch.length) refOk++; else errors.push('配信元の住所録が読めない: ' + u);
    for (const c of ch) { const h = C.hostOf(c.url); if (h) hosts.add(h); own.add(C.hash(c.url)); }
  }
  if (refOk < REFERENCES.length) { for (const h of prevHosts.hosts || []) hosts.add(h); for (const h of prevHosts.own || []) own.add(h); }
  if (hosts.size < 500) throw new Error('配信元の住所録が読めないため、公式の無料配信か確かめられません');
  const known = C.knownSet(hosts);
  log('配信元', hosts.size);

  // 2. 置き場を探す（前回見つけた所は必ず見直す）
  const repos = new Map();
  const add = (full, info = {}) => {
    if (!full || !/^[\w.-]+\/[\w.-]+$/.test(full) || C.EXCLUDED_REPO.test(full) || C.BAD_REPO.test(full)) return;
    const k = full.toLowerCase(); if (!repos.has(k)) repos.set(k, { full, desc: '', ...info });
  };
  for (const r of ALWAYS) add(r);
  for (const x of prev.lists) add(C.repoOf(x.u));
  let okSearch = 0;
  for (const q of REPO_QUERIES) for (const sort of ['updated', 'stars']) for (let p = 1; p <= (sort === 'updated' ? 3 : 1); p++) {
    try {
      const j = await api('repositories', `${q} pushed:>${day(365)}`, p, sort); okSearch++;
      for (const r of j.items || []) if (!r.fork && !r.archived && !C.ADULT.test((r.description || '') + ' ' + r.name)) add(r.full_name, { desc: r.description || '' });
      if ((j.items || []).length < 100) break;
    } catch (e) { errors.push(`${q}: ${e.message}`); break; }
  }
  log('名前で探した置き場', repos.size);
  if (!okSearch) throw new Error('GitHubを探せませんでした\n' + errors.join('\n'));
  if (TOKEN) for (const q of CODE_QUERIES) for (let p = 1; p <= 4; p++) {
    try {
      const j = await api('code', q, p);
      for (const x of j.items || []) if (!x.repository.fork && C.isListPath(x.path)) add(x.repository.full_name, { desc: x.repository.description || '' });
      if ((j.items || []).length < 100) break;
    } catch (e) { errors.push(`${q}: ${e.message}`); break; }
  }
  log('中身でも探した置き場', repos.size);

  // 3. 置き場ごとに一覧を読んで判定
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'm3u-')), found = [], links = new Set(), why = {}, checked = [];
  let seq = 0, unreadable = 0;
  const prevOf = full => prev.lists.filter(x => C.repoOf(x.u).toLowerCase() === full.toLowerCase());
  async function look(r) {
    const dir = path.join(tmp, String(seq++));
    try {
      try { await git(['clone', '-q', '--depth', '1', '--filter=blob:none', '--no-checkout', `https://github.com/${r.full}`, dir]); }
      catch (e) {
        if (/not found|could not read Username|access|disabled/i.test(e.message)) return;   // 消えた・非公開になった
        unreadable++; found.push(...prevOf(r.full).map(x => ({ ...x, set: null }))); return;   // 通信の失敗は前回の分を残す
      }
      let branch; try { branch = (await git(['symbolic-ref', '--short', 'HEAD'], dir)).trim(); await git(['rev-parse', 'HEAD'], dir); } catch { return; }
      checked.push(r.full);
      const all = (await git(['-c', 'core.quotepath=off', 'ls-tree', '-r', '-z', '--name-only', 'HEAD'], dir)).split('\0');
      const readme = all.find(p => /^readme(\.md)?$/i.test(p));
      if (readme) for (const m of (await getText(C.rawUrl(r.full, branch, readme), 1e6)).matchAll(/https?:\/\/[^\s"'<>()`\]|\\]+?\.m3u8?(?=[\s"'<>()`\]|\\]|$)/gi)) links.add(C.canon(m[0]));
      const files = all.filter(p => C.isListPath(p) || C.isKept(r.full, p)).sort((a, b) => C.isKept(r.full, b) - C.isKept(r.full, a) || C.pathRank(a) - C.pathRank(b) || a.localeCompare(b)).slice(0, FILES_PER_REPO);
      const good = []; let dirty = 0;
      await pool(files, 4, async p => {
        const u = C.rawUrl(r.full, branch, p), name = C.nameOf(r.full, p), text = await getText(u); if (!text) return;
        const v = C.judge(text, u, name + ' ' + p, known, own);
        if (!v.ok) { const k = v.why.replace(/（.*/, ''); why[k] = (why[k] || 0) + 1; if (/無断|大人|鍵/.test(k)) dirty++; return; }
        good.push({ p, u, t: name, n: v.n, r: v.radio ? 1 : 0, set: new Set(C.parse(text).map(c => c.url)) });
      });
      // 無断配信や大人向けの一覧も並べている置き場は、残りも信用しない（本人が残すと決めた所は別）
      if (dirty && dirty * 2 >= good.length && !C.KEEP_REPO.test(r.full)) { why['無断配信も置いている置き場'] = (why['無断配信も置いている置き場'] || 0) + good.length; return; }
      // 同じ置き場の中で、大きい一覧にほとんど（8割以上）入っている物は省く
      const have = new Set(), keep = [];
      for (const g of good.sort((a, b) => C.isKept(r.full, b.p) - C.isKept(r.full, a.p) || b.set.size - a.set.size || C.pathRank(a.p) - C.pathRank(b.p))) {
        if (!C.isKept(r.full, g.p) && [...g.set].filter(x => have.has(x)).length >= g.set.size * 0.8 || keep.length >= LISTS_PER_REPO) continue;
        for (const x of g.set) have.add(x); keep.push(g);
      }
      if (!keep.length) return;
      try { await git(['fetch', '-q', '--depth', '50', '--filter=blob:none', 'origin', branch], dir); } catch {}
      for (const g of keep) {
        let d = ''; try { d = (await git(['log', '-1', '--format=%cI', 'HEAD', '--', g.p], dir)).trim(); } catch {}
        if (!d) d = (await git(['log', '-1', '--format=%cI', 'HEAD'], dir)).trim();
        found.push({ u: g.u, t: g.t, n: g.n, d: new Date(d).toISOString().slice(0, 19) + 'Z', ...(g.r ? { r: 1 } : {}), set: g.set });
      }
    } catch (e) { errors.push(`${r.full}: ${e.message}`); }
    finally { fs.rmSync(dir, { recursive: true, force: true }); }
  }
  let todo = [...repos.values()].slice(0, MAX_REPOS), n = 0;
  const tick = async r => { await look(r); if (++n % 200 === 0) log(`${n}/${todo.length} 見つけた一覧 ${found.length}`); };
  await pool(todo, 16, tick);
  // 説明書きの中のリンクから、まだ見ていない置き場と、GitHubの外の住所をたどる
  const done = new Set(todo.map(r => r.full.toLowerCase())), outside = [];
  for (const u of links) { const r = C.repoOf(u); if (!r) outside.push(u); else if (!done.has(r.toLowerCase())) { add(r); } }
  todo = [...repos.values()].filter(r => !done.has(r.full.toLowerCase())).slice(0, 600); n = 0;
  log('リンクからの置き場', todo.length, 'GitHubの外の住所', outside.length);
  await pool(todo, 16, tick);
  const out = new Set(outside.filter(u => !C.isExcluded(u))); for (const x of prev.lists) if (!C.repoOf(x.u)) out.add(x.u);
  const m3uFirst = [...out].sort((a, b) => /\.m3u8/i.test(a) - /\.m3u8/i.test(b));   // .m3u8 は1本の映像の事が多い
  await pool(m3uFirst.slice(0, MAX_LINKS), 16, async u => {
    let r; try { r = await fetch(u, { signal: AbortSignal.timeout(20000) }); if (!r.ok) return; } catch { return; }
    let text; try { text = await r.text(); } catch { return; }
    const p = new URL(u), name = `${p.hostname} / ${decodeURIComponent(p.pathname.split('/').pop())}`, v = C.judge(text, u, name, known, own); if (!v.ok) return;
    const lm = Date.parse(r.headers.get('last-modified') || ''), old = prev.lists.find(x => x.u === u);
    found.push({ u, t: name, n: v.n, d: lm ? new Date(lm).toISOString().slice(0, 19) + 'Z' : (old && old.d) || '', ...(v.radio ? { r: 1 } : {}), set: null });
  });
  fs.rmSync(tmp, { recursive: true, force: true });

  // 4. 中身が全く同じ写しは、新しい方だけ残す
  const kept = x => C.isKept(C.repoOf(x.u), decodeURIComponent(new URL(x.u).pathname).split('/').slice(4).join('/'));
  found.sort((a, b) => kept(b) - kept(a) || String(b.d).localeCompare(String(a.d)));
  const sigs = new Set(), uniq = [];
  for (const { set, ...x } of found) { if (set) { const s = [...set].sort().join('\n'); if (sigs.has(s)) continue; sigs.add(s); } uniq.push(x); }
  const lists = C.merge(uniq);
  if (prev.lists.length >= 20 && lists.length < prev.lists.length * 0.4) throw new Error(`見つかった数が急に減りました（${prev.lists.length}→${lists.length}）。前回の一覧を残します`);
  fs.writeFileSync(path.join(OUT, 'list.json'), JSON.stringify({ v: 1, at: new Date().toISOString(), lists, checked: checked.sort() }));
  fs.writeFileSync(path.join(OUT, 'hosts.json'), JSON.stringify({ hosts: [...hosts].sort(), own: [...own] }));
  log(`終わり: 一覧 ${lists.length}件 / 見た置き場 ${checked.length} / 読めなかった置き場 ${unreadable}`); log('出さなかった理由', why);
  if (errors.length) log('途中のエラー', errors.length, '\n' + errors.slice(0, 20).join('\n'));
}
main().catch(e => { console.error(e.stack || e); process.exit(1); });
