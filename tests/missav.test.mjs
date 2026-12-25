// MissAV 插件夹具测试：mock hg（linkedom 实现 hg.html），不访问真实站点。
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';

const source = await fs.readFile(new URL('../missav.js', import.meta.url), 'utf8');
const manifest = JSON.parse(await fs.readFile(new URL('../manifest.json', import.meta.url), 'utf8'));
const mod = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
const factory = mod.default;

class PluginError extends Error {
  constructor(code, message, extra) { super(message); this.code = code; this.extra = extra; }
}
function wrap(el) {
  if (!el) return null;
  return {
    tag: (el.tagName || '#document').toLowerCase(),
    select: (s) => [...el.querySelectorAll(s)].map(wrap),
    first: (s) => wrap(el.querySelector(s)),
    text: () => (el.textContent || '').replace(/\s+/g, ' '),
    attr: (n) => el.getAttribute(n),
  };
}
const htmlMock = { parse: (html) => wrap(parseHTML(html).document) };

const LIST = `<html><body><div class="grid gap-5">
  <div class="thumbnail group">
    <a href="https://missav.ws/dm63/cn/ssis-123" alt="ssis-123"><img data-src="https://fourhoi.com/11111111-2222-3333-4444-555555555555/cover-n.jpg" src="data:image/gif;base64,x">
    <span class="absolute bottom-1 left-1">中文字幕</span><span class="absolute bottom-1 right-1">2:03:04</span></a>
    <div><a class="text-secondary group-hover:text-primary" href="https://missav.ws/dm63/cn/ssis-123" alt="ssis-123">SSIS-123 测试标题</a></div>
  </div>
  <div class="thumbnail group">
    <a href="/cn/abcd-456-chinese-subtitle" alt="abcd-456-chinese-subtitle"><img data-src="https://fourhoi.com/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee/cover-n.jpg">
    <span class="absolute bottom-1 right-1">45:30</span></a>
    <div><a class="text-secondary" href="/cn/abcd-456-chinese-subtitle" alt="abcd-456-chinese-subtitle">ABCD-456 中字版</a></div>
  </div>
  <div class="thumbnail group">
    <a href="/cn/genres/drama" alt="drama"><img data-src="https://fourhoi.com/x/cover-n.jpg"></a>
    <div><a class="text-secondary" href="/cn/genres/drama" alt="drama">剧情分类不是作品</a></div>
  </div>
</div><a href="/cn/new?page=2">2</a></body></html>`;

const UUID = '123e4567-e89b-12d3-a456-426614174000';
// packer 夹具：0->var 1->hls 2->url，其余词不在词表保持原样
const PACKED = `<script>eval(function(p,a,c,k,e,d){while(c--)if(k[c])p=p.replace(new RegExp('\\\\b'+c.toString(a)+'\\\\b','g'),k[c]);return p}('0 1={2:\\'https://surrit.com/${UUID}/playlist.m3u8\\'};',10,3,'var|hls|url'.split('|'),0,{}))</script>`;
const DETAIL = `<html><head>
  <meta property="og:title" content="SSIS-123 测试标题">
  <meta property="og:image" content="https://fourhoi.com/${UUID}/cover-n.jpg">
  <meta name="description" content="简介文本">
  <link rel="preload" as="image" href="https://fourhoi.com/${UUID}/cover-n.jpg">
</head><body>
  <h1>SSIS-123 测试标题</h1>
  <div class="mb-1 text-secondary break-all line-clamp-none">简介文本</div>
  <div class="space-y-2">
    <div class="text-secondary"><span>发行日期:</span> 2024-05-01</div>
    <div class="text-secondary"><span>时长:</span> 2:03:04</div>
    <div class="text-secondary"><span>女优:</span> <a href="/cn/actresses/test-actress">测试女优</a></div>
    <div class="text-secondary"><span>类型:</span> <a href="/cn/genres/drama">剧情</a> <a href="/cn/genres/hd">高清</a></div>
  </div>
  ${PACKED}
  <div class="grid gap-5"><div class="thumbnail group">
    <a href="/cn/xyz-789" alt="xyz-789"><img data-src="https://fourhoi.com/${UUID}/cover-n.jpg"><span class="absolute bottom-1 right-1">1:00:00</span></a>
    <div><a class="text-secondary" href="/cn/xyz-789" alt="xyz-789">XYZ-789 相关推荐</a></div>
  </div></div>
</body></html>`;

function setup(routes) {
  const store = new Map();
  const calls = [];
  const api = factory({
    PluginError,
    endpoint: { current: null },
    settings: { get: () => undefined },
    log: { info() {}, warn() {}, error() {}, debug() {} },
    html: htmlMock,
    storage: {
      get: async (k) => store.get(k),
      set: async (k, v) => store.set(k, v),
      delete: async (k) => store.delete(k),
    },
    http: {
      fetch: async (req) => {
        calls.push(req.url);
        for (const [match, resp] of routes) {
          if (req.url.includes(match)) return resp;
        }
        return { ok: false, status: 404, data: 'not found', headers: {}, setCookies: [], fromCache: false };
      },
    },
  });
  return { api, store, calls };
}
const ok = (data) => ({ ok: true, status: 200, data, headers: {}, setCookies: [], fromCache: false });

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log('ok -', name); };

