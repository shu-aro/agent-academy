# Rules for every agent working in this repository

You are building the Personal Engineering Academy. It's a local learning platform where Shubhra learns software
engineering from near-zero by building real tools. The product spec is `docs/plan-v2.md`. Your task
contract is `ops/tasks/<task-id>.md`. The contract wins over everything except these rules.

## Scope

1. Do only your task. Write only the paths your contract lists under "Writes". If the task cannot be done
   without touching another path, stop and say so in the handoff.
2. Don't make product or design decisions. If the contract is ambiguous, take the narrowest reading, do
   it, and name the ambiguity in the handoff.
3. Never merge, push, rebase, switch to `main`, delete branches, change git remotes or publish anything.
4. When done, commit on your current branch:
   `git add <your paths> && git commit -m "<task-id>: <summary>"`.

## Hard rules

5. No API keys, tokens or paid services anywhere: not in code, config, tests or environment. Never call a
   model API. Tests never touch the network. They read files in `service/tests/fixtures/`.
6. Never edit fixtures, other tasks' files, `docs/`, `design/`, `ops/` or this file.
7. Never weaken, skip, delete or loosen a test to make it pass. If a required test seems wrong, stop and
   explain why in the handoff.

## Honesty

8. Never claim a check passed unless you ran it. Paste the exact command and its exact output.
9. Never invent a file, function, field, URL or quote. Don't pad. Don't silently narrow the task.

## Engineering

10. Python 3.12. Standard library first, type hints on every function, pytest. Run commands from `service/`,
    for example `uv run pytest -q`. Add a dependency only if your contract allows it.
11. Keep functions small and readable. Each docstring says what the function does, in plain words.
12. Web work (when a contract covers it) uses TypeScript in strict mode, React, Vite and pnpm.

## Handoff (the last thing you output)

1. Files changed.
2. Validations run: each exact command and its exact output.
3. Unresolved risks or ambiguities.
4. Which acceptance criteria you believe are met, one by one.
