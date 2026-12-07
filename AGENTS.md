# A1 Sivakasi Crackers

- `web/` = React + Vite landing page + `/admin` UI. **`web/` is its own git repo.** `api/` = Express + MongoDB.
- Revamp work is on branch `revamp` (both repos). Pre-revamp snapshot = tag `pre-revamp`; physical backup at
  `C:\Users\HP\Desktop\A1-crackers-backup-pre-revamp\`. See UNDO_REVAMP.md.

## UNDO RULE (standing instruction)
When the user says "undo the revamp" (or similar), restore the website to the `pre-revamp` snapshot:
- Commit or stash any uncommitted work first so nothing is lost. Then switch back to the original branch
  (`main`), or `git reset --hard pre-revamp` on it only after confirming with the user. Delete nothing without telling them. Keep the `revamp` branch so it can be redone.
- Do not touch the backend, /admin, MongoDB data or .env during an undo. Only the landing page UI is reverted.
  If the revamp changed shared files (config.js, API calls), restore those to the snapshot versions too.
  Then verify the form still submits and /admin still works.
- Run the dev server, confirm the old design is back, and report what was restored.
- If the `pre-revamp` tag is missing, fall back to the physical backup folder and tell the user.

## UNDO THE VIBE UPDATE (standing instruction, separate from the revamp undo)
Restore point = tag `pre-diwali-vibe` (both repos), taken from the end of the `revamp` branch. Work lives on `diwali-vibe`.
When the user says "undo the vibe update" (or similar):
- Commit or stash uncommitted work first. Switch back to the `revamp` branch (both repos), or
  `git reset --hard pre-diwali-vibe` on `diwali-vibe` only after confirming with the user.
- Keep the `diwali-vibe` branch so it can be redone. Delete nothing without telling the user.
- Touch only the landing UI (`web/`). Never touch `api/`, /admin, MongoDB data or .env.
- Verify the form still submits. This rule is separate from "undo the revamp", which still points at `pre-revamp`.
