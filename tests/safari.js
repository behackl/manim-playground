// Runs every example in the real Safari through safaridriver (WebDriver):
// opens each from the gallery, waits for its run, reads the status and log.
// Playwright's WebKit is close to Safari but not the same (caching, workers).
//
//   safaridriver -p 4444 &          # once: Safari > Settings > Developer >
//   node tests/safari.js [URL]      #   "Allow remote automation"
//
// URL defaults to the dev server (pnpm dev). Safari opens a window; one
// session at a time.
const url = process.argv[2] ?? "http://localhost:5173/manim/web/";
const driver = "http://localhost:4444";

async function call(method, path, body) {
  const response = await fetch(driver + path, {
    method, headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await response.json();
  if (json.value?.error) throw new Error(`${json.value.error}: ${json.value.message}`);
  return json.value;
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const { sessionId } = await call("POST", "/session", { capabilities: { alwaysMatch: { browserName: "safari" } } });
const exec = (script) => call("POST", `/session/${sessionId}/execute/sync`, { script, args: [] });
async function until(condition, ms = 180_000) {
  for (const start = Date.now(); Date.now() - start < ms; await sleep(250)) {
    if (await exec(`return ${condition}`).catch(() => false)) return true;
  }
  return false;
}
const idle = `document.getElementById("run")?.disabled === false
  && !/Rendering|Loading/.test(document.getElementById("status").textContent)`;

let failed = 0;
try {
  await call("POST", `/session/${sessionId}/window/rect`, { width: 1400, height: 900 });
  const started = Date.now();
  await call("POST", `/session/${sessionId}/url`, { url });
  await until(`/rendered in/.test(document.getElementById("status")?.textContent ?? "")`);
  console.log(`loaded in ${((Date.now() - started) / 1000).toFixed(1)} s`);

  await exec(`document.querySelector(".scene-switch").click(); return 1`);
  const ids = await exec(`return [...document.querySelectorAll(".card[data-example]")].map((c) => c.dataset.example)`);
  await exec(`document.querySelector("dialog.gallery").close(); return 1`);
  for (const id of ids) {
    await exec(`document.querySelector(".scene-switch").click();
                document.querySelector('.card[data-example="${id}"]').click(); return 1`);
    await sleep(300);
    const ok = await until(idle);
    await sleep(1200);
    const [status, log] = await exec(
      `return [document.getElementById("status").textContent, document.getElementById("log").textContent]`);
    const bad = !ok || log.trim() !== "" || !/rendered in|interactive/.test(status);
    if (bad) failed++;
    const error = log.trim() ? ` | ${log.trim().split("\n").at(-1).slice(0, 120)}` : "";
    console.log(`${bad ? "FAIL" : "ok  "} ${id} | ${status.slice(0, 80)}${error}`);
  }
} finally {
  await call("DELETE", `/session/${sessionId}`).catch(() => {});
}
process.exit(failed ? 1 : 0);
