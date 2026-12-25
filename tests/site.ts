// Builds throwaway copies of the site under .test-dist/, so tests never depend on which articles exist.
import { execFile } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

export const root = fileURLToPath(new URL('..', import.meta.url));
export const testDist = join(root, '.test-dist');
const contentDir = 'src/content/writing';

export type Posts = Record<string, string>;

/** The articles currently in the repository, which may be none. */
export function repoPosts(): Posts {
  const dir = join(root, contentDir);
  const files = existsSync(dir) ? readdirSync(dir).filter((file) => file.endsWith('.md')) : [];
  return Object.fromEntries(files.map((file) => [file.replace(/\.md$/, ''), readFileSync(join(dir, file), 'utf8')]));
}

export const fixture = (name: string) => readFileSync(join(root, 'tests/fixtures', `${name}.md`), 'utf8');

/** Copies the project, swaps in `posts`, builds it and returns the output directory. */
export async function buildSite(name: string, posts: Posts, base = '/'): Promise<string> {
  const site = join(testDist, name);
  rmSync(site, { recursive: true, force: true });
  mkdirSync(site, { recursive: true });
  for (const entry of ['src', 'public', 'astro.config.mjs', 'package.json', 'tsconfig.json']) {
    cpSync(join(root, entry), join(site, entry), { recursive: true });
  }
  rmSync(join(site, contentDir), { recursive: true, force: true });
  for (const [slug, markdown] of Object.entries(posts)) {
    mkdirSync(join(site, contentDir), { recursive: true });
    writeFileSync(join(site, contentDir, `${slug}.md`), markdown);
  }
  // Dependencies resolve from the repository's node_modules, two directories up.
  await promisify(execFile)(process.execPath, [join(root, 'node_modules/astro/bin/astro.mjs'), 'build'], {
    cwd: site,
    env: { ...process.env, BASE_PATH: base, SITE_URL: '' },
  });
  return join(site, 'dist');
}
