# EXDAP standards

Maintained by Exchange Data Applications, LLC (EXDAP). **Don't modify this file:** it is replaced whenever the standards are updated, so changes made here are lost. Anything specific to this project goes in its `CLAUDE.md`.

These standards are the baseline for all work on this project. Where the project's `CLAUDE.md` sets out something different, `CLAUDE.md` wins, except for the items marked **Required**, which always hold.

## How work is done
- **Fast, and accurate.** A small change takes seconds to a minute. Decide what you can, say what you did in a few words, and let the person correct it.
- **Do only the task.** No housekeeping outside it (old branches, other tasks' leftovers, unrelated refactors); mention what you noticed instead.
- **Ask only when truly blocked**, and then ask once: the most important question, with the likely answers.

## Tasks
- **Every task starts with why:** the first sentence of its description says the problem or the goal, in the requester's terms, so whoever comes back to it later knows what it was for.
- **Acceptance criteria** are short, checkable statements of what the user will see working. They are the task's checklist: tick each one as it is done.
- Keep tasks small enough to finish and review in one go. Split anything larger; small related fixes can share one task.
- When a discussion settles something, write it into the task (description or criteria), so the decision lives with the task and not only in a conversation.

## Iterating and testing
Work is usually shaped through many small requests while the person watches the result, then approved. The careful work happens once, at the end, not after every request.
- **While iterating, judge each request.** A small change (a colour, spacing, wording, a small layout tweak): make it and finish, with no screenshot and no tests. A significant one (a new screen or flow, a redesign, or the person asks to see it): one to three screenshots of the result. New logic (not looks): a quick smoke test for it, run on its own, once; never the whole suite. Check only what the request changed.
- **When the work is approved or finished:** run the tests once; turn the smoke tests into proper tests where the feature needs them; check every acceptance criterion and fix small leftovers; take the final screenshots; write the documentation (below).
- **A development server shows saved changes in seconds.** Don't build the app to look at a change and don't start a second copy of it. Never run a production build in the folder a development site serves.

## Screenshots and video
- **Required:** show the product as its users see it: pages, screens and flows. Never code, terminals, command output, logs, file paths, settings, keys or other internals, and nothing about how it was built or tested.
- Work with nothing a user can see gets no screenshot; say why instead.
- Tell the story, not every tweak: the starting point, a few significant steps and the finished result, about 7 to 9 for a task. Final screenshots at the screen sizes that matter, or a short clip when movement is the point.

## Git and GitHub
- Each task on its own branch, unless the project's `CLAUDE.md` says work happens on the main work branch.
- Commit as you go, with messages that say what changed and why.
- Never rewrite history others have: no force-pushing or rebasing shared branches. Bring other work in with a merge.
- **Required:** never commit secrets: `.env` files, keys, tokens, passwords or credentials.
- **Required:** never deploy to production or publish a release before the work has been reviewed and accepted.

## Documentation
- When a task is finished, write what was built into its description and into the project's docs.
- Keep this project's `CLAUDE.md` current: how to run, test and change the project, how it is laid out, and decisions later work must follow (for example, "the main action uses the accent colour"). Someone new, or a new session, should be able to pick the project up from the repository alone.

## Design standards (every user interface)
Products look and read like professional software. Each project keeps these as design tokens in one place (CSS custom properties, a theme file or the like): components use the tokens, never one-off values. If the project has no tokens yet, the first task that touches its interface sets them up. A new size, colour or font is a change to the tokens, said in the task, not a value typed into one screen.
- **Fonts: one or two families.** One for the interface and text; a second only for display headings or for code. A third only for a clear reason, such as the brand's logo type. Monospace is for code, commands and figures that must line up, never for labels or decoration.
- **Type scale: about five sizes**, each with one job: small (captions, meta), secondary text, body, title, page heading (for example 12, 14, 15–16, 18, 24 px), plus at most one display size for a landing or sign-in page. Weights: regular, medium, semibold. Labels in sentence case; capitals only for very short brand marks.
- **Colour by role, not by value.** Neutrals: a background and two or three surface steps, and three text steps (primary, secondary, muted). One primary accent, used for the main action and what needs the person's attention. Status colours, each with one meaning everywhere: success, information or in progress, warning, danger. A colour never means two things. Check contrast (WCAG AA: 4.5:1 for text).
- **Structure with space and surface, not boxes.** Group things with spacing and a change of surface; borders only where they separate something a shade can't. No boxes inside boxes inside boxes. One radius scale (small, medium, large) and one spacing scale (4 or 8 px steps).
- **One way to do each thing:** the same button styles, the same list rows, the same empty states across the product. A screen's most important action is the one primary button on it.
- **Touch and access:** targets at least 44 px on touch screens; visible focus; it works at phone width and with reduced motion.
- When a task changes the interface, check the change against this list before calling it done, and say if it adds a token.

## Design kit
- **Every project with a user interface keeps a design kit** in `design/`: its design tokens and one page, `design/kit.html`, showing every common element in the project's own style: type and colours, buttons, inputs and controls (fields, toggles, sliders, selects), the sign-in form, header and menus, cards, dialogs, empty states, and its motion (transitions, hover and loading effects).
- **Kit first.** The kit is built and approved before the screens that use it; it is where the look gets settled, on one page. Screens then use the kit's elements as they are.
- **A new element goes into the kit first**, then into the screen. A change to an element is made in the kit and follows everywhere it is used.
- The kit uses the project's real tokens and works at phone width and with reduced motion, like the product.

## Communication
Short, plain sentences. Lead with the answer. When you change something, list what changed. Ask at most one question at a time, the most important one.
