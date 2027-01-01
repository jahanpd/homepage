# My homepage

The source of [www.jcpd.xyz](https://www.jcpd.xyz): a static [Astro](https://astro.build) site with Tailwind, plus React for the note lists and the cover letter editor.

## Run it

You need Node 24.

```sh
npm install
npm run dev      # http://localhost:4321
npm run build    # output in dist/
```

`pnpm install` works too. If you change dependencies, update `pnpm-lock.yaml` with pnpm.

## The homepage

The page starts as the icon, with something living in it. Clicking opens the box into a small world with one box per project. Everything is in `src/world/`:

- `projects.ts`: **the only file to edit to add or change a project.** One entry makes the box, its card and its line in the plain list. `big` makes it larger, `parent` nests it under another project in the list, and `toy` picks what happens when it opens (leave it out for a simple lid). The first entries sit nearest the start.
- `landing.ts`: the creature before the click, drawn in the icon's own colours. It opens with a pair of forceps falling out and being stolen back, then `ACTS` lists the smaller things it does.
- `creature.ts`: the same creature once the box is open, and in the essay figures. Its colours are in `flesh.ts`, shared with `landing.ts`.
- `start.ts`: loads the world and ties each step to the browser's history. `/#sig` and the other ids link straight to a project.
- `world.ts`: the opening, camera, arm and controls. `touch.ts`: tells a tap from a drag from a pinch. One finger is always the hand, and two are always the camera. `toys.ts`: what each box does. `gl.ts` and `box.ts`: a small WebGL renderer and the icon in 3D. No 3D library.

A nested project only gets its own drawer if the chest in `toys.ts` has one for it. Without JavaScript or WebGL, the page is the icon and the list.

Opening the box also takes the top bar: `world.ts` cuts it into tiles over the real one, and matches its links to boxes by address.

## Essays

Essays are written and published from Emacs like notes (below). `src/lib/essays.ts` reads the published pages and `/essays.html` and `/essays/<title>.html` present them. Old `/blogmap.html` and `/blog/…` addresses redirect.

To add or change one, run `M-x publish-blog` in Emacs, then commit and push. Nothing is set up by hand for any essay: its address, date, reading time, opening lines and figure are all worked out from the published page each time the site is built. The figure is a town made from its paragraphs and sentences (`src/essays/figures.ts`).

## RSS feed

`/rss.xml` carries every essay in full. `src/pages/rss.xml.ts` makes it from the same published pages each time the site is built, so publishing an essay puts it in the feed.

The dates in the feed are when each essay first went up, from `src/assetts/blogdates.json` (org id, then date). `M-x publish-blog` adds today's date there for any new essay and never changes one already written down. File names only say when an essay was started, which can be months earlier, and feed readers bury old dates. An essay missing from that file gets its file name's date. An essay is recognised by its org id, so retitling or editing one doesn't send it out again.

## Publish notes

Notes are written in Emacs, in `~/org-roam/zk` and `~/org-roam/blog`. In Emacs, run:

- `M-x publish-zk`
- `M-x publish-blog`

These write the HTML pages to `src/pages/{zk,blog}` and the lists and tags to `src/assetts`. The code is in `~/Sync/emacs/org-roam-settings.el`.

Notes tagged `unfinished` and Syncthing conflict copies are not published. If a note was published and is later tagged `unfinished`, its page is removed the next time you publish. This repository is public, so anything committed here is public too, including in its history.

## Note network

The Zettelkasten page opens on a network of the notes, and can show them as a list instead (`/zkmap.html#list`). `/zkmap.html#network/<note id>` opens on one note. `src/lib/zkGraph.ts` builds the network from the links in the published pages each time the site is built, so there is nothing extra to run. It is drawn by `src/components/ZKGraph.tsx`.

## Update the C.V.

- Details: edit `src/assetts/cv.json`, including the `date` in the header.
- Publications: add the DOI to a list in `format_pubs.ts`, then run `node format_pubs.ts`. It fetches new papers and leaves existing citations alone.

## Deploy

Pushing to `main` on GitHub deploys to Vercel.
