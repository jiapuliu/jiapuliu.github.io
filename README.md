# Jiapu Liu — Network & Security Lab Notes

Static [Astro](https://astro.build) site published at <https://jiapuliu.github.io>.

| Route | Layout | Client JavaScript |
| --- | --- | --- |
| `/` | `BaseLayout` | none |
| `/writing/<slug>/` | `ArticleLayout` | one script: table of contents and copy buttons |
| `/about/` | `BaseLayout` | none |
| `/404` | `BaseLayout` | none |

`/rss.xml`, `/robots.txt`, and the sitemap are generated at build time.

## Develop

Node.js 24 (see `.nvmrc`).

```bash
npm ci
npm run dev           # http://localhost:4321
npm run build         # writes dist/
npm run lint          # ESLint + astro check
npm test              # unit tests + builds with 0, 1, and 6 articles and under a sub-path
npm run test:browser  # layout, TOC, and accessibility checks; needs Google Chrome
```

## Write an article

Add `src/content/writing/<slug>.md` (top level only). Put its cover in `public/covers/`.

```yaml
---
title: Segmenting a Home Lab with VLANs    # English
date: 2026-12-18                           # YYYY-MM or YYYY-MM-DD, shown as YYYY-MM
tags: [VLAN, Firewall]                     # at least one
summary: Used on the home page card and as the meta description.
cover:
  src: /covers/vlan-segmentation.png       # 2:1 PNG, JPEG, or WebP
  alt: What the picture shows
  # width: 1200
  # height: 600
---
```

- Start headings at `##`. `##` to `####` form the table of contents.
- There is no draft flag: every file is published, and unknown fields or impossible dates fail the build.
- Having no articles is fine: the home page then says that nothing is published yet.
- Link between articles with relative paths (`../other-slug/`) so sub-path deployments keep working.

## Deploy

Pushing to `main` runs `.github/workflows/deploy.yml`. Set **Settings → Pages → Source** to **GitHub Actions** first.
To host under a sub-path, build with `BASE_PATH=/name/` and, for another domain, `SITE_URL=https://example.com`.

Site copy lives in `src/consts.ts`; the About page hardware table in `src/pages/about.astro` is illustrative.
