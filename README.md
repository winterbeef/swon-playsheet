# Stars Without Number play sheet

Static web app. Runs in a browser on its own and as an Owlbear Rodeo extension.

- `src/`, `public/`, `build.mjs`: source. `npm install`, then `node build.mjs` writes `dist/`.
  For a site in a subfolder: `BASE=https://host/folder/ node build.mjs`.
- Custom content goes in `addon` in `src/rules.js`, with its name in `addonNames` and any description in `addonText`.
  To change a weapon's rolls, target `{ rolls: ['attack'], from: 'self' }` or `{ rolls: ['damage'], from: 'self' }`; the build stops on `computed` targets, which the engine ignores.
  In Claude Code, `/add-custom-item` does this for you. `node .claude/skills/add-custom-item/check.mjs` shows what each custom item changes.
- `dist/` is not committed; host its contents. Character data does not belong in this repository.

Install in Owlbear Rodeo: profile, Add Extension, paste `https://<site>/manifest.json`, then enable it in the room.
Level up, under Character, rolls hit points, asks for a focus at levels 2, 5, 7 and 10, and gives skill points to spend. Adding a focus on its own also raises the skill that comes with it (three skill points' worth, rulebook p. 57), or leaves skills alone if you say so. Removing the focus takes that back; if the sheet has no record of a raise, it asks first.
Characters live in the room's metadata (16 kB for the room, shared by all extensions) and are readable by everyone in it.
A token linked under Character carries HP and AC for Stat Bubbles, and initiative rolls for Owlbear's Initiative Tracker or Pretty Sordid. Rolls the GM keeps private are not sent.
Roll history and the last-opened character are kept in each person's browser, separately for each room.

## Publishing

`.github/workflows/publish.yml` builds every pull request, and on each merge to `main` uploads `dist/` to https://stars.wellingtonfan.com and checks that the new files are live.
The upload deletes anything in the site folder that isn't part of the build, except `.well-known`.
To publish again without a merge: Actions, Publish, Run workflow.

It needs two repository secrets: `DEPLOY_SSH_KEY`, a private key used only for this, and `DEPLOY_KNOWN_HOSTS`, the server's `known_hosts` lines.
To revoke access, remove the `swn-github-deploy` line from `~/.ssh/authorized_keys` on the server.
