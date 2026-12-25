/** Looks for mistakes in code while it is being typed. The code never runs here. */
const InjectorSyntax = (() => {
  const waiting = new Map();
  let frame = null;
  let count = 0;

  const open = () =>
    (frame ??= new Promise((done) => {
      const el = document.createElement("iframe");
      el.src = "check.html";
      el.hidden = true;
      addEventListener("message", ({ source, data }) => {
        if (source !== el.contentWindow) return;
        if (data.ready) return done(el);
        waiting.get(data.id)?.(data.problem);
        waiting.delete(data.id);
      });
      document.body.append(el);
    }));

  /** CSS never fails as a whole, so look for the mistakes that lose rules. */
  function css(code) {
    const blank = (text) => text.replace(/[^\n]/g, " ");
    const text = code.replace(/\/\*[\s\S]*?\*\/|"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'/g, blank);
    const lineAt = (at) => text.slice(0, at).split("\n").length;
    const opened = [];
    for (const { 0: sign, index } of text.matchAll(/[{}]/g)) {
      if (sign === "{") opened.push(index);
      else if (!opened.length) return { message: "This } has no { before it", line: lineAt(index) };
      else opened.pop();
    }
    if (opened.length) return { message: "This { is never closed with }", line: lineAt(opened.pop()) };
    return null;
  }

  function explain({ message, line }, code) {
    if (/^\s*<|^\s*```/.test(code)) return { message: "Paste only the code, without HTML tags or ``` around it", line: 1 };
    const lines = code.split("\n").length;
    if (line > lines) return { message: "The code stops too early. A }, ) or ] is probably missing", line: lines };
    return { message, line: Math.max(1, line) };
  }

  /** @returns {Promise<{message: string, line: number} | null>} null: nothing wrong, or not known */
  async function check(code) {
    if (!code.trim()) return null;
    // JavaScript cannot start like this, so it is CSS, maybe unfinished.
    const start = code.replace(/^(\s*\/\*[\s\S]*?\*\/)+/, "").trim();
    if (/^([.#*:@]|\[[^\]]*\]\s*\{)/.test(start) || InjectorPrompt.asScript(code) !== code) return css(code);
    const id = ++count;
    const answer = open().then(
      (el) =>
        new Promise((done) => {
          waiting.set(id, done);
          el.contentWindow.postMessage({ id, code }, "*");
        }),
    );
    // Never keep someone from saving because the check itself got stuck.
    const problem = await Promise.race([answer, new Promise((done) => setTimeout(done, 2000, null))]);
    return problem ? explain(problem, code) : null;
  }

  return { check };
})();
