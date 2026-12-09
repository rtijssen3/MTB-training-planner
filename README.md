# MTB Training Planner — v1.5.8

## v1.5.8 · Distinct workout focus

Tempo, sweet spot and threshold have separate editor categories and planner priorities. Historical workout IDs and stored session types are unchanged. Completed power efforts use separate intensity thresholds; HR remains an estimate.
Dutch cycling planner for XCO, road and gravel. Vanilla JavaScript + Vite; Supabase authentication and persistence; Intervals.icu integration.

## Local development
Node 22, npm:
```sh
npm ci
npm run dev
npm test
npm run build
npx playwright install chromium webkit
npm run test:browser
```
Stop any existing Vite dev server before running the browser suite (port 5173). Browser tests use a synthetic Supabase module intercepted by Playwright; they never access real accounts. Production build output: dist/. Publish only dist/ using Build and publish Pages on main with GitHub Actions as Pages source. The workflow runs on a main push changing package.json or on manual dispatch; it tags the version only after deployment succeeds. See docs/release-checklist.md for acceptance status and docs/v1.1-plan.md for the v1.1 release.

## Backend
Existing Supabase availability migrations 002–006 remain unchanged. Apply 007 for optional planner cloud sync, and deploy intervals-read with the existing server secrets to enable explicitly confirmed exports and the read-only skill-history action (deploy both index.ts and skill-history.js). See docs/cloud-setup.md. Never put the Intervals key or a Supabase service role key into client code. Existing connection is restricted to the configured allowed user.

## Structure
- planner-app.js: current UI orchestration
- app.js / availability-*: existing availability and auth workflow (retained until directly replaced and tested)
- src/data: browser persistence, snapshots, cloud sync
- src/engine: event planning, skills, feedback
- src/workouts: recipes, estimation adapter, export
- src/ui: theme
- tests: unit and isolated browser checks
- Historic lesson modules and diagnostic pages are retained for regression/reference, not loaded in the current production UI.

## v1.4.0
The optimizer compares complete seven-day schedules with a bounded deterministic beam, prefers 45–75 minute quality slots and longer aerobic slots, and targets 97–100% of the remaining weekly load. It protects completed/fixed/manual sessions and checks modeled fatigue over the full week. The search is approximate, not a proof of global optimality. No additional database migration is required. When the initial search misses 97%, an expanded search compares more library options and reports capacity or recovery constraints. The physiological thresholds are coaching heuristics, not validated individual limits.

## Cross training (v1.5.0)
Manual jogging and upper-body strength sessions coexist with the one cycling session per day. Weekly bicycle targets, completed cycling load and availability exclude other sports. Planned cross sessions use 45 load/h for running and 20/session for strength, editable. Forecast input uses 100% run and 50% strength load for ATL only; historical CTL/ATL anchors remain imported from Intervals.icu and depend on its sport settings. Same-day sport matching uses duration proximity, one-to-one, to avoid duplicate planned/actual input. Past unmatched planned sessions are not treated as actual. Optional crossSessions arrays within each week are preserved by v1.5; older clients can discard them when rewriting weeks, so upgrade all clients before editing a shared cloud plan. No schema migration.

After deployment, refresh older tabs and installed web apps before enabling cloud synchronization. Imported wellness anchors are not reweighted retroactively. Cross-training entries remain planned until a matching activity is imported; this release does not provide manual completion or automatic running/strength programming.

## v1.5.2 · Actual workouts in Plan Overview

- Completed cycling workouts show observed training focus based on power or, as fallback, validated heart-rate zones.
- Original prescriptions remain visible; week progress combines completed and remaining cycling load without double-counting.
- Intervals.icu classification remains supplementary. Missing activity data is not treated as zero load.
- Completed workout details and evaluation are accessible from Plan Overview.

## v1.5.1 visual refinement
Shared sport identity for dashboard and calendars, planned/actual time per sport, compact desktop calendar and colored filled/open mobile dots. Matched actual activities replace the planned visual entry, not its stored record; editing a matched cross session is available from the actual activity details. Calendar and dashboard use one sport chooser; Plan overview retains its direct cycling and supplemental editing controls. No training engine, load policy or database schema changes.

Mobile week summaries use neutral TSS colors, short labels, reduced spacing and 44px minimum date targets.

## v1.5.3 · Built-in workout variants

Ten original recipes expand endurance, Sweet Spot, threshold, VO₂max, MTB
surges and cadence/torque work. They are part of the ordinary workout selector
and phase/discipline candidate lists, without a separate import. These new
interval recipes distinguish available time from progression: at the same
level, longer variants add easy riding on either side of the prescribed core.
Levels change the number of sets, not the prescribed FTP targets or intra-set
recovery. Automatic proposals still respect the existing TSS budget, recovery,
availability and protected session rules.

## v1.5.4 · Mesocycle dashboard

The dashboard compares the latest available Intervals.icu CTL to a reference
for the same day. The reference starts with the observed CTL on the day before
the mesocycle and uses the existing 42-day load model, spreading each saved
week's target evenly over that week. Changes to individual workouts cannot
move that reference; changing the mesocycle targets can. The ring compares the
achieved increase since the start against the expected increase so far. If
there is no meaningful positive expected increase, the recovery week has a
flat or declining reference, or the starting CTL is missing, no percentage
is shown. ATL and TSB are workload metrics, not direct
measurements of recovery. The existing time-by-sport bars and workout cards
remain below the mesocycle summary.
