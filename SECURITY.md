# Security

Ant keeps notes as plain files on your computer and can encrypt whole chambers with the
[age](https://age-encryption.org) format. If you find a security problem, especially anything that
could expose the contents of an encrypted chamber, its key or its password, please report it
privately.

## How to report

Use GitHub's private reporting: go to the
[Security tab](https://github.com/Caracolaracol/ant/security/advisories/new) of the repository and
choose **Report a vulnerability**. Please don't open a public issue.

Include what you found, the steps to reproduce it, the Ant version and your operating system. You
will get an answer as soon as possible, and credit in the release notes if you want it.

## Supported versions

Only the latest release gets security fixes.

## What is in scope

- Encrypted chambers: encryption, key storage, unlocking and locking, files left unencrypted.
- Anything that makes Ant read, write or delete files outside the anthill, or overwrite notes
  without being asked.
- The website (https://caracolaracol.github.io/ant/).

Not in scope: someone with full access to an unlocked computer, or file names (they are visible
on disk by design, as the documentation says).
