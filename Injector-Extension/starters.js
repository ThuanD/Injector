/**
 * Short starting points for the editor. The ones that show something use
 * Injector.ui, so there is little to read and they all look the same.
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
  const button = Injector.ui.button('Copy page title', async () => {
    // What the button does
    await navigator.clipboard.writeText(document.title);
    button.label('Copied');
    setTimeout(() => button.label('Copy page title'), 1500);
  });
})();`,
    },
    {
      label: "Show a message",
      name: "Show a message",
      code: `(() => {
  Injector.ui.toast('This page has ' + document.links.length + ' links.');
})();`,
    },
    {
      label: "Ask with a form",
      name: "Find words",
      code: `(() => {
  const panel = Injector.ui.panel({
    title: 'Find words',
    fields: {
      words: { label: 'Words', placeholder: 'For example: free delivery', required: true },
      exact: { label: 'Match capital letters', value: false },
    },
    buttons: {
      // What the first button does
      Count: ({ words, exact }) => {
        const same = (text) => (exact ? text : text.toLowerCase());
        const count = same(document.body.innerText).split(same(words)).length - 1;
        panel.say(count + ' found on this page.');
      },
    },
  });
})();`,
    },
    { label: "CSS and JavaScript", name: "", code: InjectorPrompt.SKELETON },
  ];
})();
