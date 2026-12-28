# Session pull requests

A Pi Roam plugin. It lists the GitHub pull requests a session's agent made or mentioned under the session's row in the
left rail, as a short tree. Each line shows the pull request's state, number and title.

![A session's pull requests as a tree under its row in the rail: two open, one closed, one draft, two merged](docs/rail.png)

- Open pull requests are green, drafts are grey, merged ones are purple and closed ones are red.
- Click a line to open the pull request on GitHub.
- Point at a line and click the cross to take it off the list. It comes back if the agent names it again.
- A list of more than six shows the newest five. **Show more** opens the rest.

It is the Pi Roam version of [Agent PRs](https://github.com/sviataslau/herdr-agent-prs), a mod for Herdr.

## Install

You need Pi Roam 1.12 or newer, and the [`gh`](https://cli.github.com) CLI on the Pi's machine, signed in
(`gh auth login`) to an account that can read your repositories.

```sh
pi-roam plugin install https://github.com/sviataslau/pi-roam-session-prs
```

Or use **Add plugin** on the Plugins page, with the same address.

## How it finds pull requests

A session's worker reads what its agent writes. A pull request counts in two cases:

- The agent's own message has a full link: `https://github.com/<owner>/<repo>/pull/<number>`.
- A tool call ran `gh pr create`, and its output has the link.

Links that other tools print do not count, for example the output of `gh pr list`. The agent only looked at those.

When a conversation answers for the first time after the plugin starts, the worker also reads the earlier messages
that the conversation still holds. So a session that made its pull requests before you installed the plugin gets its
list at its next answer.

## How it keeps states up to date

The Pi's server keeps the list and asks GitHub with `gh pr view`:

| The pull request | Asked again |
| --- | --- |
| New on the list | At once |
| Open or draft | Every 3 minutes |
| Merged or closed | Every 6 hours |
| The last ask failed | After 5 minutes |
| GitHub has no such pull request | Never. It is not shown. |

The server asks whether or not a page is open, and for sessions that are not running. It stops asking about an open
pull request that no session named for 60 days.

## Limits

- Only the Pi's owners see the lists, and only for sessions whose row the rail shows.
- Only full links are found. Short references like `owner/repo#123` are not.
- Earlier messages are read only back to the conversation's last compaction.
- `gh` runs on the Pi's machine with that machine's sign-in, also for sessions that work on another machine.

## Develop

```sh
npm test   # the link finder, the gh output reader and the refresh rule
```

## Credit

The marks are from [Lucide](https://lucide.dev) (ISC licence).
