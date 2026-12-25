import { getCollection, type CollectionEntry } from 'astro:content';
import { selectPosts } from './posts';

export type Post = CollectionEntry<'blog'>;

/** Every page and feed reads posts through here, so drafts are filtered in one place. */
export async function getPosts(): Promise<Post[]> {
  return selectPosts(await getCollection('blog'), import.meta.env.DEV);
}
