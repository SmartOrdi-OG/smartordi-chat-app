# doctor-app-dist/

This is a **committed build output**, not source. It's the production build of
`doctor-app/` (`npm run build`, with `base: '/doctor-app-dist/'` set in
`doctor-app/vite.config.js`), served statically by the root app's own
`vercel.json` under the `/doctor` route -- the smartordi-chat-app Vercel
project has no build step of its own (pure static hosting), so there's
nowhere else for this to be generated at deploy time.

**Whenever `doctor-app/src/*` changes and should reach production**,
rebuild and recommit this folder:

```sh
cd doctor-app && VITE_BASE_PATH=/doctor-app-dist/ npm run build
cd .. && rm -rf doctor-app-dist && cp -r doctor-app/dist doctor-app-dist
git add doctor-app-dist doctor-app
git commit -m "Rebuild doctor-app-dist"
```

**This step wiped out this very README** (`rm -rf` removes the whole folder,
and this file lives alongside the build output, not inside `doctor-app/dist`
itself) -- recreate it from git history (`git show HEAD:doctor-app-dist/README.md`)
or copy it back in before committing, same as this rebuild had to.

Unlike `secretary-app`/`patient-app`, `doctor-app` has no separate Vercel
project of its own (no `doctor-app/vercel.json`) -- `npm run dev` inside
`doctor-app/` is the place to test changes locally before rebuilding and
recommitting this folder; this folder is what actually serves `/doctor` in
production.

`doctor.html` stays in the repo, unused by any route, as an easy one-line
rollback (`vercel.json`'s `/doctor` entry) until this cutover has proven
stable.
