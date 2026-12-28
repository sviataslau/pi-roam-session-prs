# Changelog

## [0.1.1]

- Under a session's jobs (the background jobs plugin), the pull requests continue the same tree.

## [0.1.0]

- A session's pull requests listed as a tree under its row in the coding rail, each with its state's mark, number and
  title; a press opens it on GitHub, the cross takes it off the list.
- Pull requests are found in what the agent writes and in the output of `gh pr create`.
- Titles and states come from the `gh` CLI on the Pi's machine and are kept up to date.
