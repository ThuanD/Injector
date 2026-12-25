// Finds syntax errors without running the code. Chrome reads a whole script
// before it starts, so a mistake is reported first. If there is none, the
// "throw" on the first line stops the script before it reaches the user's code.
addEventListener("message", ({ data, source }) => {
  if (source !== parent || typeof data?.code !== "string") return;
  let problem = null;
  const listen = (event) => {
    event.preventDefault();
    if (event.error instanceof SyntaxError) problem = { message: event.error.message.replace(/^Failed to execute .*? on .*?: /, ""), line: event.lineno - 1 };
  };
  addEventListener("error", listen);
  const script = document.createElement("script");
  // The same wrapper as in background.js, so "return" and "await" are judged the same.
  script.textContent = `throw 0; (function (injectorRun) {\n${data.code}\n});`;
  document.body.append(script);
  script.remove();
  removeEventListener("error", listen);
  parent.postMessage({ id: data.id, problem }, "*");
});
parent.postMessage({ ready: true }, "*");
