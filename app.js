/* M3U by Urushihara - app.js（画面） */
(function () {
  'use strict';
  const VERSION = '1.0.0', C = M3UCore, $ = id => document.getElementById(id);
  const K = { lists: 'm3u-lists-v1', live: 'm3u-live-v1', seen: 'm3u-seen-v1', looked: 'm3u-looked-v1' };
  const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { addError('iPhoneに覚えられませんでした', e); } };

  // GitHub Actionsが集めた最新の一覧。置き場は、このアプリの住所から自動で決まる
  const owner = (location.hostname.match(/^([\w-]+)\.github\.io$/i) || [])[1];
  const repo = location.pathname.split('/').filter(Boolean)[0] || location.hostname;
  const REMOTE = owner ? `https://raw.githubusercontent.com/${owner}/${repo}/data/` : '';
  const LIVE_QUERIES = ['iptv m3u', 'm3u playlist', 'topic:iptv', 'topic:m3u', 'free iptv', 'iptv playlist'];
  const LIVE_REPOS = 15, LIVE_FILES = 8, LIVE_KEEP = 30 * 864e5, PAGE = 60;

  let base = load(K.lists, null), live = load(K.live, []);
  const seenList = load(K.seen, null);
  let first = !seenList, seen = new Set(seenList || []), fresh = new Set();
  let items = [], shown = 0, busy = false, errors = [];

  // ---------- エラー（全文・コピー可） ----------
  function addError(what, e) {
    errors.push(`${what}\n${(e && (e.stack && !String(e.stack).includes(e.message) ? e.message + '\n' + e.stack : e.stack || e.message)) || e || ''}`.trim());
    $('errorText').textContent = `M3U v${VERSION} ${new Date().toLocaleString('ja-JP')}\n\n${errors.join('\n\n')}`;
    $('error').hidden = false;
  }
  function clearErrors() { errors = []; $('error').hidden = true; }
  window.addEventListener('error', e => addError('画面のエラー', e.error || e.message));
  window.addEventListener('unhandledrejection', e => addError('画面のエラー', e.reason));

  async function get(url, opts, ms = 30000) {
    const c = new AbortController(), t = setTimeout(() => c.abort(), ms);
    try {
      let r; try { r = await fetch(url, { ...opts, signal: c.signal }); }
      catch (e) { throw new Error(`${c.signal.aborted ? `${ms / 1000}秒待っても返事がありません` : '通信できません'}\n${url}\n${e.name}: ${e.message}`); }
      const body = await r.text();
      if (!r.ok) throw new Error(`HTTP ${r.status} ${r.statusText}\n${url}\n${body.slice(0, 2000)}`);
      return body;
    } finally { clearTimeout(t); }
  }
  const json = async (url, opts) => { const t = await get(url, opts); try { return JSON.parse(t); } catch (e) { throw new Error(`中身を読めません\n${url}\n${e.message}`); } };

  // ---------- 画面 ----------
  const fmt = d => { const t = new Date(d); return isNaN(t) || !d ? '更新日不明' : `${t.getFullYear()}/${t.getMonth() + 1}/${t.getDate()} 更新`; };
  const el = (tag, cls, text) => { const x = document.createElement(tag); if (cls) x.className = cls; if (text != null) x.textContent = text; return x; };
  function row(x) {
    const li = el('li'), name = el('div', 'name'), b = el('button', '', 'コピー');
    if (fresh.has(x.u)) name.append(el('span', 'tag new', '新しい'));
    if (x.r) name.append(el('span', 'tag', '音声'));
    name.append(x.t);
    b.type = 'button'; b.setAttribute('aria-label', x.t + ' の住所をコピー');
    b.onclick = async () => {
      const ok = await copy(x.u);
      b.textContent = ok ? 'コピーしました' : 'コピー出来ません（住所を長押し）'; b.classList.toggle('done', ok);
      clearTimeout(b.t); b.t = setTimeout(() => { b.textContent = 'コピー'; b.classList.remove('done'); }, 1800);
    };
    li.append(name, el('div', 'meta', (x.n ? x.n.toLocaleString('ja-JP') + '局 ・ ' : '') + fmt(x.d)), el('div', 'url', x.u), b);
    li.dataset.u = x.u; watch.observe(li);
    return li;
  }
  // 画面に出た物を「見た」と覚える（印は、次に探すか開き直すまで残す）
  let seenTimer = 0;
  const watch = new IntersectionObserver(es => {
    for (const e of es) if (e.isIntersecting) { seen.add(e.target.dataset.u); watch.unobserve(e.target); clearTimeout(seenTimer); seenTimer = setTimeout(() => save(K.seen, [...seen]), 300); }
  });
  function more() { $('list').append(...items.slice(shown, shown + PAGE).map(row)); shown = Math.min(items.length, shown + PAGE); }
  new IntersectionObserver(es => { if (es[0].isIntersecting && shown < items.length) more(); }, { rootMargin: '1200px' }).observe($('more'));
  function status(t) {
    if (t) { $('status').textContent = t; return; }
    if (!items.length) { $('status').textContent = ''; return; }
    const n = items.filter(x => fresh.has(x.u)).length;
    $('status').textContent = `${items.length.toLocaleString('ja-JP')}件` + (n ? ` ・ 新しい ${n}件` : '');
  }
  function render() {
    items = C.merge(base && base.lists, live).filter(x => !C.isExcluded(x.u, x.t));
    if (first && items.length) { for (const x of items) seen.add(x.u); save(K.seen, [...seen]); first = false; }   // 初めての時は全部に印を付けない
    for (const x of items) if (!seen.has(x.u)) fresh.add(x.u);   // 印は次に探すまで残す
    watch.disconnect(); $('list').textContent = ''; shown = 0; more(); status();
  }
  async function copy(t) {
    try { await navigator.clipboard.writeText(t); return true; } catch {}
    const a = el('textarea'); a.value = t; a.readOnly = true; a.style.cssText = 'position:fixed;top:0;opacity:0;font-size:16px';
    document.body.append(a); a.select(); a.setSelectionRange(0, t.length);
    let ok = false; try { ok = document.execCommand('copy'); } catch {} a.remove(); return ok;
  }

  // ---------- 集める ----------
  // 1. GitHub Actionsが集めた一覧（まだ無い時はアプリに同梱の分）
  async function fetchBase() {
    let got = null, fail = null;
    for (const u of [REMOTE && REMOTE + 'list.json', 'data/list.json'].filter(Boolean)) {
      try { const j = await json(`${u}?t=${Date.now()}`, { cache: 'no-store' }); if (!Array.isArray(j.lists)) throw new Error('一覧の形が違います\n' + u); if (!got || j.at > got.at) got = j; if (u !== 'data/list.json') break; }
      catch (e) { if (!/^HTTP 404/.test(e.message) || u === 'data/list.json') fail = e; }
    }
    if (got && (!base || got.at >= base.at)) { base = got; save(K.lists, base); }
    // 集める側が後から見て、出さないと決めた置き場の物は消す
    const known = new Set(((base && base.checked) || []).map(x => x.toLowerCase()));
    live = live.filter(x => Date.now() - x.f < LIVE_KEEP && !(x.f < Date.parse(base ? base.at : 0) && known.has(C.repoOf(x.u).toLowerCase()))); save(K.live, live);
    if (fail) throw fail;
  }
  // 2. その後に更新された置き場を、iPhoneから直接GitHubで探す（鍵なし）
  async function searchLive() {
    let ref = null; try { ref = await json('data/hosts.json'); } catch (e) { throw new Error('配信元の住所録を読めません\n' + e.message); }
    const known = C.knownSet(ref.hosts), own = new Set(ref.own), checked = new Set(((base && base.checked) || []).map(x => x.toLowerCase())), looked = load(K.looked, {});
    const since = new Date(Math.max(Date.now() - 30 * 864e5, 0)).toISOString().slice(0, 10), repos = new Map(); let fail = null;
    for (const q of LIVE_QUERIES) {
      try {
        const j = await json(`https://api.github.com/search/repositories?q=${encodeURIComponent(`${q} pushed:>${since}`)}&sort=updated&per_page=100`, { headers: { accept: 'application/vnd.github+json' } });
        for (const r of j.items || []) {
          const id = r.full_name.toLowerCase();
          if (r.fork || r.archived || checked.has(id) || looked[id] === r.pushed_at || C.EXCLUDED_REPO.test(r.full_name) || C.BAD_REPO.test(r.full_name) || C.ADULT.test(`${r.name} ${r.description || ''}`)) continue;
          repos.set(id, r);
        }
      } catch (e) { fail = e; break; }
    }
    let n = 0; const todo = [...repos.values()].slice(0, LIVE_REPOS);
    for (const r of todo) {
      status(`探しています ${++n}/${todo.length}`);
      let tree; try { tree = await json(`https://api.github.com/repos/${r.full_name}/git/trees/${encodeURIComponent(r.default_branch)}?recursive=1`); }
      catch (e) { if (/^HTTP (404|409)/.test(e.message)) continue; fail = e; break; }   // 409 = 空の置き場
      const files = (tree.tree || []).filter(f => f.type === 'blob' && C.isListPath(f.path) && f.size < 12e6).sort((a, b) => C.pathRank(a.path) - C.pathRank(b.path)).slice(0, LIVE_FILES);
      await Promise.all(files.map(async f => {
        const u = C.rawUrl(r.full_name, r.default_branch, f.path), t = C.nameOf(r.full_name, f.path);
        let text; try { text = await get(u); } catch (e) { fail = e; return; }
        const v = C.judge(text, u, t + ' ' + f.path, known, own);
        if (v.ok) live = live.filter(x => x.u !== u).concat({ u, t, n: v.n, d: r.pushed_at, f: Date.now(), ...(v.radio ? { r: 1 } : {}) });
      }));
      looked[r.full_name.toLowerCase()] = r.pushed_at;
    }
    save(K.live, live); save(K.looked, looked);
    if (fail) throw fail;
  }
  async function search() {
    if (busy) return; busy = true; clearErrors(); fresh.clear();
    const b = $('search'); b.disabled = true; b.textContent = '探しています…'; status('探しています');
    try { await fetchBase(); } catch (e) { addError('集めた一覧を読めませんでした（前回の一覧を出しています）', e); }
    render(); status('探しています');
    try { await searchLive(); } catch (e) { addError('GitHubを直接探せませんでした（集めてある一覧は出しています）', e); }
    render(); b.disabled = false; b.textContent = '探す'; busy = false;
  }

  // ---------- 更新（一覧とアプリを最新にする） ----------
  let reg = null;
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => { reg = r; }).catch(e => addError('アプリを保存できませんでした', e));
  $('update').onclick = async () => {
    if (busy) return; busy = true; clearErrors();
    const b = $('update'); b.disabled = true; b.textContent = '更新中';
    try {
      const v = (await json('version.json?t=' + Date.now(), { cache: 'no-store' })).version;
      await fetchBase();
      if (v !== VERSION) {
        if (reg) await reg.unregister();
        if (window.caches) for (const k of await caches.keys()) if (k.startsWith('m3u-app-')) await caches.delete(k);
        location.reload(); return;
      }
      render(); b.textContent = '最新です';
    } catch (e) { addError('更新出来ませんでした（前回の一覧を出しています）', e); b.textContent = '更新'; }
    b.disabled = false; busy = false; setTimeout(() => { b.textContent = '更新'; }, 1800);
  };

  $('search').onclick = search;
  $('errorCopy').onclick = async e => { const b = e.currentTarget; b.textContent = (await copy($('errorText').textContent)) ? 'コピーしました' : '長押しで選んでください'; setTimeout(() => { b.textContent = 'エラーをコピー'; }, 1800); };
  $('errorClose').onclick = clearErrors;

  // ---------- 始まり：前回の一覧をすぐ出し、集めた一覧を裏で読み直す ----------
  if (base) render();
  fetchBase().then(() => { if (!busy) render(); }).catch(e => { if (!busy) { if (!items.length) render(); if (!items.length) addError('一覧を読めませんでした', e); } });
})();
