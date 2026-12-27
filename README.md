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
