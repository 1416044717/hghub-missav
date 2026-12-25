# MissAV — HGhub 订阅源

[HGhub](https://github.com/Minireel/HGhub)（HPP 1.0）单文件数据源插件，把
[missav.ws](https://missav.ws) 接入播放器：首页分区、分类、搜索、详情与 HLS 播放。

## 订阅

在 HGhub「插件中心 → 导入与订阅」里粘贴订阅地址：

```
https://raw.githubusercontent.com/1416044717/hghub-missav/main/manifest.json
```

也可以单独导入 `missav.js` 文件。插件标记为成人内容（`mature: true`），
需在 HGhub 设置中开启成人内容显示后才能看到。

## 功能

- 首页：今日热门 / 最近更新 / 中文字幕 / 无码流出四个分区
- 分类：所有影片、新作发行、今日/本周/本月热门、中文字幕、无码流出、英文字幕、麻豆传媒，
  带排序（发行日期、浏览量、收藏数等）与过滤（中字/英字/单人/多人）
- 搜索：站内搜索，空格自动转 `+` 组合多关键字，支持过滤
- 详情：女优、类型、发行商、标签、年份、相关推荐
- 播放：HLS 主列表，带 Referer/Origin 请求头；地址过期时自动重新解析
- 粘贴 missav.ws 作品链接可直接打开（`matchUrl`）

带 `-chinese-subtitle` / `-uncensored-leak` 等后缀的版本按站内原样作为独立条目。

## 注意

missav.ws 有 Cloudflare 防护。插件走非浏览器请求，当前网络被拦截时会明确报错
（不会装成空列表）；换网络/代理后重试即可。站点结构变化时插件会报「结构可能已变化」，
欢迎提 issue。

## 开发

```bash
npm i linkedom   # 仅测试用
node tests/missav.test.mjs
```

测试为夹具测试（mock 宿主），不访问真实站点。发布新版时同步 bump
`missav.js` 的 `meta.version` 与 `manifest.json` 里的 `version`，两者必须一致。
