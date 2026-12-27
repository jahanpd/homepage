import fs from 'node:fs/promises';

/**
 * Page names for a list of published files, oldest first:
 * 20240609120518-the_jungle_and_the_zoo.html -> the-jungle-and-the-zoo
 * If two essays share a title, the later one gets a number.
 */
export function essaySlugs(files) {
  const slugs = new Map(), taken = new Set();
  for (const file of files.filter((file) => file.endsWith('.html')).sort()) {
    const name = file.replace(/^\d+-/, '').replace(/\.html$/, '').replace(/_+/g, '-').replace(/^-|-$/g, '') || 'untitled';
    let slug = name;
    for (let n = 2; taken.has(slug); n++) slug = `${name}-${n}`;
    taken.add(slug);
    slugs.set(file, slug);
  }
  return slugs;
}

/**
 * Emacs publishes essays to src/pages/blog, so Astro also builds them there, unstyled. In the
 * finished site, swap each one for a redirect to its proper page, so old links keep working.
 */
export function redirectOldEssays() {
  return {
    name: 'redirect-old-essays',
    hooks: {
      'astro:build:done': async ({ dir }) => {
        const blog = new URL('blog/', dir);
        const made = new Set(await fs.readdir(new URL('essays/', dir)).catch(() => []));
        for (const [file, slug] of essaySlugs(await fs.readdir(blog).catch(() => []))) {
          if (!made.has(`${slug}.html`)) continue;
          const to = `/essays/${slug}.html`;
          await fs.writeFile(new URL(file, blog), `<!DOCTYPE html><html lang="en"><meta charset="utf-8"><title>Moved</title><meta http-equiv="refresh" content="0;url=${to}"><meta name="robots" content="noindex"><link rel="canonical" href="${to}"><a href="${to}">This essay has moved.</a></html>\n`);
        }
      },
    },
  };
}
