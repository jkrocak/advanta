---
id: LQ-5
title: Signed-in screenshots for every build
type: feature
units: 1
approved: 2026-12-17
approved_by: Helix (Claude's estimate)
submitted:
accepted:
accepted_by:
final_units:
batch: no
needs:
blocks:
relates:
---
Builds check user-facing work with scripts/lq shot, a headless browser. Without a login it only reaches the sign-in page. The docs say a person must type a test login into the shell for one command and never write it to a file, so unattended builds cannot see the floor or the Strategies sheet. The daily log from Dec 9 notes 'signed-in floor not checked: no shot credentials on the box' on every change.

Owner steps (Jeremy, before the build): create a test login for the app (sign-up is closed) and put it in a file outside the repo, for example /home/dev/lquid-shot.env. The build only wires lq shot to read that file and links it into build folders through the Helix pipeline file; nobody reads its contents.

This changes one documented rule (never write the shot login to a file). That change is Jeremy's decision and is made by approving this ticket.

## Acceptance criteria
- [ ] lq shot signs in with a test login kept in a file outside the repo; the file is never opened in a chat and never committed or printed
- [ ] The test login can only see the app (no admin or settings changes)
- [ ] lq shot takes the signed-in floor and the Strategies sheet at TV and phone sizes and reports any console errors
- [ ] docs/DEPLOY.md and CLAUDE.md say where the login file lives and that builds use it for their screenshots
- [ ] A build that cannot find the login file says so and still takes the login-page check

## History
- 2026-12-17 created, 1 unit proposed (Claude (Helix chat))
- 2026-12-17 approved at 1 unit (Helix (Claude's estimate))
