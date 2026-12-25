# <img src="Injector-Extension/icons/icon128.png" width="36" alt=""> Injector

> Make any website behave. A free, open-source Chrome extension that runs scripts on the pages you choose: hide clutter, auto-scroll, or anything you can describe.

![Version](https://img.shields.io/badge/version-2.3.0-ff6b1a?style=flat-square)
![License](https://img.shields.io/badge/license-GPL--3.0-ff6b1a?style=flat-square)
![Manifest](https://img.shields.io/badge/manifest-v3-ff6b1a?style=flat-square)
![Price](https://img.shields.io/badge/price-free-ff6b1a?style=flat-square)

---

## Introduction

**Injector** is a free, open-source Chrome extension and user script manager. It changes the websites you visit. Start from a template, let an AI write a script, or write your own JavaScript. Until you add one, it changes nothing.

🌐 **Try it on the landing page:** [injector.thuandv.top](https://injector.thuandv.top)

## Features

- **Your scripts**: run JavaScript automatically on the addresses you choose
- **9 templates**: hide ads, cookie banners or anything you point at, auto-scroll, block new windows, ring when a price or text changes, download images, ambient light for YouTube, save Douyin videos, back up and restore local storage, send a Telegram message
- **Ask AI**: say what you want, point at the part of the page you mean, and copy a complete prompt for ChatGPT, Claude or Gemini. Injector sends nothing itself
- **Plain CSS works too**: paste CSS in the editor and Injector turns it into a script. Short starters cover a new look, dark colours, a button or a message
- **Single-page apps**: scripts run again when the address changes without a page load
- **API requests**: isolated scripts can call the endpoints you approve through `Injector.request()`
- **Export and import**: keep all your scripts in one JSON file

### Allow User Scripts

Two things need Chrome's “Allow User Scripts” switch: scripts that call an API, and scripts on sites whose security policy blocks added code. Turn it on from **Settings** in the script manager. Everything else works without it.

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

Updating from 2.1.1? What you saved in the Hide and Scroll tabs becomes scripts by itself.

### With AI

1. On the website, open the popup and select **Ask AI for a script**
2. Say what you want, then select **Point at it on the page** and click the part you mean
3. Copy the prompt into ChatGPT, Claude or Gemini. It can include text from the page, so read it first
4. Paste the reply back and select **Make it a script**. Read the code before you save it

### URL Pattern

| Pattern | Meaning |
|---|---|
| `*` | Run on all pages |
| `*.youtube.com` | All of YouTube, with or without a subdomain |
| `*.tiki.vn/product/*` | Tiki product pages on `www` and other subdomains |
| `github.com/issues` | Any address that contains this text |
| `https://docs.google.com/*` | All Google Docs |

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
