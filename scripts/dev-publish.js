// The playground with publishing, against a mock GitHub:
//
//   pnpm dev:publish [--port 5173] [--origin https://…]
//
// Each has an origin of its own (a port), as when deployed: browsers treat that
// differently. With --origin, the one address people open instead of localhost,
// the service is at /publish/ and the mock at /mock-github/, behind Vite's proxy.
import { readFileSync, readdirSync } from "node:fs";
import { parseArgs } from "node:util";
import { createServer } from "vite";
import { createMockGithub } from "../publish/mock-github.js";
import { createPublisher } from "../publish/server.js";

const { values } = parseArgs({ options: { port: { type: "string", default: "5173" }, origin: { type: "string" } } });
const port = Number(values.port);
const origin = values.origin ?? `http://localhost:${port}`;
const listen = (server, at = 0) => new Promise((resolve) =>
  server.listen(at, "127.0.0.1", () => resolve(`http://localhost:${server.address().port}`)));

const github = createMockGithub({ base: "/mock-github" });
const mock = await listen(github.server);
// The introduction (collections/welcome/), to read it as a visitor would.
const welcome = new URL("../collections/welcome/", import.meta.url);
github.state.gists.set("ca11ab1e", {
  id: "ca11ab1e", owner: "mock-user", public: false, description: "Welcome to the Manim Playground",
  history: [{ version: "0".repeat(40), files: Object.fromEntries(readdirSync(welcome)
    .filter((name) => /\.(py|md)$/.test(name)).map((name) => [name, readFileSync(new URL(name, welcome), "utf8")])) }],
});
const mockUrl = values.origin ? `${origin}/mock-github` : `${mock}/mock-github`;
const publicUrl = values.origin ? `${origin}/publish` : `http://localhost:${port + 1}`;
const { server } = createPublisher({
  clientId: "mock-client", clientSecret: "mock-secret",
  publicUrl, playgroundUrl: `${origin}/manim/web/`,
  githubUrl: `${mock}/mock-github`, githubApi: `${mock}/mock-github`,
  operator: { name: "Nobody (development)", email: "nobody@example.org", logDays: 60 },
  authorizeUrl: `${mockUrl}/login/oauth/authorize`,
});
const service = await listen(server, values.origin ? 0 : port + 1);

// Roam's port forwards rewrite Origin along with Host. A real proxy doesn't, and
// the service depends on it: restore what the browser sent.
function restoreOrigin(proxy) {
  proxy.on("proxyReq", (request, { headers }) => {
    if (headers["x-forwarded-host"] && headers.origin === `http://${headers.host}`) {
      request.setHeader("Origin", `${headers["x-forwarded-proto"]}://${headers["x-forwarded-host"]}`);
    }
  });
}

process.env.VITE_PUBLISH_URL = publicUrl;
process.env.VITE_GITHUB_API = mockUrl;
process.env.VITE_TOUR_GIST = "ca11ab1e";
const vite = await createServer({
  configFile: new URL("../vite.config.js", import.meta.url).pathname,
  server: {
    host: "127.0.0.1", port, strictPort: true, allowedHosts: [new URL(origin).hostname],
    proxy: { "/publish": { target: service, configure: restoreOrigin }, "/mock-github": mock },
  },
});
await vite.listen();
console.log(`playground: ${origin}/manim/web/  (publishing to a mock GitHub, gists last until this stops)\nintroduction: ${origin}/manim/web/gist/#ca11ab1e`);
