import http from "node:http";
import { execFile } from "node:child_process";
import { createDomeryOAuth } from "./src/oauth.ts";
import { existsSync, mkdirSync } from "node:fs";
const tokenFile = process.env.HOME + "/.dsh/dsh-ai-mola-video/production/token";
if (existsSync(tokenFile)) throw Error("Production credentials already exist");
mkdirSync(process.env.HOME + "/.dsh/dsh-ai-mola-video/production", {
  mode: 0o700,
  recursive: true,
});
const host = "127.0.0.1";
const server = http.createServer(async (req, res) => {
  if (req.url?.split("?")[0] !== oauth.callbackPath) {
    res.writeHead(404);
    res.end();
    return;
  }
  await oauth.handleCallback(req, res);
  if (existsSync(tokenFile)) {
    console.log("authorized");
    stop();
  }
});
function stop() {
  clearTimeout(timeout);
  server.close();
  oauth.dispose();
}
const timeout = setTimeout(stop, 600000);
const oauth = createDomeryOAuth(
  {
    oauthRedirectUri: "",
    oauthAuthorizeUrl: "https://domery.ai/connect/authorize",
    oauthTokenUrl: "https://domery.ai/external/abi_shakespeare/oauth/token",
    oauthClientId: "deepseek-harness",
    oauthScope: "skills",
    requestTimeoutMs: 30000,
    tokenFile,
  },
  { getOrigin: () => "http://" + host + ":" + server.address().port },
);
server.listen(0, host, () => {
  const { authorizeUrl } = oauth.startLogin("zh");
  execFile("open", [authorizeUrl], (err) =>
    console.log(err ? "Browser open failed" : "Opened Domery OAuth"),
  );
});
