import type { APIRoute } from 'astro';
import { getEssays } from '../lib/essays';

const esc = (text: string) => text
	.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "") // not allowed in XML, even escaped
	.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")

/** Feed readers show an essay away from its page, so every link in it has to be a whole address. */
const wholeLinks = (html: string, page: string) => html.replace(/\b(href|src)="([^"]*)"/g, (all, name: string, to: string) =>
	/^[a-z][a-z\d+.-]*:/i.test(to) || !URL.canParse(to, page) ? all : `${name}="${new URL(to, page).href}"`)

/** The feed of essays, in full, newest first. Like the essay pages, it's all worked out from what Emacs publishes. */
export const GET: APIRoute = ({ site }) => {
	const at = (path: string) => new URL(path, site).href
	const essays = getEssays().sort((a, b) => +b.published - +a.published || +b.date - +a.date)
	const items = essays.map(({ id, title, href, published, opening, tags, html }) => `
		<item>
			<title>${esc(title)}</title>
			<link>${at(href)}</link>
			<guid isPermaLink="false">${esc(id)}</guid>
			<pubDate>${published.toUTCString()}</pubDate>
			<dc:creator>Jahan C. Penny-Dimri</dc:creator>${tags.map(tag => `
			<category>${esc(tag)}</category>`).join("")}
			<description>${esc(opening)}</description>
			<content:encoded>${esc(wholeLinks(html.trim(), at(href)))}</content:encoded>
		</item>`)
	return new Response(`<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:dc="http://purl.org/dc/elements/1.1/">
	<channel>
		<title>Jahan C. Penny-Dimri</title>
		<link>${at("/essays.html")}</link>
		<description>Essays by Jahan C. Penny-Dimri.</description>
		<language>en-AU</language>
		<atom:link href="${at("/rss.xml")}" rel="self" type="application/rss+xml" />${items.join("")}
	</channel>
</rss>
`, { headers: { "content-type": "application/rss+xml; charset=utf-8" } })
}
