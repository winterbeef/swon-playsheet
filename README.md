# Stars Without Number play sheet

Static web app. Runs in a browser on its own and as an Owlbear Rodeo extension.

- `src/`, `public/`, `build.mjs`: source. `npm install`, then `node build.mjs` writes `dist/`.
  For a site in a subfolder: `BASE=https://host/folder/ node build.mjs`.
- `dist/` is not committed; host its contents. Character data does not belong in this repository.

Install in Owlbear Rodeo: profile, Add Extension, paste `https://<site>/manifest.json`, then enable it in the room.
Characters live in the room's metadata (16 kB for the room, shared by all extensions) and are readable by everyone in it.
A token linked under Character carries HP and AC for Stat Bubbles, and initiative rolls for Owlbear's Initiative Tracker or Pretty Sordid. Rolls the GM keeps private are not sent.
Roll history and the last-opened character are kept in each person's browser, separately for each room.
