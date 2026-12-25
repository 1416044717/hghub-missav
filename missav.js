// MissAV — HGhub (HPP 1.0) 单文件数据源插件
// 首页分区 / 分类 / 搜索 / 详情 / HLS 播放。id 为站内 slug（不含 /cn/ 前缀），
// 带 -chinese-subtitle / -uncensored-leak 等后缀的版本按站内原样作为独立条目。
export const meta = {
  id: 'missav',
  name: 'MissAV',
  version: '1.0.2',
  protocol: 1,
  description: 'MissAV（missav.ws）：首页分区、分类、搜索、详情与 HLS 播放。站点有 Cloudflare 防护，当前网络被拦截时会明确报错，可换网络或线路重试。',
  author: 'wei',
  kind: 'source',
  mature: true,
  linkDomains: ['missav.ws', 'missav.ai', 'missav123.com', 'missav.live'],
  defaultHeaders: {
    Referer: 'https://missav.ws/',
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  },
  timeouts: { read: 25, playback: 35 },
};

const SITE = 'https://missav.ws';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const LANG = 'cn';
// 镜像线路：missav.ws 在部分地区被过滤（HTTP 451，如日本/台湾节点），自动切换到可用镜像
const MIRRORS = [
  { id: 'ws', label: 'missav.ws（主站）', url: 'https://missav.ws' },
  { id: 'ai', label: 'missav.ai（镜像）', url: 'https://missav.ai' },
  { id: '123', label: 'missav123.com（镜像）', url: 'https://missav123.com' },
  { id: 'live', label: 'missav.live（镜像）', url: 'https://missav.live' },
];

// 固定栏目：path 为 /cn/ 之后的站内路径。运行时不全量抓 genres/actresses，避免慢与触发风控。
const CATEGORIES = [
  { id: 'new', label: '所有影片' },
  { id: 'release', label: '新作发行' },
  { id: 'today-hot', label: '今日热门' },
  { id: 'weekly-hot', label: '本周热门' },
  { id: 'monthly-hot', label: '本月热门' },
  { id: 'chinese-subtitle', label: '中文字幕' },
  { id: 'uncensored-leak', label: '无码流出' },
  { id: 'english-subtitle', label: '英文字幕' },
  { id: 'madou', label: '麻豆传媒' },
];
const HOME_SECTIONS = [
  { id: 'today-hot', title: '今日热门' },
  { id: 'new', title: '最近更新' },
  { id: 'chinese-subtitle', title: '中文字幕' },
  { id: 'uncensored-leak', title: '无码流出' },
];
const SORTS = [
  { id: 'published_at', label: '最近更新' },
  { id: 'released_at', label: '发行日期' },
  { id: 'today_views', label: '今日浏览' },
  { id: 'weekly_views', label: '本周浏览' },
  { id: 'monthly_views', label: '本月浏览' },
  { id: 'views', label: '总浏览' },
  { id: 'saved', label: '收藏数' },
];
const FILTERS = [{
  id: 'filter', label: '过滤',
  options: [
    { id: '', label: '全部' },
    { id: 'chinese-subtitle', label: '中文字幕' },
    { id: 'english-subtitle', label: '英文字幕' },
    { id: 'individual', label: '单人作品' },
    { id: 'multiple', label: '多人作品' },
  ],
}];
// 单段路径里这些是栏目/功能页，不是作品 slug。
const RESERVED = {};
('new release today-hot weekly-hot monthly-hot chinese-subtitle uncensored-leak english-subtitle ' +
 'genres actresses makers labels series search login signup playlists settings account ranking madou ' +
 'siro luxu gana maan scute ara fc2 heyzo tokyohot 1pondo caribbeancom caribbeancompr 10musume ' +
 'pacopacomama gachinco xxxav marriedslash naughty4610 naughty0930 twav furuke saved vip dm')
 .split(' ').forEach(function (s) { RESERVED[s] = true; });

