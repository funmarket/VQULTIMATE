# Go-live runbook

Nothing here runs by itself. Each numbered step needs the owner's go-ahead. Do steps 2 to 6 in one sitting:
the current app and the new database do not fit together, so expect parts of the app to fail in between.

## 0. Before the day

- CI is green on the exact commit that will be released, both jobs.
- The phone walk-through (`phone-walkthrough.md`) is done on a preview.
- The privacy policy (`privacy-policy-draft.md`) is completed, reviewed and reachable from the app.
- The plan limits below are accepted.
- **The 18+ check is switched on.** It is off for testing after `20261224210000_age_check_switch.sql`; the first lines of that file hold the command that turns it on.
- `tests/load/browse.js` has been run against a staging project. Never against the live one.

Free plan limits, December 2026. Check the current pages before the day.

| Limit | What it means here |
|---|---|
| Supabase: 200 live connections at once | About 200 people with the app open. After that, others still load pages but get no live updates. |
| Supabase: 500 MB database, 5 GB traffic a month | Photos and videos use traffic quickly. |
| Supabase: no automatic backups, paused after a week without use | Make the backups in step 1 yourself, regularly. |
| Vercel Hobby: personal, non-commercial use only | A business needs a paid plan or another host. Hobby is paused when a limit is passed. |

## Before launch: turn the age check back on

It is off while the app is only being tested. Set `VITE_FEATURE_AGE_GATE=on` in Vercel and redeploy, then in the
database apply `20261224210000_age_check_switch.sql` if it is not applied yet and run the "turn it on" command in its
first lines.

## 1. Back up

Use the session connection string from Supabase, Project Settings, Database. It holds a password: do not paste it anywhere.
The backup holds personal data: keep it encrypted, off GitHub, and delete it when it is no longer needed.

```bash
pg_dump "$DB_URL" -Fc --schema=public --schema=private --schema=auth --schema=storage -f vq-before-release.dump
pg_restore --list vq-before-release.dump | wc -l   # must list many entries
```

This does not copy uploaded files. Download the storage buckets separately.
`tests/db/release_gate.sh` rehearses backup and restore on a throwaway database in every CI run.
Restoring over the live project loses everything written since the backup. Try it on a new, empty project first.

## 2. Database

Run `supabase/checks/vq_reconcile.sql`. It must return no rows. If it does not, stop.

Then apply in this order, each file whole and in one transaction (`psql "$DB_URL" -1 -v ON_ERROR_STOP=1 -f <file>`):

1. `20261224130000_access_rules.sql`
2. `20261224140000_places_in_view.sql`
3. `20261224150000_load_and_pulls.sql`
4. `20261224160000_trust_and_safety.sql`
5. `20261224170000_app_errors.sql`
6. `20261224180000_visitors.sql`

Do not use `supabase db push`: the live migration history has other version numbers than this folder.
If a file fails, nothing of it is kept. Stop there and find out why.
Run the reconcile check again afterwards.

## 3. Functions

Deploy `nearby-places` and `delete-account`. Set the secret `ALLOWED_ORIGINS` to the exact address of the app,
without a slash at the end. With `delete-account` keep JWT verification on.

## 4. Administrator

The live project already has one active administrator. Check that it is the owner's account:
`select auth_user_id, role, active from public.vq_admin_assignments;`

## 5. App

Production deploys from `main`, so merging is the deployment. `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` must be set in Vercel.

## 6. Check, within ten minutes

- Signed out: Home, Explore, Vibe and a place open. A like asks for an account.
- Signed in with a test account: the age question appears once (when the 18+ check is on); post, comment, send 1 VQ, report a post.
- Administrator screen: the report is there and app errors stay near zero.
- Delete the test account. It can no longer sign in, and its posts are gone.
- `vq_reconcile.sql` returns no rows.

## If something goes wrong

| Problem | Do this |
|---|---|
| The new app is broken, the database is fine | Fix forward if it is small. Otherwise roll back in Vercel to the previous production deployment and keep the 18+ switch off until the new app is back, or nobody can post. The previous app was not tested against the new database: some screens will not load, because it asks for columns that are now private. |
| A function is broken | Deploy its previous version. |
| Data is damaged | Close sign-ups in Supabase, take a new backup, then restore the old one into a new project and compare before replacing anything. |

The new database rules have no undo script on purpose: undoing them would make private messages and positions readable again.
