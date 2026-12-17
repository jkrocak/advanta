---
id: LQ-5
title: Signed-in screenshots for every build
type: feature
units: 1
approved: 2026-12-17
approved_by: Helix (Claude's estimate)
submitted: 2026-12-17
accepted: 2026-12-17
accepted_by: Jeremy (temporary)
final_units: 1
batch: no
needs:
blocks:
relates:
---
Builds can't check signed-in screens today because there's no test login on the box, and getting one shouldn't need Jeremy to do anything by hand.

Builds check user-facing work with scripts/lq shot, a headless browser. Without a login it only reaches the sign-in page, so unattended builds can't see the floor or the Strategies sheet. The daily log from Dec 9 notes 'signed-in floor not checked: no shot credentials on the box' on every change.

Approach (decided with Jeremy): the build sets this up itself, with no owner steps. A small setup command (scripts/lq shot-user) creates an ordinary test account with a long random password, straight in the app's database (sign-up stays closed), and writes the login to a file outside the repo (/home/dev/lquid-shot.env, readable only by the dev user). lq shot reads that file. Running it again reuses or resets the same account. The login code itself is not changed: no special username or bypass is added to sign-in, so the live login stays exactly as it is.

This replaces the documented rule 'never write the shot login to a file'; Jeremy approved that change in this ticket's chat.

## Acceptance criteria
- [x] scripts/lq shot-user creates (or resets) a normal test account and saves its login to a file outside the repo that only the dev user can read; the login is never printed or committed or opened in a chat
- [x] The sign-in code is unchanged: no special username or bypass or back door
- [x] The test account is an ordinary user with its own data and can't see or change other users' accounts
- [x] lq shot signs in with that file and takes the signed-in floor and the Strategies sheet at TV and phone sizes and reports any console errors
- [x] A build that can't find the login file says so and still takes the login-page check
- [x] docs/DEPLOY.md and CLAUDE.md say where the login file lives and how to recreate it and that builds use it for their screenshots

## History
- 2026-12-17 created, 1 unit proposed (Claude (Helix chat))
- 2026-12-17 approved at 1 unit (Helix (Claude's estimate))
- 2026-12-17 edited description, acceptance criteria (Claude (Helix chat))
- 2026-12-17 backlog → ready (Claude (Helix chat))
- 2026-12-17 ready → in-progress (Claude (Helix chat))
- 2026-12-17 edited acceptance criteria (Claude (Helix chat))
- 2026-12-17 in-progress → ready (Claude (Helix chat))
- 2026-12-17 ready → in-progress (Claude (Helix chat))
- 2026-12-17 ticked criteria 1, 2, 3, 4, 5, 6 (Claude (Helix chat))
- 2026-12-17 in-progress → review (Claude (Helix chat))
- 2026-12-17 accepted (Jeremy (temporary)), 1 unit
