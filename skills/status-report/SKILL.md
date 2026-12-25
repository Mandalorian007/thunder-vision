---
name: status-report
description: Write or update an HTML status page the user reads on the project's Status page in Thunder Vision. Use when asked for a status, progress or visibility report, an HTML report or dashboard on the current project, or to keep one up to date while working. Replaces emailing HTML, publishing an artifact or starting a server for this.
---

# Status report

Write plain HTML to `.thunder-vision/status.html` at the top of the current
checkout (in a worktree, the worktree's own top folder). It appears on
the project's Status page in Thunder Vision within seconds and reloads on every
change. Don't start a server, publish or email it.

1. If `.thunder-vision/README.md` exists, read it: it has the theme's classes
   and an example. If the folder doesn't exist, create it with a `.gitignore`
   containing `*`; Thunder Vision adds the README once it sees the folder.
2. Write HTML with no CSS of its own; the theme handles light, dark and phones.
   Add CSS only for something the theme can't do.
3. Order: where things stand in a sentence or two, **Needs you**
   (`<section class="needs-you">`), progress, what changed, evidence, then
   detail in `<details>`. Leave out empty sections.
4. Report honestly: failing tests, skipped steps and anything unchecked belong
   on the page. Say when it was written.
5. Update `status.html` in place. Use another name (`plan.html`) only for a
   separate subject. Never include passwords, keys or tokens.

When finished, tell the user it is on the project's Status page.
