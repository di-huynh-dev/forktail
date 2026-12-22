import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { join } from "node:path";
import { createRemote, git, root } from "./workspace.mjs";

// A password-protected Git server on localhost, through Git's own CGI program.
export const login = { user: "demo", password: "secret" };

function startServer() {
  const expected = `Basic ${Buffer.from(`${login.user}:${login.password}`).toString("base64")}`;
  const server = createServer((request, response) => {
    if (request.headers.authorization !== expected) {
      response.writeHead(401, { "WWW-Authenticate": 'Basic realm="forktail sandbox"' }).end();
      return;
    }
    const [path, query = ""] = (request.url ?? "/").split("?");
    const backend = spawn("git", ["http-backend"], {
      env: {
        ...process.env,
        GIT_PROJECT_ROOT: root,
        GIT_HTTP_EXPORT_ALL: "1",
        PATH_INFO: path,
        QUERY_STRING: query,
        REQUEST_METHOD: request.method,
        CONTENT_TYPE: request.headers["content-type"] ?? "",
        CONTENT_LENGTH: request.headers["content-length"] ?? "",
        HTTP_CONTENT_ENCODING: request.headers["content-encoding"] ?? "",
        GIT_PROTOCOL: request.headers["git-protocol"] ?? "",
        REMOTE_USER: login.user,
        REMOTE_ADDR: "127.0.0.1",
      },
    });
    request.pipe(backend.stdin);
    const chunks = [];
    backend.stdout.on("data", (chunk) => chunks.push(chunk));
    backend.on("close", () => {
      const output = Buffer.concat(chunks);
      const end = output.indexOf("\r\n\r\n");
      const headers = {};
      let status = 200;
      for (const line of output.subarray(0, Math.max(end, 0)).toString().split("\r\n")) {
        const [name, ...value] = line.split(": ");
        if (name.toLowerCase() === "status") status = Number.parseInt(value.join(": "), 10);
        else if (name) headers[name] = value.join(": ");
      }
      response.writeHead(status, headers).end(end < 0 ? output : output.subarray(end + 4));
    });
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

export async function addPrivateRemote(repository) {
  const server = await startServer();
  const host = `http://127.0.0.1:${server.address().port}`;
  const url = `${host}/private.git`;
  const path = join(root, "private.git");
  createRemote(path);
  git(path, ["config", "http.receivepack", "true"]);
  git(repository, ["push", "--quiet", path, "main"]);
  git(repository, ["remote", "add", "private", url]);
  // The throwaway login must not reach the user's real credential helper, or a proxy.
  git(repository, ["config", `credential.${host}.helper`, ""]);
  git(repository, ["config", `http.${url}.proxy`, ""]);
}