// meta / manifest 一致性
check('meta 与 manifest 一致', () => {
  assert.equal(mod.meta.id, 'missav');
  assert.equal(mod.meta.mature, true);
  assert.equal(manifest.plugins[0].id, mod.meta.id);
  assert.equal(manifest.plugins[0].version, mod.meta.version);
  assert.equal(manifest.plugins[0].url, 'missav.js');
  assert.ok(Buffer.byteLength(source) < 2 * 1024 * 1024);
  assert.ok(!/^\s*import\s/m.test(source), '不得有外部 import');
});

{
  const h = setup([['/cn/new', ok(LIST)], ['/cn/search/', ok(LIST)]]);
  const page = await h.api.catalog.list({ categoryId: 'new' }, {});
  check('catalog 列表解析+去分类卡+分页', () => {
    assert.equal(page.items.length, 2);
    assert.equal(page.items[0].id, 'ssis-123');
    assert.equal(page.items[0].durationSec, 7384);
    assert.equal(page.items[0].badge, '中文字幕');
    assert.match(page.items[0].cover, /fourhoi\.com/);
    assert.equal(page.items[1].id, 'abcd-456-chinese-subtitle');
    assert.equal(page.next, '2');
  });
  const cats = h.api.catalog.getCategories();
  check('catalog 分类与排序/过滤', () => {
    assert.ok(cats.some((c) => c.id === 'chinese-subtitle'));
    assert.ok(cats[0].sorts.some((s) => s.id === 'today_views'));
    assert.ok(cats[0].filters[0].options.some((o) => o.id === 'chinese-subtitle'));
  });
  const found = await h.api.search.search({ query: 'ssis 123', filters: { filter: ['chinese-subtitle'] } }, {});
  check('search URL 编码与 filters', () => {
    assert.equal(found.items.length, 2);
    assert.ok(h.calls.at(-1).includes('/cn/search/ssis+123'));
    assert.ok(h.calls.at(-1).includes('filters=chinese-subtitle'));
  });
  check('matchUrl', () => {
    assert.deepEqual(h.api.media.matchUrl({ url: 'https://missav.ws/cn/ssis-123' }),
      { mediaId: 'ssis-123', episodeId: 'main' });
    assert.equal(h.api.media.matchUrl({ url: 'https://missav.ws/cn/genres/drama' }), null);
  });
}

{
  const h = setup([['/cn/ssis-123', ok(DETAIL)]]);
  const detail = await h.api.media.getDetail({ id: 'ssis-123' }, {});
  check('详情解析', () => {
    assert.equal(detail.title, 'SSIS-123 测试标题');
    assert.equal(detail.year, 2024);
    assert.equal(detail.durationSec, 7384);
    assert.deepEqual(detail.tags, ['剧情', '高清']);
    assert.equal(detail.people[0].name, '测试女优');
    assert.equal(detail.related[0].id, 'xyz-789');
    assert.equal(detail.playlists[0].episodes[0].id, 'main');
  });
  const play = await h.api.media.resolvePlayback({ mediaId: 'ssis-123', episodeId: 'main', reason: 'play' }, {});
  check('packer 解包抽 m3u8（走详情缓存）', () => {
    assert.equal(play.streams[0].url, `https://surrit.com/${UUID}/playlist.m3u8`);
    assert.equal(play.streams[0].format, 'hls');
    assert.equal(play.streams[0].headers.Referer, 'https://missav.ws/cn/ssis-123');
    assert.equal(h.calls.filter((u) => u.includes('/cn/ssis-123')).length, 1, '详情后播放应命中缓存不重复抓详情');
  });
  const refreshed = await h.api.media.resolvePlayback({ mediaId: 'ssis-123', episodeId: 'main', reason: 'refresh' }, {});
  check('refresh 重新抓详情', () => {
    assert.equal(refreshed.streams[0].url, `https://surrit.com/${UUID}/playlist.m3u8`);
    assert.equal(h.calls.filter((u) => u.includes('/cn/ssis-123')).length, 2);
  });
}

