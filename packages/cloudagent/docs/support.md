# Support

A support case is a question or a problem for the people who run the hosted
platform. You write it in the dashboard, or from the command line, and the
answer comes back in the same place and to your email. A platform you host
yourself has no support cases.

## Opening a case

In the dashboard, open the menu with your name and choose **Support**, then
**New case**.

- **Category**: what it is about.
- **Severity**: low, normal, high or urgent. Say how much of your work it
  stops.
- **Subject and message**: what you did, what you expected and what you saw.
  A run id or the text of an error saves a question.
- **Files**: up to three, 2 MB each: images, PDF or text.

Or in a terminal:

```bash
cloudagent support open "Runs stop at step two" --category agents --severity high \
  --message "Since this morning every run of daily stops at step two" --file ./log.txt
```

Never put a password, a key or a card number in a case. Support does not ask
for them.

## Who reads it

An owner or admin of the whole organization reads every case in it, signed in or
with their own `cloudagent login`. Everyone else reads the cases they opened. An API
key made by hand reads only the cases it opened itself, whatever its role; those
owners and admins read them too.

## The answer

A case is **waiting for support**, **waiting for you** or **closed**. When a
time is promised for the first answer, the case shows it. When support answers,
the person who opened the case gets an email (for a case an API key opened,
nobody does: read the answer on the case), and the whole conversation stays on
the case.

Write on the case to answer. Writing on a closed case opens it again.

## Closing it

Close a case when you no longer need it, and say whether it was solved. You can
open it again at any time, with or without a message.

The same over the API: [`/v1/support-cases`](api). In the command line:
[`cloudagent support`](cli).
