# The site

Every piece in this repository is built into one static site and served under one domain: the gallery home page at `/`, and each piece at `/<folder name>/`.

From the repository root:

```sh
npm run build   # clean-installs and builds every piece into dist/
npm test        # checks the gallery helpers
```

`npm run build -- --no-install` skips the clean installs on a rerun. To look at the result, serve `dist/` with any static file server, for example `npx serve dist`.

## How it works

- `scripts/build-site.mjs` finds every folder under `projects/` that has a `build` script, builds it with its base path set to `/<folder name>/`, and copies its output to `dist/<folder name>/`.
- `site/index.html` is the home page template. The build fills in the list of pieces and the count.
- `site/logo.js` draws and animates the logo in the header and the intro. Its data and bars forms use real temperatures from `projects/varna-weather-galaxy`, and `npm test` checks them against that record.
- A piece that has `<!-- next -->` in its `index.html` gets a link to the next piece there, in the order of the home page.
- Every page gets the tags that give a shared link its title and picture. The address comes from `VERCEL_PROJECT_PRODUCTION_URL`, which Vercel sets, or from `SITE_URL`.
- `site/pieces.json` sets the order and the wording on the home page. A piece that is not listed there still appears, after the listed ones, with the title and description from its own `index.html`.

## Adding a piece

1. Put it in `projects/<folder name>/` with a `build` script that writes to `dist/`. The folder name becomes the URL, so use lowercase letters, digits and hyphens.
2. Load its data through `import.meta.env.BASE_URL` (for example `` `${import.meta.env.BASE_URL}data/file.json` ``), never from an absolute path like `/data/file.json`. The site build serves the piece from a sub-path.
3. Commit its `package-lock.json`. The site build installs with `npm ci`, which fails when the lockfile is missing or out of date.
4. Optionally add `public/preview.jpg`, 1200 by 630 pixels, showing the artwork alone. The home page shows it on hover and shared links use it.
5. Optionally add an entry to `site/pieces.json` to place it and word it.

## Deployment

One Vercel project serves the whole site. Its Root Directory is the repository root, and `vercel.json` holds the build command and output directory. Adding a piece needs no change in Vercel.

The public address is https://data-art.dev. The old one, data-art-three.vercel.app, forwards to the same path there through the redirect in `vercel.json`. Preview deployments are not redirected.
