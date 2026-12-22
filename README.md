# Paradoxiie Launcher

One place to install, play and update Matt's games: **Hullbreak 3D**, **Enemy Skies**, **SCP-MTF Command** and **Paralysed Mind**.

**Get it:** download **paradoxiie-launcher-…-setup.exe** from the [latest release](https://github.com/mattyysekk/paradoxiie-launcher/releases/latest)
and run it. It installs without admin rights, puts a shortcut on the desktop and keeps itself up to date.

- **Install / Play / Update** for each game, with the newest version's notes.
- **Update by itself**: on for each game unless you switch it off. A game that's running updates when you close it.
- **Sign in with GitHub** for the games that are by invitation: the launcher shows a code, you type it in on GitHub, and
  from then on those games install and update like the others. The launcher never sees your password.
- Hullbreak installs exactly where its own installer puts it, so a copy you already have is found and kept.
  Enemy Skies goes in `%LOCALAPPDATA%\Paradoxiie Launcher\Games`.

## How it works

- `games.json` (this repo, `main`) is the library. The launcher reads it on every start, so adding a game here
  shows it to everyone without a launcher update. Each game points at a releases repository, public or private:
  - `kind: "nsis"`: the release has a setup .exe (Hullbreak, from `mattyysekk/hullbreak-releases`). The launcher runs it
    silently and finds the installed game through Windows' installed-apps list.
  - `kind: "zip"`: the release has a `…windows.zip` (Enemy Skies, from `mattyysekk/enemy-skies-releases`; SCP-MTF
    Command, from `mattyysekk/scp-mtf-releases`; Paralysed Mind, from `mattyysekk/paralysed-mind-releases`). The launcher unzips it into its Games folder.
- **Small updates:** a release can also carry a `.pack` and a `.chunks.json` (made by `.github/paradoxiie/pack.mjs` in
  the game's releases repository): the built game cut into pieces where its content says. To update, the launcher cuts
  the copy on this PC the same way, keeps every piece it has and downloads only the missing ones (ranges of the pack),
  so an update costs about what changed (a megabyte or two) instead of the whole game. Every piece is checked against
  its hash; if anything doesn't add up, or most of the game changed, it falls back to the full download. Hullbreak is
  patched in place (only the changed files, its uninstaller stays); Enemy Skies is rebuilt beside the old copy and
  swapped in. The cutting in `src/main/delta.ts` and in `pack.mjs` must stay the same.
- The newest release of each game comes from GitHub's API, checked on start, every 30 minutes and when the window comes
  back after a while. A public repository needs no sign-in; a private one is asked for in the player's name (below).
- Releasing the launcher: raise `version` in `package.json` and push. The workflow builds the installer and publishes
  the release; everyone's launcher updates itself.

## Private games

A game whose releases repository is private can only be installed and updated by people who were invited to that
repository. Nothing has to be set for it: the launcher notices when a repository is private, and asks for a sign-in.
Without one the copy on the PC still plays; it just doesn't get updates.

**Signing in** (`src/main/account.ts`) is GitHub's device flow through a GitHub App that may only read files. The app's
pass works for 8 hours and is renewed by itself; it opens only repositories that the app is installed on **and** the
player can see. It's kept encrypted by Windows, is only ever sent to GitHub, and never goes in the log. (A private file is
served from a storage address that GitHub gives out for a few minutes; the launcher asks for that address signed in and
downloads from it without the pass: `src/main/download.ts`.)

Set up once, by the owner of the repositories:

1. GitHub, Settings, Developer settings, GitHub Apps, **New GitHub App**. Any name, this repository as the homepage,
   **Enable Device Flow** on, Webhook **Active** off, Repository permissions **Contents: Read-only**, and installable on
   **Any account** (otherwise only the owner can sign in).
   [This link](https://github.com/settings/apps/new?name=Paradoxiie%20Launcher&url=https%3A%2F%2Fgithub.com%2Fmattyysekk%2Fparadoxiie-launcher&public=true&webhook_active=false&contents=read)
   fills all of that in except **Enable Device Flow**.
2. **Generate a private key.** GitHub wants one before it lets you install the app. The launcher never uses it: delete the
   .pem file it downloads, and never share it.
3. **Install App**, on the private releases repositories only.
4. Put the app's **Client ID** in `games.json` (that one is no secret; there's no need for a client secret at all):
   `"signIn": { "clientId": "Iv23li…" }`. Launchers pick it up on their next start.

Inviting a player: the releases repository, Settings, Collaborators, **Add people**. They accept, and sign in in the
launcher. On a personal account a collaborator can also change that repository, so only invite people you trust with it.

## Developing

```
npm install
npm run dev      # run it
npm run build    # typecheck + build
```

`tests/signin.mjs` runs the launcher against a stand-in for GitHub (`tests/github.mjs`): signing in, invitations, private
installs and small updates, renewals, signing out. How to run it is at its top.

Testing switches (environment variables): `PARADOXIIE_API` (a stand-in for api.github.com), `PARADOXIIE_GITHUB` (one for
github.com's sign-in), `PARADOXIIE_CATALOG` (a games.json path or URL), `PARADOXIIE_GAMES` (the Games folder),
`PARADOXIIE_ANY_OS=1` (allow installs off Windows), `PARADOXIIE_NO_SELF_UPDATE=1`.
