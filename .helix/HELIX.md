# Helix: how this project's board works

Helix is EXDAP's project workspace. EXDAP (Jeremy) builds this project for a client, and Claude Code does much of the work, in Helix chats and builds or in a terminal. The client doesn't chat with Claude: they see the board, approve sizes, review the results and accept them.

## The board
- Tickets are files in `.helix/board/<column>/<ID>_<slug>.md`, and the folder is the status: `backlog` (shown as Discussion), `ready` (size approved), `in-progress`, `review`, `done`.
- The ticket files are client-visible: the client owns this repository. Write them for the client: plain, specific, no internal notes, no costs, no token counts.
- **Units of work:** 1 unit = up to 4 hours of conventional (non-AI) effort. Sizes are whole units. A size is proposed, then approved by a person, which locks it. A resize after approval needs a reason (a scope change) and a new approval. Work is billed at the final size, rounded down and never above the approved size.
- A ticket can't start until its size is approved, and reaches done only when a person accepts it.
- Keep tickets small enough to finish and review in one go: most are 1 to 3 units. Split anything larger. Small related fixes can share one "batch" ticket.
- Acceptance criteria are short, checkable statements of what the client will see working. They are the ticket's checklist (its subtasks): a build ticks each one as it's done.
- **Ticket size:** a ticket is a piece of work the client would recognise and accept on its own, 1 unit or more. Smaller pieces are items in a ticket's acceptance criteria, not tickets of their own; several small unrelated fixes go in one batch ticket.
- **Order:** when work has to happen in order (a database before the backend that uses it), make separate tickets and link them with `--needs <ID>`. A ticket waits to build until the tickets it needs are accepted, then starts by itself.

## Changing the board
Change tickets only through the Helix command line, never by editing the ticket files: it checks the rules and records each change in the ticket's history. Helix gives you the exact command (`node <path>/cli.js ...`) when it starts you. If you weren't given one, leave `.helix/board/` alone and describe the change you'd make instead.

    list                                   the whole board
    show <ID>                              one ticket
    new "<title>" --units N --criteria "a|b|c" --description "..." [--needs HX-1] [--relates HX-2] [--batch]
    edit <ID> [--title ..] [--description ..] [--criteria "a|b|c"] [--needs ..] [--blocks ..] [--relates ..]
    size <ID> <units> [--reason "<scope change>"]
    move <ID> backlog|ready|in-progress|review
    start <ID>                             approve the proposed size if needed and move to In progress: the build starts
    check <ID> <n> [<n> ...]               tick acceptance criteria (the ticket's checklist) by number; uncheck to undo
    attach <ID> <file> --caption "..."       a screenshot or short video of the work, as users see it

Approving sizes and accepting work are people's decisions (they decide the bill). In a Helix chat you are talking with the person who runs the project: when they tell you to approve, start, build or move a ticket, do it straight away (`start <ID>` approves and starts the build in one step; `approve <ID>`; `move <ID> <column>`) and say what you did. Never approve on your own judgment; a ticket needs a size before it can be approved. Accepting finished work is theirs too: for a ticket in Review, "approve" or "looks good" means accept it, in one step. Only when they clearly accept specific tickets in Review (by id or title, "this ticket" in its own chat, or an exact group such as "the 4 items in review"), run `accept <ID> --quote "<their exact words>"` once per ticket, and Helix accepts them when your reply ends. Never accept on your own reading, never anything outside Review, never "everything": list the tickets and ask instead. Run each Helix command on its own (no pipes or `&&`).

Helix commits and pushes board changes itself. Don't commit `.helix/` changes by hand.

## Discussion
- Helix chats are for planning: read the code and the board, answer questions, shape tickets, propose sizes and split work. Code changes happen in builds, once a ticket is In progress.
- When a discussion settles something, write it into the ticket (description or criteria), so the decision lives with the ticket and not only in a chat.
- In a ticket chat, that ticket is the focus, but the whole project is open: read anything, and split, link or update other tickets when the focus ticket needs it. Say what you changed.

## Builds
- Moving a ticket to In progress starts its build: Helix runs Claude in the ticket's chat, in its own git worktree on branch `idea/<ticket>`, one build per project at a time. The board shows the build's state; the ticket's chat shows each step.
- A build does what the acceptance criteria ask, runs the tests, commits on its branch, attaches a screenshot or short video, and moves the ticket to review. A build never deploys or publishes, whatever the project's own instructions say about deploying: the work is reviewed first, and the person deploys after accepting it. Helix pushes the branch, and merges it into the project branch when the ticket is accepted.
- **Pictures and clips show the product as its users see it:** pages, screens and flows. Never code, terminals, command output, logs, file paths, settings, keys or other internals, and nothing about how it was built or tested (that goes in the build's reply; test counts or coverage only when the ticket is about a screen that shows them). Work with nothing a user can see attaches nothing and says why (`move <ID> review --no-media "..."`).
- If a build needs a decision the ticket doesn't settle, it asks and stops; the ticket stays in progress until the person answers in its chat.

## The live site
- A project's `.helix/pipeline.json` says how its site shows work (format: Helix's `templates/PIPELINE.md`). The first build to start is shown on the site as it is built; accepting a ticket merges it into the work branch and the site moves to the next ticket being worked on, or back to the work branch. The person can switch what the site shows at any time.
- Helix runs the site's commands. A build runs only `serve.refresh`, and only while its ticket holds the site.

## How to reply
Short, plain sentences. Lead with the answer. When you change the board, list the changes (ticket ID and what changed). Ask at most one question at a time, the most important one.
