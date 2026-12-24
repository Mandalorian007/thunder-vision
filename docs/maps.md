# Maps

The **Map** tab shows the repo a session is in as a 3D map, drawn by
[Holoscape](https://github.com/Mandalorian007/holoscape): its history on a
timeline, and the work going on now in every worktree.

There is nothing to set up. The first time you open the tab, the device reads
the repo's history and makes its map; after that, commits and edits show up by
themselves while you look. It needs a git repo with at least one commit.
Worktrees share their repo's map.

## Names

Maps made here are named after your folders, and nothing leaves the machine.
Holoscape can also have Claude name the parts, which reads better. That sends
file names, line counts, commit subjects and the README to Anthropic through
your Claude Code login and counts toward your plan, so it only happens when you
ask, on the machine the repo is on:

```sh
npx holoscape add ~/repos/my-app --redraw --model=opus
```

The tab picks that map up, and from then on Claude also names new parts of that
repo while you look at it. `--redraw --no-ai` goes back. A `holoscape.atlas`
committed in the repo is used as it is.

## How it runs

- Holoscape's own page server runs in a worker thread of the device, started on
  first use, so a big repo can't hold up a terminal. It listens on a random
  loopback port and answers only the device.
- The page comes through the [second port](status-pages.md#the-second-port),
  under `/_map/<device>/`, so it can't reach your terminals. As with status
  pages, anyone who can open Thunder Vision can see every map, and a status
  page's script could read them.
- A first map is made in a thread of its own, so the maps already open carry on.
  A very large repo can take minutes; the tab says so, and trying again joins
  the same run.
- `patches/holoscape@*.patch` holds fixes that aren't in a Holoscape release
  yet: it doesn't follow links out of a repo, and it never starts naming a map
  whose folder was deleted. Drop the patch once a release has them.
- Maps are kept in `~/.holoscape`, the library `npx holoscape` uses. Delete a
  folder there to start that map over.
- The map is always dark, whichever theme the rest is in.
