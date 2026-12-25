---
title: 如何新增并发布一篇博客文章
description: 从新建 Markdown 文件到发布上线的完整步骤。
pubDate: 2026-12-26
tags: [写作, 指南]
---

这个博客的每篇文章都是一个 Markdown 或 MDX 文件，放在 `src/content/blog/` 目录下。

## 第一步：新建文件

文件名会成为网址的一部分。例如 `my-first-note.md` 对应 `/blog/my-first-note/`。建议使用小写英文和连字符。

## 第二步：填写 frontmatter

```yaml
---
title: 我的第一篇笔记
description: 一句话概括文章内容。
pubDate: 2027-01-05
updatedDate: 2027-01-08   # 可选
tags: [随笔]
draft: true               # 写完后改为 false 或删除
---
```

字段写错或缺失时，构建会直接报错并指出问题所在。

## 第三步：本地预览

```bash
npm run dev
```

本地开发时可以看到草稿，生产构建会自动排除它们。

## 第四步：检查并发布

```bash
npm run check
npm run build
npm test
```

全部通过后提交代码并推送到 `main` 分支，GitHub Actions 会自动构建和部署。

> 注意：仓库是公开的话，`draft: true` 只是不出现在网站上，源文件仍然任何人都能看到。
