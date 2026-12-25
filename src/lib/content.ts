import { getCollection, type CollectionEntry } from 'astro:content';
import { sortPosts } from './posts';

export type Post = CollectionEntry<'writing'>;

export const getPosts = async (): Promise<Post[]> => sortPosts(await getCollection('writing'));