{
  // 明文多画质 + 封面 uuid 兜底
  const plain = DETAIL.replace(PACKED,
    `<script>var source1280='https://surrit.com/${UUID}/1280x720/video.m3u8';var source='https://surrit.com/${UUID}/playlist.m3u8';</script>`);
  const h = setup([['/cn/ssis-123', ok(plain)]]);
  const play = await h.api.media.resolvePlayback({ mediaId: 'ssis-123', episodeId: 'main', reason: 'play' }, {});
  check('明文 m3u8 主列表优先', () => {
    assert.match(play.streams[0].url, /playlist\.m3u8$/);
    assert.equal(play.streams[1].label, '720P');
  });
  const noScript = DETAIL.replace(PACKED, '');
  const h2 = setup([['/cn/ssis-123', ok(noScript)]]);
  const play2 = await h2.api.media.resolvePlayback({ mediaId: 'ssis-123', episodeId: 'main', reason: 'play' }, {});
  check('封面 uuid 兜底拼接', () => {
    assert.equal(play2.streams[0].url, `https://surrit.com/${UUID}/playlist.m3u8`);
  });
}


{
  // 真实 packer 词表形式：uuid 各段逆序藏在 symtab
  const symtab = `<script>eval(function(p,a,c,k,e,d){}('0',10,10,'m3u8|0469e7e38d84|9343|488f|4161|88c7e9f6|com|surrit|https|video'.split('|'),0,{}))</script>`;
  const h = setup([['/cn/ssis-123', ok(DETAIL.replace(PACKED, symtab))]]);
  const play = await h.api.media.resolvePlayback({ mediaId: 'ssis-123', episodeId: 'main', reason: 'play' }, {});
  check('packer 词表逆序拼 playlist', () => {
    assert.equal(play.streams[0].url, 'https://surrit.com/88c7e9f6-4161-488f-9343-0469e7e38d84/playlist.m3u8');
    assert.equal(play.streams[0].headers.Origin, 'https://missav.ws');
  });
  check('dm 前缀归一化 + matchUrl', () => {
    assert.deepEqual(h.api.media.matchUrl({ url: 'https://missav.ws/dm247/cn/ssis-960-uncensored-leak' }),
      { mediaId: 'ssis-960-uncensored-leak', episodeId: 'main' });
  });
}

{
  const challenge = { ok: false, status: 403, data: '<title>Just a moment...</title>', headers: {}, setCookies: [], fromCache: false };
  const h = setup([['/cn/', challenge]]);
  await assert.rejects(h.api.catalog.list({ categoryId: 'new' }, {}),
    (e) => e.code === 'INTERACTION_REQUIRED' && /所有线路都被拦截/.test(e.message));
  passed++; console.log('ok - 403 挑战明确报错不吞空列表');
  await assert.rejects(h.api.home.getSections({}, {}), (e) => e.code === 'INTERACTION_REQUIRED');
  passed++; console.log('ok - 首页 403 上抛');
}

{
  const h = setup([['/cn/', ok(LIST)]]);
  const home = await h.api.home.getSections({}, {});
  check('home 分区', () => {
    assert.equal(home.items.length, 4);
    assert.equal(home.items[0].imageAspect, 'landscape');
    assert.ok(home.items[0].items.length >= 2);
  });
  const more = await h.api.home.listSection({ sectionId: 'today-hot', cursor: '2' }, {});
  check('home listSection 分页', () => {
    assert.ok(h.calls.at(-1).includes('/cn/today-hot?page=2'));
    assert.equal(more.items.length, 2);
  });
}


{
  // missav.ws 451 地区过滤时自动切 missav.ai 并记住线路
  const blocked = { ok: false, status: 451, data: 'Unavailable For Legal Reasons', headers: {}, setCookies: [], fromCache: false };
  const h = setup([['missav.ws', blocked], ['missav.ai', ok(LIST)]]);
  const page = await h.api.catalog.list({ categoryId: 'new' }, {});
  check('451 自动切换镜像', () => {
    assert.equal(page.items.length, 2);
    assert.equal(h.store.get('base'), 'https://missav.ai');
    assert.ok(h.calls[0].startsWith('https://missav.ws/'));
    assert.ok(h.calls[1].startsWith('https://missav.ai/'));
  });
  const again = await h.api.catalog.list({ categoryId: 'new' }, {});
  check('记住可用镜像不再先撞主站', () => {
    assert.equal(again.items.length, 2);
    assert.ok(h.calls.at(-1).startsWith('https://missav.ai/'));
  });
}


{
  // 播放前实测清单：surrit 清单可拉到时只返回实测通过的请求头
  const h = setup([['/cn/ssis-123', ok(DETAIL)], ['surrit.com', ok('#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1\n720p.m3u8')]]);
  const play = await h.api.media.resolvePlayback({ mediaId: 'ssis-123', episodeId: 'main', reason: 'play' }, {});
  check('播放前实测清单通过', () => {
    assert.equal(play.streams[0].url, `https://surrit.com/${UUID}/playlist.m3u8`);
    assert.equal(play.streams[0].headers.Referer, 'https://missav.ws/cn/ssis-123');
    assert.equal(h.calls.filter((u) => u.includes('surrit.com')).length, 1, '第一组请求头通过就不继续试');
  });
}

console.log(`\n${passed} cases passed (fixture only, no live site)`);
