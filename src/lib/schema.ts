import { z } from 'astro/zod';

const text = z.string().trim().min(1);

export const postSchema = z.strictObject({
  title: text.regex(/^[^\p{Script=Han}]+$/u, 'title must be English'),
  // YAML turns an unquoted 2026-03-17 into a Date, so normalise it back to a string first.
  date: z.preprocess(
    (value) => (value instanceof Date ? value.toISOString().slice(0, 10) : value),
    z.string().regex(/^\d{4}-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?$/, 'date must be YYYY-MM or YYYY-MM-DD'),
  ),
  tags: z.array(text).min(1),
  summary: text,
  cover: z.strictObject({
    src: text,
    alt: text,
    width: z.number().int().positive().default(1200),
    height: z.number().int().positive().default(600),
  }),
});
