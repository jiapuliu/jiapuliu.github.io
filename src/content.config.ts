import { readFile } from 'node:fs/promises';
import { defineCollection } from 'astro:content';
import { glob, type Loader } from 'astro/loaders';
import { postSchema, rawDate } from './lib/schema';

// Top-level files only: the file name becomes the URL segment /writing/<name>/.
const files = glob({ base: './src/content/writing', pattern: '*.md' });

const loader: Loader = {
  ...files,
  load: (context) =>
    files.load({
      ...context,
      parseData: async (entry) => {
        const date = entry.filePath && rawDate(await readFile(entry.filePath, 'utf8'));
        return context.parseData(date ? { ...entry, data: { ...entry.data, date } } : entry);
      },
    }),
};

const writing = defineCollection({ loader, schema: postSchema });

export const collections = { writing };
