// The playground with publishing, against a mock GitHub, on one address:
//
//   pnpm dev:publish [--port 5173] [--origin https://…]
//
// The publish service runs at /publish/ and the mock at /mock-github/, behind
// Vite's proxy. --origin is the address people open, if it isn't localhost.
import { parseArgs } from "node:util";
import { createServer } from "vite";
import { createMockGithub } from "../publish/mock-github.js";
import { createPublisher } from "../publish/server.js";

const { values } = parseArgs({ options: { port: { type: "string", default: "5173" }, origin: { type: "string" } } });
const port = Number(values.port);
const origin = values.origin ?? `http://localhost:${port}`;
const listen = (server) => new Promise((resolve) =>
  server.listen(0, "127.0.0.1", () => resolve(`http://127.0.0.1:${server.address().port}`)));

const github = createMockGithub({ base: "/mock-github" });
const mock = await listen(github.server);
const { server } = createPublisher({
  clientId: "mock-client", clientSecret: "mock-secret",
  publicUrl: `${origin}/publish`, playgroundUrl: `${origin}/manim/web/`,
  githubUrl: `${mock}/mock-github`, githubApi: `${mock}/mock-github`, authorizeUrl: `${origin}/mock-github/login/oauth/authorize`,
});
const service = await listen(server);

// Roam's port forwards rewrite Origin along with Host. A real proxy doesn't, and
// the service depends on it: restore what the browser sent.
function restoreOrigin(proxy) {
  proxy.on("proxyReq", (request, { headers }) => {
    if (headers["x-forwarded-host"] && headers.origin === `http://${headers.host}`) {
      request.setHeader("Origin", `${headers["x-forwarded-proto"]}://${headers["x-forwarded-host"]}`);
    }
  });
}

process.env.VITE_PUBLISH_URL = "/publish/";
process.env.VITE_GITHUB_API = "/mock-github";
const vite = await createServer({
  configFile: new URL("../vite.config.js", import.meta.url).pathname,
  server: {
    host: "127.0.0.1", port, strictPort: true, allowedHosts: [new URL(origin).hostname],
    proxy: { "/publish": { target: service, configure: restoreOrigin }, "/mock-github": mock },
  },
});
await vite.listen();
console.log(`playground: ${origin}/manim/web/  (publishing to a mock GitHub, gists last until this stops)`);