export default function (hg) {
  let activeBase = '';
  let baseLoaded = false;
  function origin() {
    if (activeBase) return activeBase;
    const cur = hg.endpoint && hg.endpoint.current;
    if (cur && typeof cur.url === 'string' && cur.url) return cur.url.replace(/\/$/, '');
    return SITE;
  }
  async function rememberBase(base) {
    activeBase = base;
    try { await hg.storage.set('base', base); } catch (e) { /* 忽略 */ }
  }
  async function loadBase() {
    if (baseLoaded) return;
    baseLoaded = true;
    try {
      const saved = await hg.storage.get('base');
      if (typeof saved === 'string' && MIRRORS.some(function (m) { return m.url === saved; })) {
        activeBase = saved;
      }
    } catch (e) { /* 忽略 */ }
  }
  function fail(code, message, extra) { throw new hg.PluginError(code, message, extra); }
  function pageOf(cursor) {
    const n = parseInt(cursor || '1', 10);
    return Number.isFinite(n) && n > 0 ? n : 1;
  }
  function absUrl(href) {
    if (!href) return '';
    href = String(href).trim();
    if (!href || href.indexOf('data:') === 0) return '';
    if (/^https?:\/\//i.test(href)) return href;
    if (href.indexOf('//') === 0) return 'https:' + href;
    return origin() + (href.charAt(0) === '/' ? href : '/' + href);
  }
  // href -> 作品 id（/cn/ 之后的相对路径）；不是作品页返回 ''
  function slugOf(href) {
    if (!href) return '';
    let path = String(href).trim();
    try { path = new URL(absUrl(path)).pathname; } catch (e) { /* 用原样 */ }
    // 站内链接带随机 /dm{数字}/ 前缀（实测 /dm63/cn/ssis-960-uncensored-leak），先剥掉再匹配
    path = decodeURIComponent(path).replace(/^\/dm\d+(?=\/)/, '').replace(/\/$/, '');
    const m = path.match(new RegExp('^/' + LANG + '/(.+)$'));
    if (!m) return '';
    const slug = m[1].toLowerCase();
    const first = slug.split('/')[0];
    if (RESERVED[slug] || RESERVED[first] && slug.indexOf('/') >= 0 && first !== 'dm') {
      // genres/xxx、actresses/xxx 等是分类页；dm13/xxx 是历史前缀作品页，保留完整相对路径
      if (!/^dm\d+\//.test(slug)) return '';
    }
    if (slug.indexOf('search/') === 0) return '';
    return slug;
  }
  function parseDuration(text) {
    const m = String(text || '').trim().match(/^(?:(\d+):)?([0-5]?\d):([0-5]\d)$/);
    if (!m) return 0;
    return (m[1] ? parseInt(m[1], 10) * 3600 : 0) + parseInt(m[2], 10) * 60 + parseInt(m[3], 10);
  }
  function isChallenge(status, html) {
    if (status === 403 || status === 451 || status === 503) return true;
    const head = String(html || '').slice(0, 6000);
    return /Just a moment|cf-challenge|challenge-platform|Attention Required|cdn-cgi\/challenge/i.test(head);
  }

  async function fetchHtml(url, ctx, opts) {
    opts = opts || {};
    await loadBase();
    let path = url;
    try { const u = new URL(url); path = u.pathname + u.search; } catch (e) { /* 用原样 */ }
    const bases = [origin()].concat(MIRRORS.map(function (m) { return m.url; })
      .filter(function (b) { return b !== origin(); }));
    let lastStatus = 0;
    for (let i = 0; i < bases.length; i++) {
      const base = bases[i];
      const res = await hg.http.fetch({
        url: base + path,
        headers: {
          'User-Agent': UA,
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.6',
          Referer: base + '/' + LANG + '/',
        },
        responseType: 'text',
        timeoutMs: 20000,
        retry: 1,
        maxBytes: 8 * 1024 * 1024,
        signal: ctx && ctx.signal,
      });
      if (isChallenge(res.status, res.data)) { lastStatus = res.status; continue; }
      if (res.status === 404) {
        if (opts.notFound) fail('NOT_FOUND', '内容不存在或已下架');
        fail('UPSTREAM_ERROR', '页面不存在（HTTP 404）');
      }
      if (res.status === 429) fail('RATE_LIMITED', '请求过于频繁，稍后再试', { retryAfterSec: 60 });
      if (!res.ok) { lastStatus = res.status; continue; }
      if (base !== origin()) await rememberBase(base);
      return res.data;
    }
    fail('INTERACTION_REQUIRED',
      'MissAV 所有线路都被拦截（HTTP ' + lastStatus + '）。451 多为地区过滤：换个 VPN 节点地区（避开日本/台湾节点）后重试');
  }

  function listUrl(path, page, extra) {
    let url = origin() + '/' + LANG + '/' + path.replace(/^\//, '');
    const q = [];
    if (page > 1) q.push('page=' + page);
    if (extra) {
      if (extra.sort) q.push('sort=' + encodeURIComponent(extra.sort));
      if (extra.filter) q.push('filters=' + encodeURIComponent(extra.filter));
    }
    return q.length ? url + '?' + q.join('&') : url;
  }
  function hasNext(html, page) {
    // 分页控件是上一页/下一页链接 + 页码框 + "/ 总页数"，无数字页码列（实测 12 条/页）
    if (/rel=["']next["']/.test(html)) return true;
    return new RegExp('page=' + (page + 1) + '(?![0-9])').test(html);
  }
  function coverOf(id) {
    // 实测封面 d.surrit.com/{slug}/cover-t.jpg，slug 含变体后缀，可直接拼
    return id && id.indexOf('/') < 0 ? 'https://d.surrit.com/' + id + '/cover-t.jpg' : '';
  }

  function cardFrom(node) {
    const titleLink = node.first('a.text-secondary') || node.first('a[alt]');
    if (!titleLink) return null;
    const href = titleLink.attr('href');
    // href 存在时只认 href：分类卡的 alt 也是个 slug，拿它兜底会把分类页误当作品
    const id = href ? slugOf(href) : slugOf('/' + LANG + '/' + (titleLink.attr('alt') || ''));
    const title = (titleLink.text() || '').trim();
    if (!id || !title) return null;
    const img = node.first('img');
    const cover = (img ? absUrl(img.attr('data-src') || img.attr('src')) : '') || coverOf(id);
    const durNode = node.first('.right-1') || node.first('span.absolute');
    const durationSec = durNode ? parseDuration(durNode.text()) : 0;
    const badgeNode = node.first('.left-1');
    const badge = badgeNode ? badgeNode.text().trim().slice(0, 8) : '';
    const item = { id: id, title: title, type: 'movie' };
    if (cover) { item.cover = cover; item.backdrop = cover; }
    if (durationSec) item.durationSec = durationSec;
    if (badge) item.badge = badge;
    return item;
  }

  function parseCards(html) {
    const doc = hg.html.parse(html);
    const items = [];
    const seen = {};
    let nodes = doc.select('.thumbnail');
    if (!nodes.length) nodes = doc.select('div:has(> a.text-secondary)');
    for (let i = 0; i < nodes.length; i++) {
      const item = cardFrom(nodes[i]);
      if (!item || seen[item.id]) continue;
      seen[item.id] = true;
      items.push(item);
      if (items.length >= 100) break;
    }
    if (!items.length) {
      // 兜底：直接扫标题链接（卡片容器类名变化时仍能出列表，只是没有时长/角标）
      const links = doc.select('a.text-secondary');
      for (let i = 0; i < links.length; i++) {
        const id = slugOf(links[i].attr('href'));
        const title = (links[i].text() || '').trim();
        if (!id || !title || seen[id]) continue;
        seen[id] = true;
        items.push({ id: id, title: title, type: 'movie' });
        if (items.length >= 100) break;
      }
    }
    return items;
  }

  async function loadList(path, page, ctx, extra) {
    const html = await fetchHtml(listUrl(path, page, extra), ctx);
    const items = parseCards(html);
    if (!items.length && page === 1 && !/search/.test(path)) {
      fail('UPSTREAM_CHANGED', '列表解析为空，MissAV 页面结构可能已变化');
    }
    return { items: items, next: items.length && hasNext(html, page) ? String(page + 1) : null };
  }

  // ---- 播放链提取：明文 m3u8 > packer 安全解包后抽取 > 封面 uuid 拼接兜底 ----
  function collectM3u8(text, out, seen) {
    if (!text) return;
    const clean = String(text).replace(/\\\//g, '/');
    const re = /https?:\/\/[^\s"'<>\\]+\.m3u8(?:\?[^\s"'<>\\]*)?/g;
    let m;
    while ((m = re.exec(clean)) !== null) {
      const url = m[0];
      if (!seen[url]) { seen[url] = true; out.push(url); }
    }
  }
  // 读取 JS 字符串字面量（单/双引号），返回 {value, end}；失败返回 null
  function readString(s, i) {
    const quote = s.charAt(i);
    if (quote !== "'" && quote !== '"') return null;
    let out = '';
    for (let j = i + 1; j < s.length; j++) {
      const c = s.charAt(j);
      if (c === '\\') {
        const n = s.charAt(j + 1);
        if (n === 'n') out += '\n';
        else if (n === 'r') out += '\r';
        else if (n === 't') out += '\t';
        else if (n === 'x') { out += String.fromCharCode(parseInt(s.substr(j + 2, 2), 16) || 0); j += 2; }
        else if (n === 'u') { out += String.fromCharCode(parseInt(s.substr(j + 2, 4), 16) || 0); j += 4; }
        else out += n;
        j++;
      } else if (c === quote) {
        return { value: out, end: j + 1 };
      } else out += c;
    }
    return null;
  }
  // 静态还原 Dean Edwards packer，不 eval 上游代码
  function unpackPacker(block) {
    try {
      // 形如 }('payload',radix,count,'symtab'.split('|'),0,{})
      const marker = block.lastIndexOf("}(");
      if (marker < 0) return '';
      let i = marker + 2;
      while (/\s/.test(block.charAt(i))) i++;
      const payload = readString(block, i);
      if (!payload) return '';
      i = payload.end;
      const nums = block.slice(i).match(/^\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*/);
      if (!nums) return '';
      const radix = parseInt(nums[1], 10);
      const count = parseInt(nums[2], 10);
      i += nums[0].length;
      const sym = readString(block, i);
      if (!sym || radix < 2 || radix > 62 || count <= 0 || count > 100000) return '';
      const words = sym.value.split('|');
      const dict = {};
      function encode(n) {
        const head = n < radix ? '' : encode(Math.floor(n / radix));
        const digit = n % radix;
        return head + (digit > 35 ? String.fromCharCode(digit + 29) : digit.toString(36));
      }
      for (let k = 0; k < count; k++) dict[encode(k)] = words[k] || encode(k);
      return payload.value.replace(/\b\w+\b/g, function (w) {
        return Object.prototype.hasOwnProperty.call(dict, w) ? dict[w] : w;
      });
    } catch (e) { return ''; }
  }
  function extractStreamUrls(html) {
    const out = [];
    const seen = {};
    const text = String(html);
    // 1) packer 词表直读：'m3u8|{uuid 各段逆序}|com|surrit|https|video'，逆序拼回 playlist
    //    页面可能有多个 packer（正片/预告/广告），全部收集，播放前逐个实测
    const packedRe = /'m3u8(.*?)video/g;
    let packed;
    while ((packed = packedRe.exec(text)) !== null && out.length < 4) {
      const parts = packed[1].split('|').reverse();
      if (parts.length >= 9) {
        const uuid = [parts[4], parts[5], parts[6], parts[7], parts[8]].join('-');
        if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(uuid)) {
          const url = 'https://surrit.com/' + uuid.toLowerCase() + '/playlist.m3u8';
          if (!seen[url]) { seen[url] = true; out.push(url); }
        }
      }
    }
    // 2) 明文 m3u8
    collectM3u8(text, out, seen);
    // 3) packer 安全解包后抽取
    const scripts = text.match(/eval\(function\(p,a,c,k,e,[dr]\)[\s\S]*?<\/script>/g) || [];
    for (let i = 0; i < scripts.length && i < 8; i++) {
      collectM3u8(unpackPacker(scripts[i]), out, seen);
    }
    // 4) surrit uuid 出现在 seek 缩略图等地址里，反推 playlist
    const surritRe = /surrit\.com\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\//gi;
    let sm;
    while ((sm = surritRe.exec(text)) !== null && out.length < 6) {
      const url = 'https://surrit.com/' + sm[1].toLowerCase() + '/playlist.m3u8';
      if (!seen[url]) { seen[url] = true; out.push(url); }
    }
    if (!out.length) {
      // 5) 最后兜底：旧封面 fourhoi/{uuid}/ 与视频 surrit/{uuid}/ 历史上同 uuid（不保证）
      const cover = text.match(/fourhoi\.com\/([0-9a-f-]{36})\//i);
      if (cover) out.push('https://surrit.com/' + cover[1].toLowerCase() + '/playlist.m3u8');
    }
    out.sort(function (a, b) {
      const rank = function (u) {
        if (/playlist\.m3u8/.test(u)) return 0;
        const h = u.match(/(\d{3,4})x(\d{3,4})/);
        return h ? 10000 - parseInt(h[2], 10) : 5000;
      };
      return rank(a) - rank(b);
    });
    return out.slice(0, 16);
  }
  function headerSets(id) {
    const base = origin();
    const detail = base + '/' + LANG + '/' + id;
    // 浏览器里播放器拉清单时 Referer 是详情页、Origin 是站点；CDN 可能按此校验
    return [
      { Referer: detail, Origin: base, 'User-Agent': UA },
      { Referer: base + '/', Origin: base, 'User-Agent': UA },
      { Referer: 'https://missav.ws/', Origin: 'https://missav.ws', 'User-Agent': UA },
      { Referer: detail, 'User-Agent': UA },
      { 'User-Agent': UA },
    ];
  }
  function streamOf(url, headers, label) {
    const h = url.match(/(\d{3,4})x(\d{3,4})/);
    const stream = { url: url, format: 'hls', headers: headers };
    if (label) stream.label = label;
    else if (/playlist\.m3u8/.test(url)) stream.label = '自动';
    else if (h) stream.label = h[2] + 'P';
    if (h) stream.height = parseInt(h[2], 10);
    return stream;
  }
  async function probePlaylist(url, headers, ctx) {
    try {
      const res = await hg.http.fetch({
        url: url, headers: headers, responseType: 'text',
        timeoutMs: 8000, retry: 0, maxBytes: 512 * 1024,
        signal: ctx && ctx.signal,
      });
      return !!(res.ok && typeof res.data === 'string' && res.data.indexOf('#EXTM3U') >= 0);
    } catch (e) { return false; }
  }
  // 返回播放地址前先实测清单：逐个候选地址 × 请求头组合，挑能拉到的；
  // 全部测不通也照常返回（播放器网络与插件可能不同），并把不同请求头作为备用流
  async function verifiedStreams(urls, id, ctx) {
    const sets = headerSets(id);
    const candidates = urls.slice(0, 4);
    for (let i = 0; i < candidates.length; i++) {
      for (let j = 0; j < sets.length; j++) {
        if (await probePlaylist(candidates[i], sets[j], ctx)) {
          const streams = [streamOf(candidates[i], sets[j])];
          candidates.forEach(function (u, k) {
            if (k !== i) streams.push(streamOf(u, sets[j], /playlist\.m3u8/.test(u) ? '备用' + k : undefined));
          });
          return streams;
        }
      }
    }
    const streams = [];
    candidates.forEach(function (u, k) {
      streams.push(streamOf(u, sets[0], k === 0 || !/playlist\.m3u8/.test(u) ? undefined : '备用' + k));
    });
    sets.slice(1).forEach(function (headers, j) {
      streams.push(streamOf(candidates[0], headers, '备用头' + (j + 1)));
    });
    return streams;
  }
  async function cacheStreams(id, urls) {
    try { await hg.storage.set('play:' + id, { urls: urls, at: Date.now() }, { ttlSec: 600 }); } catch (e) { /* 缓存失败不影响播放 */ }
  }
  async function cachedStreams(id) {
    try {
      const v = await hg.storage.get('play:' + id);
      if (v && Array.isArray(v.urls) && v.urls.length && Date.now() - v.at < 600000) return v.urls;
    } catch (e) { /* 忽略 */ }
    return null;
  }

  function metaContent(doc, selector) {
    const node = doc.first(selector);
    return node ? (node.attr('content') || '').trim() : '';
  }

  async function loadDetail(id, ctx) {
    const html = await fetchHtml(origin() + '/' + LANG + '/' + id, ctx, { notFound: true });
    const doc = hg.html.parse(html);
    const h1 = doc.first('h1');
    const title = (h1 && h1.text().trim()) ||
      metaContent(doc, 'meta[property="og:title"]') || id.toUpperCase();
    const coverLink = doc.first('link[as="image"]');
    const poster = doc.first('video[data-poster]');
    const cover = absUrl(metaContent(doc, 'meta[property="og:image"]') ||
      (poster && poster.attr('data-poster')) ||
      (coverLink && coverLink.attr('href')) || '') || coverOf(id);
    const descNode = doc.first('div.mb-1.text-secondary');
    const description = (descNode && descNode.text().trim()) ||
      metaContent(doc, 'meta[name="description"]') ||
      metaContent(doc, 'meta[property="og:description"]');

    const tags = [];
    const people = [];
    let year = 0;
    let durationSec = 0;
    const ogDate = metaContent(doc, 'meta[property="og:video:release_date"]');
    const ogYear = ogDate.match(/(19|20)\d{2}/);
    if (ogYear) year = parseInt(ogYear[0], 10);
    const ogDuration = parseInt(metaContent(doc, 'meta[property="og:video:duration"]'), 10);
    if (ogDuration > 0) durationSec = ogDuration;
    if (!durationSec) {
      const plyrTime = doc.first('.plyr__time--duration');
      if (plyrTime) durationSec = parseDuration(plyrTime.text());
    }
    const rows = doc.select('.space-y-2 .text-secondary');
    for (let i = 0; i < rows.length; i++) {
      const labelNode = rows[i].first('span');
      const label = labelNode ? labelNode.text().replace(/[:：]/g, '').trim() : '';
      const links = rows[i].select('a');
      const values = [];
      for (let j = 0; j < links.length; j++) {
        const t = links[j].text().trim();
        if (t) values.push(t);
      }
      const raw = rows[i].text().replace(label, '').replace(/^[:：\s]+/, '').trim();
      if (/女优|女優|演员|演員/.test(label)) {
        values.forEach(function (name) { people.push({ name: name, role: '女优' }); });
      } else if (/类型|類型|标签|標籤|类别|類別/.test(label)) {
        values.forEach(function (t) { if (t.length <= 30 && tags.indexOf(t) < 0) tags.push(t); });
      } else if (/发行日期|發行日期|日期/.test(label)) {
        const y = raw.match(/(19|20)\d{2}/);
        if (y) year = parseInt(y[0], 10);
      } else if (/时长|時長|长度|長度/.test(label)) {
        durationSec = parseDuration(raw) || (parseInt(raw, 10) > 0 ? parseInt(raw, 10) * 60 : 0);
      } else if (/片商|发行商|發行商|厂商|廠商|系列|导演|導演/.test(label)) {
        values.forEach(function (t) { if (t.length <= 30 && tags.indexOf(t) < 0) tags.push(t); });
      }
    }
    if (!tags.length) {
      const genreLinks = doc.select('a[href*="/' + LANG + '/genres/"]');
      for (let i = 0; i < genreLinks.length && tags.length < 20; i++) {
        const t = genreLinks[i].text().trim();
        if (t && t.length <= 30 && tags.indexOf(t) < 0) tags.push(t);
      }
    }

    const urls = extractStreamUrls(html);
    if (urls.length) await cacheStreams(id, urls);

    const related = parseCards(html).filter(function (item) { return item.id !== id; }).slice(0, 12);
    const detail = {
      id: id, title: title, type: 'movie',
      playlists: [{ id: 'main', label: 'MissAV', episodes: [{ id: 'main', index: 1, label: '正片' }] }],
    };
    if (cover) { detail.cover = cover; detail.backdrop = cover; }
    if (description) detail.description = description.slice(0, 5000);
    if (tags.length) detail.tags = tags.slice(0, 20);
    if (people.length) detail.people = people;
    if (year) detail.year = year;
    if (durationSec) detail.durationSec = durationSec;
    if (related.length) detail.related = related;
    return detail;
  }

  return {
    endpoints: {
      list: function () { return MIRRORS.slice(); },
    },
    home: {
      getSections: async function (params, ctx) {
        const sections = await Promise.all(HOME_SECTIONS.map(async function (section) {
          try {
            const page = await loadList(section.id, 1, ctx);
            return {
              id: section.id, title: section.title, layout: 'grid',
              imageAspect: 'landscape', items: page.items.slice(0, 24),
              more: !!page.next,
            };
          } catch (e) {
            if (e && e.code === 'INTERACTION_REQUIRED') throw e;
            return { id: section.id, title: section.title, layout: 'grid', imageAspect: 'landscape', items: [] };
          }
        }));
        const items = sections.filter(function (s) { return s.items.length; });
        if (!items.length) fail('UPSTREAM_CHANGED', '首页分区解析为空，MissAV 页面结构可能已变化');
        return { items: items, next: null };
      },
      listSection: function (params, ctx) {
        return loadList(params.sectionId, pageOf(params.cursor), ctx);
      },
    },
    catalog: {
      getCategories: function () {
        return CATEGORIES.map(function (c) {
          return { id: c.id, label: c.label, filters: FILTERS, sorts: SORTS };
        });
      },
      list: function (params, ctx) {
        const filter = params.filters && params.filters.filter && params.filters.filter[0];
        return loadList(params.categoryId, pageOf(params.cursor), ctx, {
          sort: params.sort || '', filter: filter || '',
        });
      },
    },
    search: {
      getFilters: function () { return FILTERS; },
      search: async function (params, ctx) {
        const query = String(params.query || '').trim();
        if (!query) return { items: [], next: null };
        // 直接粘贴作品链接/番号 slug 时也能搜到：先按 slug 直达验证不了就走站内搜索
        const page = pageOf(params.cursor);
        const filter = params.filters && params.filters.filter && params.filters.filter[0];
        // 站内搜索用 + 组合多关键字
        const keyword = encodeURIComponent(query.replace(/\s+/g, '+')).replace(/%2B/g, '+');
        const html = await fetchHtml(
          listUrl('search/' + keyword, page, { filter: filter || '' }), ctx);
        const items = parseCards(html);
        return { items: items, next: items.length && hasNext(html, page) ? String(page + 1) : null };
      },
    },
    media: {
      matchUrl: function (params) {
        const id = slugOf(params.url);
        return id ? { mediaId: id, episodeId: 'main' } : null;
      },
      getDetail: function (params, ctx) { return loadDetail(params.id, ctx); },
      resolvePlayback: async function (params, ctx) {
        if (params.reason !== 'refresh') {
          const cached = await cachedStreams(params.mediaId);
          if (cached) return { streams: await verifiedStreams(cached, params.mediaId, ctx) };
        }
        const html = await fetchHtml(
          origin() + '/' + LANG + '/' + params.mediaId, ctx, { notFound: true });
        const urls = extractStreamUrls(html);
        if (!urls.length) {
          fail('UPSTREAM_CHANGED', '未找到播放地址，MissAV 播放器结构可能已变化');
        }
        await cacheStreams(params.mediaId, urls);
        return { streams: await verifiedStreams(urls, params.mediaId, ctx) };
      },
    },
  };
}
