# Injector.chrome Implementation Plan

**Goal:** Scripts can call every Chrome API; Move a Login becomes an ordinary template.
**Architecture:** A Proxy in the isolated world sends `{path, args}` to the background, which calls `chrome.*`. Events use one port per listener. The template does the rest with `Injector.ui` and page storage.
**Tech Stack:** Plain JavaScript, Manifest V3. Tests drive Chromium with Playwright, outside the repository.
**Spec:** docs/superpowers/specs/2026-12-26-injector-chrome-design.md

## Global Constraints
- No API or domain blocklist. No line about logins left in core.
- Grant label: "Use every Chrome API: cookies and logins of all websites, tabs, history and more".
- Login file format stays `injector-login` version 1.

## Review Focus
- Arguments with functions: a readable error, not a silent loss.
- Missing Chrome permission: the error names it.
- Load on the wrong website, wrong password, expired file: own login untouched.
- Failure halfway: cookies and storage are put back.
- Service worker sleeps: events continue.

### Task 1: Injector.chrome
**Files:** `manifest.json`, `shared.js`, `background.js`
**Produces:** `InjectorNeeds.GRANTS.chrome`, `InjectorNeeds.permissionsFor(code, optional) -> string[]`, `InjectorNeeds.permissionOf(path, names) -> string|undefined`, `Injector.chrome.*`, `injectorRun.tabId`
- [ ] Test: ungranted refused; `cookies.getAll` sees HttpOnly; `runtime.id()` reads a value; function argument refused; missing permission named; `tabs.onUpdated` arrives, also after the worker was stopped; the page sees no `Injector`
- [ ] Implement, run, pass

### Task 2: Permissions in the editor, Settings and import
**Files:** `options.js`, `options.html`
- [ ] Test: saving a ticked script requests the permissions it names; "Allow all" gets every optional one; import drops the `chrome` grant and says so
- [ ] Implement, run, pass

### Task 3: Template v2, and removal from core
**Files:** `templates.js`, `template-versions.json`; delete `login.html`, `login.css`, `login.js`, `login-file.js`
- [ ] Test with two profiles: round trip with and without password, a 2.5.1 file, wrong password, expired, wrong site, stale storage gone, rollback
- [ ] Implement, run, pass

### Task 4: Words
**Files:** `prompt.js`, `README.md`, `release.yml`, version 2.6.0; Injector-Web: `tools/guides.mjs`, then sync from the local folder and build
- [ ] `check-templates --check` passes, web build changes only what is expected
