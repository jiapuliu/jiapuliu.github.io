import { z } from 'astro/zod';

const text = z.string().trim().min(1);
const englishText = text.regex(/^[^\p{Script=Han}]+$/u, 'must be English');

const isCalendarDate = (value: string) => {
  const [year, month, day = 1] = value.split('-').map(Number) as [number, number, number?];
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
};

export const postSchema = z.strictObject({
  title: englishText,
  // A Date only arrives here if a caller skipped rawDate(); normalise it back to a string.
  date: z.preprocess(
    (value) => {
      if (value instanceof Date) return Number.isNaN(value.getTime()) ? undefined : value.toISOString().slice(0, 10);
      return typeof value === 'string' ? value.trim() : value;
    },
    z
      .string('date must be YYYY-MM or YYYY-MM-DD')
      .regex(/^\d{4}-\d{2}(-\d{2})?$/, 'date must be YYYY-MM or YYYY-MM-DD')
      .refine(isCalendarDate, 'date does not exist in the calendar'),
  ),
  tags: z.array(englishText).min(1),
  summary: englishText,
  cover: z.strictObject({
    // Social previews need a raster image, and withBase() needs a root-relative path.
    src: text.regex(/^\/(?!\/).+\.(png|jpe?g|webp)$/i, 'cover.src must be a root-relative PNG, JPEG, or WebP path'),
    alt: englishText,
    width: z.number().int().positive().default(1200),
    height: z.number().int().positive().default(600),
  }),
});

/**
 * The frontmatter date exactly as written. YAML parses an unquoted 2026-02-31 into 3 March
 * without complaint, so the schema has to see the source text to reject it.
 */
export function rawDate(markdown: string): string | undefined {
  const frontmatter = markdown.match(/^\uFEFF?---\r?\n([\s\S]*?)\r?\n---/)?.[1];
  return frontmatter?.match(/^date:[ \t]*(['"]?)([^'"#\r\n]+)\1/m)?.[2]?.trim();
}
