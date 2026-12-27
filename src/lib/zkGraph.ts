import fs from 'node:fs';
import path from 'node:path';
import zklist from '../assetts/zklist.json';
import zktags from '../assetts/zktags.json';

export type ZKNote = {
	/** File name without .html */
	id: string
	title: string
	tags: string[]
	excerpt: string
}
export type ZKGraphData = {
	notes: ZKNote[]
	/** Pairs of indexes into `notes` */
	links: [number, number][]
}

const HIDDEN_TAGS = ["zk", "blog", "unfinished"];

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

function toText(html: string) {
	return html
		.replace(/<[^>]+>/g, "")
		.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
		.replace(/&#x([\da-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
		.replace(/&(\w+);/g, (all, name) => ENTITIES[name] ?? all)
		.replace(/\s+/g, " ")
		.trim();
}

/** The first readable paragraph or bullet, skipping any with LaTeX in it. */
function getExcerpt(html: string) {
	const content = html.slice(html.indexOf('id="content"')).split('id="postamble"')[0].split("Associated Notes</h2>")[0];
	for (const [, , inner] of content.matchAll(/<(p|li)\b[^>]*>([\s\S]*?)<\/\1>/g)) {
		const text = toText(inner);
		// Skip lines that are only links to other notes.
		const prose = toText(inner.replace(/<a\b[\s\S]*?<\/a>/g, ""));
		if (prose.length < 25 || /\\[(\[]|\$\$|\\begin/.test(text)) continue;
		return text.length <= 260 ? text : text.slice(0, 260).replace(/\s+\S*$/, "") + "…";
	}
	return "";
}

/** Build the note network from the published pages. Runs at build time only. */
export function getZKGraph(): ZKGraphData {
	const files = Object.keys(zklist);
	const index = new Map(files.map((file, i) => [file, i]));
	const pairs = new Set<string>();

	const notes = Object.entries(zklist).map(([file, [title, nodeId]], i) => {
		const html = fs.readFileSync(path.join(process.cwd(), "src/pages/zk", file), "utf8");
		for (const [, target] of html.matchAll(/href="(?:\.\/)?([^"#:\/]+\.html)/g)) {
			const j = index.get(target);
			// Backlinks repeat each link in reverse, so store pairs in one order.
			if (j !== undefined && j !== i) pairs.add(`${Math.min(i, j)},${Math.max(i, j)}`);
		}
		const tags = (zktags as Record<string, string[]>)[nodeId] ?? [];
		return {
			id: file.replace(/\.html$/, ""),
			title,
			tags: [...new Set(tags)].filter((tag) => !HIDDEN_TAGS.includes(tag)),
			excerpt: getExcerpt(html),
		};
	});

	return { notes, links: [...pairs].map((pair) => pair.split(",").map(Number) as [number, number]) };
}
