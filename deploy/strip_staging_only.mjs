// Vercel's build step (vercel.json "buildCommand"). On the production deploy only, it deletes every
// part of the site marked staging-only, so the live site's files never carry those pages at all
// (hiding them in the browser is not enough: readers that skip JavaScript would still see them).
// Marks: /*staging-only*/ ... /*end-staging-only*/ in JS and CSS, <!--staging-only--> ... <!--end-staging-only--> in HTML.
// Staging, other previews and local copies keep everything. Run by hand: node deploy/strip_staging_only.mjs --force
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

export const FILES = ['site/index.html', 'site/Olympiad-Paper-Archive.html', 'site/assets/app.js', 'site/assets/cms.js', 'site/assets/site.css', 'site/admin/admin.js'];
const MARKS = [/\/\*staging-only\*\/[\s\S]*?\/\*end-staging-only\*\//g, /<!--staging-only-->[\s\S]*?<!--end-staging-only-->/g];

export function strip(text) {
  let out = text;
  for (const re of MARKS) out = out.replace(re, '');
  if (/staging-only/.test(out)) throw new Error('an unmatched staging-only mark is left');
  return out;
}

const main = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (main) {
  const force = process.argv.includes('--force');
  if (process.env.VERCEL_ENV !== 'production' && !force) {
    console.log('strip_staging_only: not the production deploy (' + (process.env.VERCEL_ENV || 'local') + '), nothing removed');
  } else {
    const root = join(dirname(fileURLToPath(import.meta.url)), '..');
    for (const f of FILES) {
      const p = join(root, f);
      if (!existsSync(p)) continue;
      const before = readFileSync(p, 'utf8'), after = strip(before);
      if (after !== before) writeFileSync(p, after);
      console.log('strip_staging_only: ' + f + ' ' + before.length + ' -> ' + after.length + ' characters');
    }
  }
}
