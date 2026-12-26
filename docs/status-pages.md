# Status pages

Each project has two views: **Status** and [**Map**](maps.md). Status shows the
HTML files in `.thunder-vision/` at the top of the project, so an agent can
report by writing a file: nothing to publish, email or serve.

```
~/repos/my-app/.thunder-vision/
  status.html     opens first
  plan.html       any other page, listed newest first
  data.json       whatever the pages load
  README.md       the rules, for the agent (written for you)
  .gitignore      "*" (written for you)
```

A page works like a local website: relative files, links, `fetch`,
`localStorage` and CDN libraries are fine. An open page reloads within about
2 seconds of a change, a dot on Status marks one you haven't seen, and the
arrow button above the page opens it in its own browser tab. Its address is the
file's path, so it keeps working with nothing running.

## Setting a project up

Open the project and press **Ask the agent for one**. That makes the folder and
types a request into the project's session, which you send with Enter. With no
session running, it starts an agent with that request. Making the folder
yourself works too: Thunder Vision adds the README and `.gitignore`
when it sees one, and never changes either once it is there. To commit a
project's pages, edit that `.gitignore`.

A worktree has its own folder, and its pages are listed on the project's page
under its branch. The home folder has none: `~/.thunder-vision` is Thunder Vision's own data.

To have Claude Code know the convention in every project, copy the skill:
`cp -R skills/status-report ~/.claude/skills/`.

## Theme

A page with no CSS gets Thunder Vision's look, light and dark. One that brings
its own is left alone. `<meta name="tv-theme" content="on">` (or `off`) decides
it by hand. The classes are in the README each folder gets
(`src/device/report-readme.ts`).

## The second port

Pages can run any script, so they come from a port of their own,
`hub.reports_port` (default: the hub's port + 2). To the browser that is another
site, and the hub refuses its calls, so a page can't reach your terminals. It
needs its own line once, for all projects:

```sh
tailscale serve --bg --https=7702 http://127.0.0.1:7702
tailscale serve status        # must say "(tailnet only)"
```

What to know about it:

- It is read only and serves nothing but [maps](maps.md) and the inside of
  project `.thunder-vision/` folders: no dotfiles, and no symlinks leading out.
- Anyone who can open Thunder Vision can read every project's pages. The same
  checks apply as on the hub, `allowed_logins` included.
- All pages share one origin, so a page's script can read other projects' pages,
  maps and `localStorage` if it knows their paths. Don't put secrets in one.
- Files are sent whole, up to 50 MB, so long videos won't seek.
