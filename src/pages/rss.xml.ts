import rss from '@astrojs/rss';
import type { APIContext } from 'astro';
import { SITE } from '../consts';
import { getPosts } from '../lib/content';
import { isoDate } from '../lib/posts';
import { withBase } from '../lib/url';

export async function GET({ site }: APIContext) {
  const absolute = (path: string) => new URL(withBase(path), site).href;
  return rss({
    title: SITE.title,
    description: SITE.description,
    site: absolute('/'),
    customData: '<language>en</language>',
    items: (await getPosts()).map(({ id, data }) => ({
      title: data.title,
      description: data.summary,
      link: absolute(`/writing/${id}/`),
      pubDate: new Date(isoDate(data.date)),
      categories: data.tags,
    })),
  });
}
