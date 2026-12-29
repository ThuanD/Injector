# <img src="Injector-Extension/icons/icon128.png" width="36" alt=""> Injector

> Make any website behave. A free, open-source Chrome extension that runs scripts on the pages you choose: hide clutter, auto-scroll, or anything you can describe.

![Version](https://img.shields.io/badge/version-2.10.0-ff6b1a?style=flat-square)
![License](https://img.shields.io/badge/license-GPL--3.0-ff6b1a?style=flat-square)
![Manifest](https://img.shields.io/badge/manifest-v3-ff6b1a?style=flat-square)
![Price](https://img.shields.io/badge/price-free-ff6b1a?style=flat-square)

---

## Introduction

**Injector** is a free, open-source Chrome extension and user script manager. It changes the websites you visit. Start from a template, let an AI write a script, or write your own JavaScript. Until you add one, it changes nothing.

🌐 **Try it on the landing page:** [injector.thuandv.top](https://injector.thuandv.top)

## Features

- **Your scripts**: run JavaScript automatically on the addresses you choose
- **17 templates**: hide ads, cookie banners or anything you point at, auto-scroll, read chapter after chapter on one page, block new windows, stop ad scripts from loading, copy text where a website forbids it, read a page with its translation under each paragraph, control the speed of any video, ring when a price or text changes, download images, ambient light for YouTube, skip the sponsors in YouTube videos, save Douyin videos, back up and restore local storage, clear the cache and cookies of one website, move a login to another browser, send a Telegram message
- **Ask AI**: say what you want, point at the part of the page you mean, and copy a complete prompt for ChatGPT, Claude or Gemini. Injector sends nothing itself
- **Plain CSS works too**: paste CSS in the editor and Injector turns it into a script. Short starters cover a new look, dark colours, a button or a message
- **Single-page apps**: scripts run again when the address changes without a page load
- **Ready-made parts**: scripts can show a window with a form, a button, a message, a tooltip or a question with `Injector.ui`, without writing any CSS
- **Mistakes found early**: the editor points at syntax errors while you type, without running the code
- **More than a page can do**: with your permission for each script, call an API, keep private data, show notifications and save files
- **Every Chrome API**: tick it for a script, and `Injector.chrome` gives it cookies, tabs, history, bookmarks and everything else an extension can use
- **Move a login**: with the template of that name, open an account in another browser without typing its password there. The session travels in a file, with or without a password of its own
- **Export and import**: keep all your scripts in one JSON file

### Allow User Scripts

Two things need Chrome's “Allow User Scripts” switch: scripts that use `Injector.request`, `store`, `notify`, `download` or `chrome`, and scripts on sites whose security policy blocks added code. Turn it on from **Settings** in the script manager. Everything else works without it.

## Installation

Injector is currently distributed directly through GitHub. Install it manually in 4 steps:

### Step 1 — Download

Download the ZIP file from the [Releases](https://github.com/ThuanD/Injector/releases) page, or use the direct link:

```bash
curl -L https://github.com/ThuanD/Injector/releases/latest/download/Injector-Extension.zip -o Injector.zip
```

### Step 2 — Extract

Extract the ZIP file. You will have the `Injector-Extension` folder. Keep it somewhere it can stay.

### Step 3 — Enable Developer Mode

Open Chrome, go to `chrome://extensions`, turn on the **Developer mode** toggle in the top right corner.

### Step 4 — Load extension

Click **Load unpacked** and select the **`Injector-Extension`** folder.

The Injector icon will appear on your toolbar — installation complete.

## Usage Guide

### From a template

1. Open a website, click the Injector icon and select **Use a template**
2. Pick one. The address of that website is already filled in, for example `*.youtube.com`
3. Switch on **Run automatically**, or leave it off and press **Run** in the popup when you need it
4. Save, then reload the website

**Hide Elements** opens a window on the page where you choose what to hide, point at things or type CSS selectors. It opens by itself on your first visit. Later, press **Run** in the popup or Alt+Shift+H on the page.

**Auto-Scroll** pauses and goes on again with the key `S`. The letter is at the top of the script.

Updating from 2.1.1? What you saved in the Hide and Scroll tabs becomes scripts by itself.

### With AI

1. On the website, open the popup and select **Ask AI for a script**
2. Say what you want, then select **Point at it on the page** and click the part you mean
3. Copy the prompt into ChatGPT, Claude or Gemini. It can include text from the page, so read it first
4. Paste the reply back and select **Make it a script**. Read the code before you save it
5. If it does not work, select **Fix with AI** next to the error. The new prompt has the code, the error and the page; keys and passwords it recognises are left out

### Move a login

1. Turn on **Allow User Scripts**, then add the template **Move a Login** and tick “Use every Chrome API”. Do this in both browsers
2. Open the website where you are signed in, press **Run** in the popup and select **Save this login**. Keep the password for the file or empty it, and choose how long the file works
3. In the other browser, open the same website, press **Run**, select **Load a login** and choose the file

It is an ordinary script, so you can read it and change it. If you sign in through another address, add that address to `ALSO` at the top. Files saved with 2.5 still work.

The file holds the cookies, including `HttpOnly` ones, and the local and session storage of that website. With a password it is encrypted (AES-GCM, PBKDF2 with 600,000 rounds). Websites without https cannot have a file with a password. If loading fails halfway, your own login is put back.

### Every Chrome API

```js
const cookies = await Injector.chrome.cookies.getAll({ domain: "example.com" });
Injector.chrome.tabs.onUpdated.addListener((tabId, change) => console.log(tabId, change));
```

The names are those of the [Chrome extension APIs](https://developer.chrome.com/docs/extensions/reference/api). Tick “Use every Chrome API” for the script first. When you save, Chrome asks for the permissions the code names. For code that chooses while it runs, select **Allow all** in Settings.

- Every call returns a promise, and arguments must be JSON
- A plain value is read like a function: `await Injector.chrome.runtime.id()`
- Events arrive while the page is open
- `injectorRun.tabId` is the tab the script runs in

Nothing is held back, so a script with this tick can use your logins on every website, and read or change your other scripts. You decide which scripts you trust. The tick does not come along when you import a file.

Whoever opens the file is signed in as you. The time limit is for the file: a login that was loaded lasts until the website ends it, so use “Sign out of all devices” there to stop it. It does not work on websites that tie a login to one computer or network, or keep it in IndexedDB. Many services do not allow account sharing.

### When and where a script starts

Under **Advanced** in the editor. Both need **Allow User Scripts**:

- **Starts: Before the page’s own scripts** runs before the website can do anything. `document.body` does not exist yet
- **Also run inside frames** covers embedded players and ads. In a frame of another website, the address must cover the whole site, such as `*.example.com`

**Block New Windows & Tabs** uses both. So does **Video Speed & Keys**. **Hide Elements** and **Block Requests** start early too.

### Block requests

Hiding an ad does not stop it from loading. The template **Block Requests** does: turn on **Allow User Scripts**, add the template, tick “Use every Chrome API” and open the website. It shows which other websites the page loads code from. Tick what you do not want and select **Save and reload**. To change it later, press **Run** in the popup.

The rules only count for that website. They are Chrome’s own network rules (`declarativeNetRequest`), and Injector removes the rules a script made when you switch it off, change it or delete it.

### Copy anything

**Copy Anything** lets you select, copy and right-click on websites that forbid it. Turn on **Allow User Scripts**, so that it starts before the page. If something still refuses, press **Run** in the popup: a window shows the text of the page. It cannot read text inside a picture. If a website needs its own right-click menu, set `MENU` to `false` at the top of the script.

### Clear this site

**Clear This Site** clears the cache, cookies and stored data of the website you are on, and leaves every other website alone. Turn on **Allow User Scripts**, add the template, tick “Use every Chrome API”, leave **Run automatically** off, and press **Run** in the popup when a page looks old, hangs or does not let you sign in. To stay signed in, tick only “Saved files (cache)”.

Clearing cookies signs you out on the other addresses of the same website too. What other Injector scripts saved on the page, such as hidden elements, stays.

### Endless reading

**Endless Reading** adds the next chapter or page below the one you are reading. Limit it to the pages you read, for example `*example.com/*/chapter-*`. If it does not find the next link or the chapter by itself, press **Run** in the popup and point at it.

It loads the page without running its scripts. So it cannot add chapters that a website only fills in with its own code, or that wait behind a check of your browser; it then shows a link to the next page. A chapter added this way may not count as read in your account there.

### Video speed and keys

**Video Speed & Keys** works on ordinary web videos, also in embedded players when the address of the script covers those too, such as `*`. `S` slower, `D` faster, `R` normal speed or your last one, `Z` and `X` 10 seconds back and forward, `P` small window, `A` save the picture. The letters are at the top of the script. Needs **Allow User Scripts** for embedded players.

### URL Pattern

| Pattern | Meaning |
|---|---|
| `*` | Run on all pages |
| `*.youtube.com` | All of YouTube, with or without a subdomain |
| `*.tiki.vn/product/*` | Tiki product pages on `www` and other subdomains |
| `github.com/issues` | Any address that contains this text |
| `https://docs.google.com/*` | All Google Docs |

### Functions for your scripts

| Function | What it does | Needs |
|---|---|---|
| `Injector.ui.panel({ title, fields, buttons })` | A window with a form | – |
| `Injector.ui.button(label, run, { at, after })` | A button in a corner, or after an element | – |
| `Injector.ui.toast(text)`, `tooltip(element, text)` | A short message, an explanation on hover | – |
| `Injector.ui.confirm({ title, text, yes })` | Asks yes or no | – |
| `Injector.ui.accent(colour)` | Changes the orange | – |
| `Injector.store.get(key, fallback)`, `set`, `remove` | Data of this script only, up to 1 MB. Websites cannot read it | Allow User Scripts |
| `Injector.notify({ title, message })` | A notification, at most 10 a minute | Allow User Scripts, a tick for the script |
| `Injector.download({ url or text, filename })` | Saves a file | Allow User Scripts, a tick for the script |
| `Injector.request({ url, method, headers, body })` | Calls an API | Allow User Scripts, the address listed for the script |

Scripts that need “Allow User Scripts” run apart from the page: they can change it, but cannot read its JavaScript variables. The full description, with examples, is in the prompt on the **Ask AI** page.

## Security Warning

JavaScript scripts can access page content and JavaScript-accessible browser storage on sites where you enable them. They cannot read `HttpOnly` cookies, but still require the same care as any code you run in your browser.

- **Do not** paste code from strangers sent via social media, Zalo, Telegram
- **Do not** run scripts on banking, e-wallet, or important login pages
- **Should** read the code, or ask an AI to explain it, before running it

## Contributing

Pull requests and issues are always welcome. Some ways to contribute:

- Add new templates to `templates.js`
- Fix bugs, improve features
- Improve UI/UX

## Support

If the extension is useful to you, please support the author with a Chupa Chups ☕

[![Buy me a Chupa Chups](https://img.shields.io/badge/Buy%20me%20a%20Chupa%20Chups-🍭-ff6b1a?style=flat-square)](https://www.buymeacoffee.com/thuandv)

## License

Injector is free software under the [GNU GPL 3.0](LICENSE) or later, from version 2.2.0.

You may use, change and share it, also commercially. If you share your version, publish its source under the same license and keep the credit **“Based on Injector by ThuanD”** with a link to this repository, as described in [NOTICE](NOTICE). Scripts you write yourself are yours.

The bundled fonts use the [SIL Open Font License](Injector-Extension/fonts).
