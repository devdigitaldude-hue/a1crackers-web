# Undo the landing-page revamp

The UI revamp lives on branch `revamp`. The pre-revamp site is the git tag `pre-revamp`
and a physical copy at `C:\Users\HP\Desktop\A1-crackers-backup-pre-revamp\`.

## Two git repos
- **Outer repo** (`A1-crackers/`): root files, `api/`, docs. Tag `pre-revamp`, original branch `main`.
- **Inner repo** (`A1-crackers/web/`): the landing page + admin UI. Tag `pre-revamp` (= `b40d911 initial`), original branch `main`.
The revamp changes only `web/`, so the inner repo is the one that matters for an undo.

## Undo (UI only)
```
cd web
git status                      # anything uncommitted? commit it on `revamp` or `git stash -u` first
git switch main                 # back to the original design; `revamp` branch is kept
# (or, if main was moved: git reset --hard pre-revamp   <- ask first, discards commits on main)
npm run dev                     # confirm old design is back
```
If `web/.git` or the tag is missing: copy `A1-crackers-backup-pre-revamp\web\src`, `web\public`,
`web\index.html`, `web\tailwind.config.js`, `web\vite.config.js` over the live `web\`.

## Redo
```
cd web && git switch revamp
```

## Never touched by an undo
`api/`, `/admin`, MongoDB data and `.env`. If the revamp changed shared files
(`src/config.js`, `src/attribution.js`, API calls), they are restored by the switch above.
After undoing: submit the form once and open `/admin` to verify.
