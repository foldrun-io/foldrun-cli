# Quality

Three ways to know the work is right, each asking a different question at a
different time, and a failure means something different in each, which is
why they stay three. Verify and evals share one set of assertions
(`contains:`, `not-contains:`, `matches:`, `file:`, `judge:`); check only
makes sure an assertion is written correctly; it never tests a reply against
one or calls a `judge:`.

| | when | it asks | a failure |
|---|---|---|---|
| [Check](checks) | before anything runs: after an edit, on deploy | is every file written right, and safe to run? | refuses the deploy; nothing runs, no model is called |
| [Verify](flows#the-rules-in-five-groups) | during a run, after one agent's job in a flow | did this job do what it owed? | the job is retried, then handed to its rescuer |
| [Evaluate](evals) | on deploy, by hand, or over a sample of finished runs | is the agent or flow getting better or worse? | the score drops, and repeated failures can become a proposed fix |

**Check is static**: it reads files and calls no model, so it is free. Run
`cloudagent check` after every edit, the way you would run a typecheck.

**Verify protects this run.** It is written on the flow line, beside
`retry:` and `on-fail:`, because its failure is what sends the job to them.
Put a rule there when it must hold every time: the file exists, the price is
quoted, the JSON parses.

**Evaluate tracks the agent over time.** An eval is its own file,
`evals/<name>.md`, aimed at an agent or a flow. Cases you write run on every
deploy (an offline evaluation: did this change make it worse?); a grader with
`trigger: runs` scores real finished runs (an online evaluation: how is it
doing on the work nobody watched?).

Close the loop: when a real run fails in a new way, add it as an eval case so
it cannot come back unnoticed, and when it is a rule that must always hold,
add it to the flow line's `verify:` as well.
