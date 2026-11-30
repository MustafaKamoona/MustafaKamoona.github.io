# Deployment

The site is plain static HTML, CSS and JavaScript. There is no framework and no build step for deployment.

- **Host:** GitHub Pages, serving the `main` branch from the repository root.
- **URL:** <https://mustafakamoona.github.io/>
- `.nojekyll` disables Jekyll processing, so files are served exactly as committed.

## Publishing a change

1. Make and test the change locally (`python -m http.server 8000`, see [TESTING.md](TESTING.md)).
2. Commit with the repository owner's Git identity and push to `main`.
3. GitHub Pages runs the *pages-build-deployment* workflow automatically. Check that it succeeded in the
   repository's **Actions** tab, then load the live page (a hard refresh may be needed for cached CSS/JS).

## What must never be committed

- Passwords, access tokens or other credentials.
- Manuscripts, simulation directories, thesis sources or other unpublished or confidential material.
- Confidential employer information or peer-review content (manuscript titles, IDs, recommendations).

The Cloudflare Web Analytics site token is a public identifier and is the only key that belongs in the
repository (see [ANALYTICS_SETUP.md](ANALYTICS_SETUP.md)).
