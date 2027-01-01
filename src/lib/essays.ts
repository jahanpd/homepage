import fs from 'node:fs';
import path from 'node:path';
import blogdates from '../assetts/blogdates.json';
import bloglist from '../assetts/bloglist.json';
import blogtags from '../assetts/blogtags.json';
import zklist from '../assetts/zklist.json';
import { essaySlugs } from './redirects.mjs';

/** How many words it has, how many clauses, and whether it asks (1) or quotes (2) something. */
export type Sentence = [words: number, clauses: number, kind: 0 | 1 | 2]

export type Essay = {
	/** Its id in org-roam, which stays the same whatever happens to its title. */
	id: string
	slug: string
	href: string
	title: string
	/** When it was started, from its file name. */
	date: Date
	/** When it first went up, for the feed. Falls back to `date` if nobody wrote it down. */
	published: Date
	tags: string[]
	minutes: number
	/** The essay itself, as published from Emacs, without its title or page furniture. */
	html: string
	/** Its first sentence or two. */
	opening: string
	/** The sentences in each paragraph, which its figure is built from. */
	shape: Sentence[][]
	math: boolean
}

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', nbsp: " ", ldquo: "“", rdquo: "”", lsquo: "‘", rsquo: "’", hellip: "…", ndash: "–", mdash: "—" }
const plain = (html: string) => html
	.replace(/<sup>[\s\S]*?<\/sup>|<[^>]+>/g, "")
	.replace(/&#(x?)([\da-f]+);/gi, (_, hex: string, code: string) => String.fromCodePoint(parseInt(code, hex ? 16 : 10)))
	.replace(/&(\w+);/g, (all, name: string) => NAMED[name] ?? all)
	.replace(/\s+/g, " ").trim()

const segmenter = new Intl.Segmenter("en", { granularity: "sentence" })
const sentencesOf = (words: string) => [...segmenter.segment(words)].map(({ segment }) => segment.trim()).filter(Boolean)

/** Enough of the beginning to know whether you want the rest. */
function openingOf(sentences: string[]) {
	let text = ""
	for (const sentence of sentences) {
		if (text && (text.length > 60 || text.length + sentence.length > 200)) break
		text += (text && " ") + sentence
	}
	return text.length > 240 ? text.slice(0, text.lastIndexOf(" ", 230)).replace(/[,;:]$/, "") + "…" : text
}

/** Every published essay, newest first. Nothing about any one of them is written down here: it all comes from the pages Emacs publishes. */
export function getEssays(): Essay[] {
	const folder = path.join(process.cwd(), "src/pages/blog"), slugs = essaySlugs(fs.readdirSync(folder))
	return Object.entries(bloglist as Record<string, string[]>).filter(([file]) => slugs.has(file)).map(([file, [title, id]]) => {
		const page = fs.readFileSync(path.join(folder, file), "utf8"), slug = slugs.get(file)!
		const start = page.indexOf(">", page.indexOf('id="content"')) + 1, end = page.indexOf('<div id="postamble"')
		const html = page.slice(start, end < 0 ? page.indexOf("</body>") : end)
			.replace(/<h1 class="title">[\s\S]*?<\/h1>/, "")
			.replace(/<\/div>\s*$/, "")
			// Links between published pages are written relative to the folder they came from.
			.replace(/href="(?:\.\/|(?:\.\.\/)?(?:blog|zk)\/)?(\d{14}-[^"#/]+\.html)/g, (all: string, target: string) => slugs.has(target) && target in bloglist ? `href="/essays/${slugs.get(target)}.html` : target in zklist ? `href="/zk/${target}` : all)
		const paragraphs = [...html.matchAll(/<p>([\s\S]*?)<\/p>/g)].map(([, inner]) => plain(inner)).filter(words => /\w/.test(words) && !words.startsWith("\\["))
		const sentences = paragraphs.map(sentencesOf)
		const [, year, month, day] = file.match(/^(\d{4})(\d{2})(\d{2})/) ?? [0, 1970, 1, 1]
		const date = new Date(Date.UTC(+year, +month - 1, +day)), first = (blogdates as Record<string, string>)[id]
		return {
			id, slug, title, html, date,
			href: `/essays/${slug}.html`,
			published: first ? new Date(first) : date,
			tags: ((blogtags as Record<string, string[]>)[id] ?? []).filter(tag => tag != "blog"),
			minutes: Math.max(1, Math.round(plain(html).split(" ").length / 230)),
			opening: openingOf(sentences[0] ?? []),
			shape: sentences.map(paragraph => paragraph.map((sentence): Sentence => [sentence.split(" ").length, sentence.split(/[,;:–—]\s| - /).length, /\?["'”’)]*$/.test(sentence) ? 1 : /["“]/.test(sentence) ? 2 : 0])),
			math: /\\\(|\\\[/.test(html),
		}
	}).sort((a, b) => +b.date - +a.date || b.slug.localeCompare(a.slug))
}

export const longDate = (date: Date) => date.toLocaleDateString("en-AU", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })
