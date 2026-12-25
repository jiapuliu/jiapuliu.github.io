import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const blog = defineCollection({
  // Top-level files only: the file name becomes the single URL segment /blog/<name>/.
  loader: glob({ base: './src/content/blog', pattern: '*.{md,mdx}' }),
  schema: z
    .strictObject({
      title: z.string().trim().min(1),
      description: z.string().trim().min(1),
      pubDate: z.date(),
      updatedDate: z.date().optional(),
      tags: z
        .array(
          z
            .string()
            .trim()
            .min(1)
            .regex(/^(?!\.{1,2}$)[^/\\?#%]+$/, 'Tags are used in URLs and cannot contain / \\ ? # %'),
        )
        .default([]),
      draft: z.boolean().default(false),
    })
    .refine((data) => !data.updatedDate || data.updatedDate >= data.pubDate, {
      message: 'updatedDate cannot be earlier than pubDate',
      path: ['updatedDate'],
    }),
});

export const collections = { blog };
