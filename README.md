# ⚡ Injector

> Automatically run JavaScript on any website — free, open-source, no Chrome Web Store required.

![Version](https://img.shields.io/badge/version-2.1.1-3dd6f5?style=flat-square)
![License](https://img.shields.io/badge/license-MIT-7c6cf8?style=flat-square)
![Manifest](https://img.shields.io/badge/manifest-v3-2dd4a0?style=flat-square)
![Price](https://img.shields.io/badge/price-free-f5a623?style=flat-square)

---

## Introduction

**Injector** is a Chrome extension that automatically runs JavaScript whenever you open a matching website. Use it to hide elements, automate page tasks, monitor content, or send data to approved API endpoints and webhooks.

🌐 **Visit our landing page:** [injector.thuandv.top](https://injector.thuandv.top)

No programming knowledge required. The extension includes 6 maintained templates across 5 categories and integrated prompts to help you get custom scripts written by ChatGPT.

## Features

- **Auto-inject Scripts** — Scripts automatically run when pages load, supporting URL patterns with wildcard `*`
- **6 Maintained Templates** — Ready to use without coding: block new windows, download images, save Douyin videos, back up local storage, and demonstrate an approved API request
- **AI-assisted** — Built-in prompt templates to get ChatGPT/Gemini to write scripts according to your requirements
- **Hide Elements** — Hide elements by CSS selector directly from popup, no coding required
- **Approved API Requests** — Isolated scripts can send requests to per-script approved endpoints with a URL, method, headers, and body. Use this for webhooks, Telegram, or your own API.
- **SPA Support** — Automatically detects URL changes in React/Vue/Next.js and re-runs scripts at the right time
- **Export/Import** — Backup all scripts to JSON, easily transfer to another machine
- **CSP Bypass** — Uses nonce stealing technique to run scripts on pages with strict Content Security Policy

## Installation

Injector is currently distributed directly through GitHub. Install it manually in 4 steps:

### Step 1 — Download

Download the ZIP file from the [Releases](https://github.com/ThuanD/Injector/releases) page, or use the direct link:

```bash
curl -L https://github.com/ThuanD/Injector/releases/latest/download/Injector-Extension.zip -o Injector.zip
```

### Step 2 — Extract

Extract the ZIP file. You will have the `Injector-main/` directory.

### Step 3 — Enable Developer Mode

Open Chrome, go to `chrome://extensions`, turn on the **Developer mode** toggle in the top right corner.

### Step 4 — Load extension

Click **Load unpacked** → navigate to the `Injector-main` directory → select the subdirectory **`Injector-Extension`**.

The ⚡ icon will appear on your toolbar — installation complete.

## Usage Guide

### Using ready-made templates

1. Click the Injector icon on the toolbar, then select **Manage all scripts**
2. Open **Templates** and select the appropriate template
3. Select **Use Template**, then fill in **URL Pattern** (for example, `*.youtube.com`)
4. Select **Add Script**, then reload the matching page

### Writing scripts with AI

1. Go to the **Guide** page in the Options screen
2. Copy one of the **sample prompts** according to the type of task you want to do
3. Paste into ChatGPT, describe your requirements → get the code
4. Create a new script, paste the code, fill in URL Pattern → save

### URL Pattern

| Pattern | Meaning |
|---|---|
| `*` | Run on all pages |
| `*.youtube.com` | All YouTube pages |
| `*.tiki.vn/product/*` | Only Tiki product pages |
| `https://docs.google.com/*` | All Google Docs |

## Security Warning

JavaScript scripts can access page content and JavaScript-accessible browser storage on sites where you enable them. They cannot read `HttpOnly` cookies, but still require the same care as any code you run in your browser.

- **Do not** paste code from strangers sent via social media, Zalo, Telegram
- **Do not** run scripts on banking, e-wallet, or important login pages
- **Should** read the code carefully or have ChatGPT explain it before running

## Contributing

Pull requests and issues are always welcome. Some ways to contribute:

- Add new templates to `templates.js`
- Fix bugs, improve features
- Improve UI/UX

## Support

If the extension is useful to you, please support the author with a Chupa Chups ☕

[![Buy me a Chupa Chups](https://img.shields.io/badge/Buy%20me%20a%20Chupa%20Chups-🍭-f5a623?style=flat-square)](https://www.buymeacoffee.com/thuandv)

