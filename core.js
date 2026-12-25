/* M3U by Urushihara - core.js
   一覧の読み取りと「出して良い一覧か」の判定。
   iPhoneの画面（app.js）と、GitHub Actionsの収集（scripts/collect.js）の両方で同じ物を使う。 */
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.M3UCore = make();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------- Web TVに今入っている物（出さない） ----------
  // 置き場（GitHubの持ち主・リポジトリ）
  const EXCLUDED_REPO = /^(iptv-org\/|free-tv\/|nexonic-technologies\/|freecasthub\/|matthuisman\/i\.mjh\.nz$)/i;
  // GitHubの外の同じ置き場
  const EXCLUDED_HOST = /^(iptv-org\.github\.io|free-tv\.github\.io|nexonic-technologies\.github\.io|freecasthub\.github\.io|([\w-]+\.)?freecasthub\.\w+|i\.mjh\.nz)$/i;
  // Plex・Roku・Tubi・LG Channels だけの一覧（名前で分かる物）
  const EXCLUDED_NAME = /iptv-?org|nexonic|freecast-?hub|(^|[^a-z])(plex|roku|tubi|lg[ _.-]?(channels?|tv))([^a-z]|$)|(^|\/)lg(us)?\.m3u8?$/i;
  const EXCLUDED_STREAM = /(plex\.(tv|wurl)|provider-static\.plex|jmp2\.uk\/(plex|rok|tubi|lg)|osm\.sr\.roku\.com|\broku\b|tubi(tv|\.io|\.video)|lgchannels|lg[-_]?channels|-lg-|lgus)/i;

  // GitHub上の住所なら「持ち主/リポジトリ」を返す
  function repoOf(url) {
    let u; try { u = new URL(url); } catch { return ''; }
    const p = u.pathname.split('/').filter(Boolean);
    if (/^(raw\.githubusercontent\.com|github\.com|www\.github\.com|raw\.github\.com)$/i.test(u.hostname) && p.length >= 2) return p[0] + '/' + p[1].replace(/\.git$/, '');
    if (/^(cdn|fastly|gcore)\.jsdelivr\.net$/i.test(u.hostname) && p[0] === 'gh' && p.length >= 3) return p[1] + '/' + p[2].split('@')[0];
    const m = u.hostname.match(/^([\w-]+)\.github\.io$/i);
    if (m) return m[1] + '/' + (p.length > 1 ? p[0] : m[1] + '.github.io');
    return '';
  }
  function isExcluded(url, name) {
    let h = ''; try { h = new URL(url).hostname; } catch { return true; }
    const r = repoOf(url);
    if (EXCLUDED_HOST.test(h) || (r && EXCLUDED_REPO.test(r))) return true;
    let path = url; try { path = decodeURIComponent(new URL(url).pathname); } catch {}
    return EXCLUDED_NAME.test(path) || EXCLUDED_NAME.test(name || '');
  }

  // ---------- 出してはいけない局の見分け方 ----------
  const PAID = new RegExp('^(' + [
    'espn\\d?', 'espn ?(news|u|2|deportes|plus|\\+)', 'hbo( \\w+)?', 'showtime( \\w+)?', 'starz( \\w+)?', 'cinemax( \\w+)?',
    'fox sports ?\\d', 'fs[12]', 'sky (sports?|cinema|atlantic|one|showcase|max|comedy|crime|witness|nature|history|arts|documentaries|uno|serie|calcio|primafila)( [\\w+]+)*',
    'bein( sports?)?( \\w+)*', 'dazn( \\w+)*', 'bt sport ?\\d?', 'tnt sports? ?\\d?', 'nba tv', 'nfl network', 'nfl redzone', 'mlb network', 'nhl network',
    'golf channel', 'tennis channel', 'sec network', 'acc network', 'big ten network', 'eurosport ?\\d?', 'supersport( \\w+)*', 'premier sports ?\\d?',
    'tsn ?\\d?', 'sportsnet( \\w+)?', 'willow( \\w+)?', 'movistar( \\w+)*', 'm\\+ .*', 'canal ?\\+( \\w+)*', 'star sports( \\w+)*', 'sony (sports|ten|sab|max|pix)( \\w+)*',
    'amc', 'fx', 'fxx', 'fxm', 'tnt', 'tbs', 'usa network', 'hgtv', 'food network', 'discovery( channel)?', 'animal planet', 'history( channel)?', 'a&e', 'lifetime',
    'national geographic', 'nat geo( wild)?', 'cartoon network', 'disney( channel| junior| xd)', 'nickelodeon', 'nick jr\\.?',
    'comedy central', 'bravo', 'e!', 'syfy', 'paramount network', 'cnn', 'hln', 'msnbc', 'cnbc', 'fox news( channel)?', 'fox business( network)?',
    'tlc', 'travel channel', 'investigation discovery', 'freeform', 'we tv', 'sundance ?tv', 'tcm', 'turner classic movies',
    'chc.*', 'cctv.?(风云足球|风云音乐|第一剧场|怀旧剧场|兵器科技|世界地理|女性时尚|高尔夫网球|央视台球).*'
  ].join('|') + ')( (east|west|hd|fhd|uhd|4k|usa|us|uk|\\d))*$', 'i');
  const PAID_JA = /^(wowow|スターチャンネル|スター・チャンネル|star ?channel|j ?sports|スカパー|スカイa|gaora|日テレジータス|フジテレビ(one|two|next)|フジテレビ|日本テレビ|日テレ|テレビ朝日|テレ朝|テレビ東京|テレ東|tbs ?(テレビ|チャンネル)|nhk ?(総合|eテレ|教育|bs|g\b|e\b|gtv)|bs ?(日テレ|朝日|フジ|tbs|テレ東|松竹|11|12)|アニマックス|animax|キッズステーション|at-x|ディズニー)/i;
  const ADULT = /(^|[^a-z])(xxx|porn\w*|adults?|erotic\w*|playboy|hustler|brazzers|onlyfans|nsfw|hentai|18\+|\+18)([^a-z]|$)|成人|アダルト|エロ/i;
  // 無断の再配信の集まりとして知られる所
  const SHADY = /(^|\.)(omxx\.net|thestream\.cyou|vietanhtv\.top|stmify\.com|aynascope\.net|moveonjoy\.com|freem3u\.xyz|tvpass\.org|thetvapp\.to|tvguide\.to)$|streamtp\d*\.|daddylive|iptvx|ustvgo/i;
  // 契約者用サーバーの形（/live/利用者/合言葉/番号）
  const XTREAM = /\/(live|movie|series)\/[^/]+\/[^/]+\/\d+(\.\w+)?$|[?&]username=[^&]+&password=|\/play\/live\.php\?mac=|^https?:\/\/[^/]+:\d{2,5}\/[^/]{4,}\/[^/]{4,}\/\d+(\.\w+)?$/i;
  // 名前から、有料サービスの抜き取りや販売と分かる置き場
  const BAD_REPO = /jio ?-?(tv|cinema|star)|hot-?star|sony-?liv|zee-?5|fan-?code|tata-?(play|sky)|sun-?nxt|toffee|dazn|bein|sky-?go|canal-?plus|movistar|xtream|premium|crack|hack|cookie|iptv-?subscription|smarters|best-?iptv|buy-?iptv|abonnement|xxx|porn|adult|torrent|ace-?stream|dstv|foxtel|kayo|stalker|dotfiles|mac-?portal|bdix/i;
  // 正規の無料配信サービス・動画サイトの公式配信元
  const OFFICIAL = /(^|\.)(pluto\.tv|samsung\.wurl\.(com|tv)|wurl\.(com|tv)|amagi\.tv|nasa\.gov|nasatv\.\w+|rakuten\.tv|xumo\.com|cbsnews\.com|cbsnstream\.\w+|dw\.com|france24\.com|aljazeera\.\w+|nhk\.or\.jp|nhkworld\.jp|rai\.it|rtve\.es|tvp\.pl|ard\.de|zdf\.de|daserste\.de|arte\.tv|orf\.at|rtp\.pt|bbc\.co\.uk|bbci\.co\.uk|frequency\.stream|ottera\.tv|telvue\.com|abc\.net\.au|sbs\.com\.au|redbull\.\w+|mediatailor\.[\w-]+\.amazonaws\.com)$/i;

  // 本人が「除かないで」と指定した置き場。配信元を確かめ切れなくても出す（無断配信・大人向けの判定はそのまま効く）
  const KEEP_REPO = /^(fanmingming\/live|lituatui\/m3upt|zwc456baby\/iptv_alive|xn1ckuz\/openiptvitaly|junguler\/m3u-radio-music-playlists|noxqc\/vespertv|siamform\/yumeiro|buddychewchew\/app-m3u-generator)$/i;
  const KEEP_FILE = /(^|\/)(radio\/m3u\/fm|\+checked\+\/p\/pop|vesper-demo|plutotv_all|yumeiro_live_sample|openiptvitaly)\.m3u$|^live\.m3u$/i;
  const isKept = (repo, path) => KEEP_REPO.test(repo) && KEEP_FILE.test(path);
  // iptv-org の写し（streams/国.m3u の形で丸ごと置いてある物）
  const COPY_PATH = /(^|\/)streams\/[a-z]{2}(_[\w-]+)?\.m3u$/i;
  // 誰でも借りられる配信網・無料サーバー。ここは持ち主が分からないので、住所全体が一致した時だけ確かとみなす
  const SHARED = /^(akamaized\.net|akamaihd\.net|akamai\.net|cloudfront\.net|amazonaws\.com|streamlock\.net|cdn-redge\.media|myalicdn\.com|workers\.dev|pages\.dev|r2\.dev|herokuapp\.com|vercel\.app|netlify\.app|onrender\.com|duckdns\.org|ddns\.net|no-ip\.\w+|github\.io|fastly\.net|azureedge\.net|b-cdn\.net|cdn77\.org|llnwd\.net|edgecastcdn\.net|googleapis\.com|ngrok\.\w+|replit\.\w+|deno\.dev|xyz|top)$/i;
  function domainOf(h) {
    const p = h.split('.'); if (p.length < 2 || /^\d+$/.test(p[p.length - 1])) return '';
    const k = p.length > 2 && p[p.length - 1].length === 2 && /^(co|com|net|org|gov|edu|ac|or|ne|go|gob|gub|in|tv)$/.test(p[p.length - 2]) ? 3 : 2;
    const d = p.slice(-k).join('.'); return SHARED.test(d) || /\.(xyz|top)$/.test(d) ? '' : d;
  }
  // 住所録の配信元から、判定に使う集まりを作る
  function knownSet(hosts) { const s = new Set(); for (const h of hosts) { s.add(h); const d = domainOf(h); if (d && !SHADY.test(h) && !POSTED.test(h)) s.add('.' + d); } return s; }

  // 誰でも投稿できる所。住所だけでは公式の投稿か分からないので、確かな配信元に数えない
  const POSTED = /(^|\.)(youtube\.com|youtu\.be|twitch\.tv|dailymotion\.com|vimeo\.com|archive\.org|ok\.ru|vk\.com|facebook\.com|drive\.google\.com|dropbox\.com|github\.com|githubusercontent\.com)$/i;

  const hostOf = u => { try { return new URL(u).hostname.toLowerCase(); } catch { return ''; } };
  const isIP = h => /^\d{1,3}(\.\d{1,3}){3}$/.test(h) || /^\[/.test(h);
  const cleanTitle = t => String(t || '').replace(/[\[(【][^\])】]*[\])】]/g, ' ').replace(/^\s*[a-z]{2,3}\s*[|:：]\s*/i, '').replace(/\s+/g, ' ').trim();

  function parse(text) {
    const out = []; let info = null;
    for (const raw of String(text).split(/\r?\n/)) {
      const l = raw.trim(); if (!l) continue;
      if (/^#EXTINF/i.test(l)) { info = l; continue; }
      if (l[0] === '#') continue;
      if (info && /^[a-z][a-z0-9+.-]*:\/\//i.test(l)) {
        const i = info.lastIndexOf('",'); const cut = i >= 0 ? i + 1 : info.indexOf(',');
        out.push({ url: l.split('|')[0], title: cut >= 0 ? info.slice(cut + 1).trim() : '', group: (info.match(/group-title="([^"]*)"/i) || [])[1] || '' });
      }
      info = null;
    }
    return out;
  }

  /* 判定。known = 公開の住所録で使われている配信元の集まり（Set）
     返り値 { ok, n, radio, why } */
  // 住所を短い番号にする（Web TVに入っている局の集まりを、小さく持ち運ぶため）
  function hash(t) { let a = 0x811c9dc5, b = 0x1000193; for (let i = 0; i < t.length; i++) { a = Math.imul(a ^ t.charCodeAt(i), 0x01000193); b = Math.imul(b ^ t.charCodeAt(i), 0x5bd1e995); } return ((a >>> 0) * 1024 + ((b >>> 0) & 1023)).toString(36); }

  // own = Web TVに今入っている一覧の局の番号（Set）。ほとんどがそこにある一覧は、写しとして出さない
  function judge(text, url, name, known, own) {
    const no = (why, n) => ({ ok: false, n: n || 0, radio: false, why });
    const s = String(text || '');
    if (!/#EXTINF/i.test(s)) return no('一覧ではない');
    if (/#EXT-X-(TARGETDURATION|MEDIA-SEQUENCE|STREAM-INF)/i.test(s)) return no('一覧ではなく1本の映像');
    if (isExcluded(url, name)) return no('Web TVに入っている物');
    const kept = isKept(repoOf(url), decodeURIComponent(new URL(url).pathname).split('/').slice(4).join('/'));
    if (!kept && COPY_PATH.test(new URL(url).pathname)) return no('Web TVに入っている物の写し');
    const label = (name || '') + ' ' + url;
    if (BAD_REPO.test(repoOf(url) || url) || ADULT.test(label)) return no('有料・大人向けの置き場');
    const ch = parse(s), n = ch.length;
    if (!n) return no('局がない');
    if ((s.match(/^#(KODIPROP|EXTHTTP|EXTVLCOPT).*(license_key|clearkey|cookie)|^http.*(__hdnea__|listen_key=)/gim) || []).length > Math.max(1, n * 0.05)) return no('鍵を外した有料配信', n);
    const onlyRadio = /radio/i.test(label) && !/tv|video|movie/i.test(label);
    let bad = 0, adult = 0, good = 0, web = 0, eight = 0, radio = 0, mine = 0;
    for (const c of ch) {
      const h = hostOf(c.url), t = cleanTitle(c.title), official = OFFICIAL.test(h);
      if (/^https?:/i.test(c.url) && h) web++;
      if (ADULT.test(c.group) || ADULT.test(c.title)) adult++;
      if (own && own.has(hash(c.url))) mine++;
      if (EXCLUDED_STREAM.test(c.url)) eight++;
      const audio = onlyRadio || /radio|ラジオ|广播/i.test(c.group) || /\.(mp3|aac|ogg|opus|m4a)(\?|$)|icecast|shoutcast|radio/i.test(c.url);
      if (audio) radio++;
      // ラジオ局は自前のサーバーで無料公開するのが普通（番号だけの住所も多い）
      if (audio && !SHADY.test(h) && !POSTED.test(h) && !/\/(live|movie|series)\/[^/]+\/[^/]+\/\d+\.ts$/i.test(c.url)) { good++; continue; }
      if (SHADY.test(h) || (isIP(h) && !(known && known.has(h))) || XTREAM.test(c.url) || (!official && (PAID.test(t) || PAID_JA.test(t)))) { bad++; continue; }
      if (official || (known && !POSTED.test(h) && (known.has(h) || known.has('.' + domainOf(h))))) good++;
    }
    if (n < 5 && !kept) return no('局が少なすぎる', n);
    if (web / n < 0.5) return no('普通の住所で配信していない', n);
    if (adult / n > 0.02) return no('大人向けを含む', n);
    if (eight / n >= 0.5) return no('Web TVに入っている物', n);
    if (!kept && mine / n >= 0.8) return no('Web TVに入っている物の写し', n);
    if (bad / n > 0.03) return no(`有料局の無断配信らしい局が多い（${bad}/${n}）`, n);
    if (good / n < 0.8 && !kept) return no(`正規の配信元と確かめられない局が多い（${n - good}/${n}）`, n);
    return { ok: true, n, radio: radio / n >= 0.7, why: '' };
  }

  // 住所の書き方の違いをそろえる（ダブり防止）
  function canon(url) {
    let u; try { u = new URL(String(url).trim()); } catch { return ''; }
    u.hash = '';
    const p = u.pathname.split('/').filter(Boolean);
    if (/^(www\.)?github\.com$/i.test(u.hostname) && (p[2] === 'raw' || p[2] === 'blob')) { u = new URL('https://raw.githubusercontent.com/' + [p[0], p[1], ...p.slice(3)].join('/')); }
    if (u.hostname === 'raw.githubusercontent.com') { u.pathname = u.pathname.replace(/^(\/[^/]+\/[^/]+)\/refs\/heads\//, '$1/'); u.search = ''; }
    return u.href;
  }
  const rawUrl = (repo, branch, path) => `https://raw.githubusercontent.com/${repo}/${[...branch.split('/'), ...path.split('/')].map(encodeURIComponent).join('/')}`;
  const nameOf = (repo, path) => `${repo.split('/')[1]} / ${path.split('/').pop()}`;
  const isListPath = p => /\.m3u8?$/i.test(p) && !/(^|\/)(node_modules|test|tests|fixtures?|__tests__|testdata|spec|history|historico[^/]*|backups?|old|archives?)\//i.test(p);
  // 1つの置き場に多数ある時、全部入りらしい物から先に読む
  const pathRank = p => p.split('/').length * 2 - (/(^|\/)(index|all|playlist|main|iptv|tv|channels?|full|master|live)[^/]*$/i.test(p) ? 3 : 0);

  /* 新しい順に並べ、同じ住所を1つにまとめる */
  function merge(...groups) {
    const m = new Map();
    for (const g of groups) for (const x of g || []) {
      const k = canon(x.u); if (!k) continue;
      const old = m.get(k); if (!old || String(x.d) > String(old.d)) m.set(k, { ...x, u: k });
    }
    return [...m.values()].sort((a, b) => String(b.d).localeCompare(String(a.d)) || a.u.localeCompare(b.u));
  }

  return { EXCLUDED_REPO, BAD_REPO, ADULT, repoOf, isExcluded, parse, judge, canon, hash, isKept, KEEP_REPO, knownSet, rawUrl, nameOf, isListPath, pathRank, merge, hostOf };
});
