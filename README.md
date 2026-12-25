# jiapuliu.github.io

个人博客，使用 [Astro](https://astro.build) 生成静态站点：<https://jiapuliu.github.io>

## 本地开发

需要 Node.js 24（见 `.nvmrc`）。

```bash
npm ci
npm run dev      # http://localhost:4321
```

## 写文章

在 `src/content/blog/` 下新建 `.md` 或 `.mdx` 文件（不支持子目录），文件名即网址：`hello.md` → `/blog/hello/`。

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `title` | 是 | 标题 |
| `description` | 是 | 摘要，用于列表、SEO 和 RSS |
| `pubDate` | 是 | `YYYY-MM-DD`，不要加引号 |
| `updatedDate` | 否 | 不早于 `pubDate` |
| `tags` | 否 | 数组；不能含 `/ \ ? # %`，大小写须统一 |
| `draft` | 否 | `true` 时仅本地开发可见 |

未知字段会导致构建失败，以便发现拼写错误。未来日期的文章不会被延后发布。
公开仓库中的草稿源文件任何人都能看到。

## 检查、构建、测试

```bash
npm run check    # Astro / TypeScript 类型检查
npm run build    # 输出到 dist/
npm run preview  # 预览构建结果
npm test         # 单元测试 + 独立构建到 .test-dist/ 并验证产物
```

`npm test` 会临时写入一篇草稿用于验证草稿过滤，结束后删除；运行测试时不要同时运行 `npm run dev`。

## 部署

推送到 `main` 后，`.github/workflows/deploy.yml` 会检查、测试、构建并发布到 GitHub Pages。
首次部署前，需在仓库 **Settings → Pages → Source** 中选择 **GitHub Actions**。

站点名称和简介在 `src/consts.ts` 中修改。
