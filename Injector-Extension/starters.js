/**
 * Short starting points for the editor. Each one is complete: scripts carry
 * their own CSS and share nothing, so they keep working when copied elsewhere.
 */
const InjectorStarters = (() => {
  const css = (id, rules) => `(() => {
  const ID = '${id}';
  const page = document.documentElement;
  if (page.hasAttribute('data-' + ID)) return;
  page.setAttribute('data-' + ID, '');

  const CSS = \`
${rules}
  \`;

  // Unlike a style element, this also works on sites that forbid inline styles.
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(CSS);
  document.adoptedStyleSheets.push(sheet);
})();`;

  return [
    {
      label: "Change the look",
      name: "Change the look",
      code: css(
        "my-look",
        `    /* Gone */
    .sidebar, #promo { display: none !important; }

    /* Different */
    h1 { color: #ff6b1a !important; }

    /* Bigger and wider */
    main { font-size: 18px !important; max-width: 1200px !important; }`,
      ),
    },
    {
      label: "Dark colours",
      name: "Dark colours",
      code: css(
        "my-dark-colours",
        `    /* Flip every colour, then flip pictures and videos back. */
    html { background: #fff; filter: invert(0.92) hue-rotate(180deg); }
    img, video, picture, canvas, iframe { filter: invert(1) hue-rotate(180deg); }`,
      ),
    },
    {
      label: "Easy reading",
      name: "Easy reading",
      code: css(
        "my-easy-reading",
        `    article, main { max-width: 70ch !important; margin-inline: auto !important; }
    article p, main p { font: 20px/1.6 Georgia, serif !important; }`,
      ),
    },
    {
      label: "Add a button",
      name: "My button",
      code: `(() => {
  const ID = 'my-button';
  if (document.getElementById(ID)) return;

  const LABEL = 'Copy page title';
  const onClick = async (button) => {
    // What the button does
    await navigator.clipboard.writeText(document.title);
    button.textContent = 'Copied';
    setTimeout(() => (button.textContent = LABEL), 1500);
  };

  const CSS = \`
    button { padding: 12px 16px; border: 0; background: #ff6b1a; color: #0d0d0d; font: 600 14px system-ui, sans-serif; cursor: pointer; }
    button:hover { background: #0d0d0d; color: #fff; }
  \`;

  // A shadow root keeps the site's CSS out, and this CSS in.
  const host = document.createElement('div');
  host.id = ID;
  host.style.cssText = 'all:initial;position:fixed;right:16px;bottom:16px;z-index:2147483646';
  const root = host.attachShadow({ mode: 'open' });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(CSS);
  root.adoptedStyleSheets = [sheet];
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = LABEL;
  button.addEventListener('click', () => onClick(button));
  root.append(button);
  document.body.append(host);
})();`,
    },
    {
      label: "Show a message",
      name: "Show a message",
      code: `(() => {
  const ID = 'my-message';

  const CSS = \`
    p { margin: 0; padding: 14px 18px; background: #0d0d0d; color: #fff; font: 500 15px/1.4 system-ui, sans-serif; }
  \`;

  const say = (text, seconds = 4) => {
    document.getElementById(ID)?.remove();
    // A shadow root keeps the site's CSS out, and this CSS in.
    const host = document.createElement('div');
    host.id = ID;
    host.style.cssText = 'all:initial;position:fixed;left:16px;bottom:16px;z-index:2147483646';
    const root = host.attachShadow({ mode: 'open' });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(CSS);
    root.adoptedStyleSheets = [sheet];
    const message = document.createElement('p');
    message.setAttribute('role', 'status');
    message.textContent = text;
    root.append(message);
    document.body.append(host);
    setTimeout(() => host.remove(), seconds * 1000);
  };

  // When to say it
  say('This page has ' + document.links.length + ' links.');
})();`,
    },
    { label: "CSS and JavaScript", name: "", code: InjectorPrompt.SKELETON },
  ];
})();
