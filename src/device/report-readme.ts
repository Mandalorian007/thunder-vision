/** Left in each `.thunder-vision/` as README.md, for whoever writes the pages. */
export const README = `# Status pages for this project

Any \`.html\` file in this folder shows up in Thunder Vision, on this project's
Status page. Write the file and it appears within a couple of seconds; change
it and the open page reloads itself. There is no server to
start and nothing to publish, commit or email.

- \`status.html\` opens first. Other pages (\`plan.html\`, \`benchmarks.html\`)
  are listed beside it, newest first.
- It works like a local website: relative images, CSS, scripts, links between
  pages, \`fetch("data.json")\`, \`localStorage\` and CDN libraries are all fine.
  Only files in this folder are served. Subfolders work; dotfiles don't, and
  neither does a symlink that leads out of the folder.
- In a git worktree, use the worktree's own folder. Its pages are listed on the
  project under the branch's name.
- This folder ignores itself in git (see its \`.gitignore\`). Edit that file if
  you want this project's pages committed.

## Writing a good status page

Someone will read it on a phone, between other things. Usual order; skip what
doesn't apply:

1. One or two sentences: where things stand right now.
2. **Needs you**: decisions or actions only the person can take.
3. Progress: what is done, in progress and next.
4. What changed since the last update.
5. Evidence: test results, numbers, screenshots. Say what wasn't checked.
6. Detail in \`<details>\`, so the page stays short.

Update \`status.html\` in place instead of adding dated copies. Say when it was
written. Never put passwords, keys or tokens in a page.

## Theme

Write plain HTML with no CSS and it gets Thunder Vision's look, light and dark,
on any screen size. Headings, tables, lists, code, \`<details>\` and
\`<progress>\` are styled, plus a few classes:

\`\`\`html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Checkout rewrite</title>
  </head>
  <body>
    <h1>Checkout rewrite</h1>
    <p>Payments work end to end. Refunds are next.</p>

    <section class="needs-you">
      <h2>Needs you</h2>
      <ul><li>Pick the refund window: 14 or 30 days.</li></ul>
    </section>

    <div class="tiles">
      <div class="tile"><b>42/45</b> tests passing</div>
      <div class="tile"><b>3</b> steps left</div>
    </div>
    <progress value="7" max="10"></progress>

    <table>
      <tr><th>Step</th><th>State</th></tr>
      <tr><td>Payments</td><td><span class="ok">done</span></td></tr>
      <tr><td>Refunds</td><td><span class="warn">in progress</span></td></tr>
      <tr><td>Old API</td><td><span class="bad">failing</span></td></tr>
    </table>
    <p class="muted">Written 14:05, 3 March.</p>
  </body>
</html>
\`\`\`

A page that brings its own CSS (a \`<style>\`, a stylesheet or Tailwind) is left
exactly as written. To choose yourself, add one of these to \`<head>\`:

- \`<meta name="tv-theme" content="on">\`: the theme underneath your own CSS.
  Your rules always win. Its colors are \`var(--tv-bg)\`, \`--tv-card\`,
  \`--tv-text\`, \`--tv-muted\`, \`--tv-border\`, \`--tv-accent\`, \`--tv-ok\`,
  \`--tv-warn\` and \`--tv-bad\`.
- \`<meta name="tv-theme" content="off">\`: no theme, even on a plain page.
`;
