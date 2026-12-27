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
- `landing.ts`: the creature before the click, drawn from the icon's own pixels.
- `start.ts`: loads the world and ties each step to the browser's history. `/#sig` and the other ids link straight to a project.
- `world.ts`: the opening, camera, arm and controls. `toys.ts`: what each box does. `gl.ts` and `box.ts`: a small WebGL renderer and the icon in 3D. No 3D library.

A nested project only gets its own drawer if the chest in `toys.ts` has one for it. Without JavaScript or WebGL, the page is the icon and the list.

## Publish notes

Notes are written in Emacs, in `~/org-roam/zk` and `~/org-roam/blog`. In Emacs, run:

- `M-x publish-zk`
- `M-x publish-blog`

These write the HTML pages to `src/pages/{zk,blog}` and the lists and tags to `src/assetts`. The code is in `~/Sync/emacs/org-roam-settings.el`.

Notes tagged `unfinished` and Syncthing conflict copies are not published. If a note was published and is later tagged `unfinished`, its page is removed the next time you publish. This repository is public, so anything committed here is public too, including in its history.

## Note network

The Zettelkasten page can show notes as a list or as a network (`/zkmap.html#network`). `src/lib/zkGraph.ts` builds the network from the links in the published pages each time the site is built, so there is nothing extra to run. It is drawn by `src/components/ZKGraph.tsx`.

## Update the C.V.

- Details: edit `src/assetts/cv.json`, including the `date` in the header.
- Publications: add the DOI to a list in `format_pubs.ts`, then run `node format_pubs.ts`. It fetches new papers and leaves existing citations alone.

## Deploy

Pushing to `main` on GitHub deploys to Vercel.
