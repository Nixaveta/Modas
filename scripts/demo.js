import { trial } from "./trial.js";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { local } from "./local.js";
import { api } from "../src/api.js";
import { receive, indexObject } from "../src/mail.js";

const { env, rules, objects } = local();
for (const name of ["atlas", "luna", "nova", "orbit", "sage", "studio", "zen"])
  rules.create(name + "@example.com");
const samples = [
  [
    "studio",
    "Mira Chen",
    "The spring collection is ready",
    "Hi there,\n\nThe first proofs of our spring collection are ready for review. I’ve included the new cover and a revised introduction in the shared folder.\n\nCould you take a look at the opening pages before Friday? I’m especially curious about the balance between the photographs and the type.\n\nThanks,\nMira",
  ],
  [
    "luna",
    "Northstar",
    "Welcome to your workspace",
    "Your new workspace is ready. You can now invite your team and start your first project.",
  ],
  [
    "atlas",
    "Theo Park",
    "A few notes from yesterday",
    "I gathered the highlights of our discussion into a short list.\n\n1. Finalize the layout\n2. Review the new icons\n3. Schedule a walkthrough",
  ],
  [
    "orbit",
    "Field Notes",
    "Weekend reading list",
    "Here are three essays we loved this week.",
  ],
  [
    "nova",
    "June Moreno",
    "Your reservation is confirmed",
    "We’re looking forward to seeing you at the studio on Thursday.",
  ],
  [
    "luna",
    "Forma",
    "Your monthly summary",
    "You finished four projects this month.",
  ],
  [
    "sage",
    "Ellis Grant",
    "Revised project timeline",
    "We moved the final review to Tuesday.",
  ],
  [
    "atlas",
    "Workshop",
    "Registration complete",
    "Thank you for joining our typography workshop.",
  ],
];
for (const [i, [name, sender, subject, text]] of samples.entries()) {
  const to = name + "@example.com";
  const raw =
    "From: " +
    sender +
    " <hello@example.org>\r\nTo: " +
    to +
    "\r\nSubject: " +
    subject +
    "\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n" +
    text;
  await receive({ to, raw }, env);
  const key = [...objects.keys()].at(-1);
  objects.get(key).uploaded = new Date(Date.now() - (i * i * 42 + 3) * 60000);
  await indexObject(env, key);
}
const files = {
  "/": ["index.html", "text/html; charset=utf-8"],
  "/app.js": ["app.js", "text/javascript"],
  "/style.css": ["style.css", "text/css"],
  "/dm.woff2": ["dm.woff2", "font/woff2"],
};
let status = "Run npm run demo:mail to try a temporary inbox.";
async function startTrial() {
  status = "Connecting to Mail.tm�";
  let account;
  try {
    account = await trial(async (recipient, raw) => {
      const key = "incoming/" + crypto.randomUUID();
      await env.MAIL.put(key, raw, { customMetadata: { recipient } });
      await indexObject(env, key);
    });
  } catch (error) {
    status = error.message + " Sample messages remain available.";
    console.warn(status);
    return;
  }
  const ready = "Send a test email to " + account.address;
  status = ready;
  console.log(ready);
  let timer;
  async function poll() {
    try {
      await account.poll();
      status = ready;
    } catch {
      status = ready + " � Sync interrupted. Retrying�";
    }
    timer = setTimeout(poll, 15000);
  }
  process.once("SIGINT", async () => {
    clearTimeout(timer);
    try {
      await account.close();
    } catch {
      console.warn("Temporary account deletion failed.");
    }
    process.exit();
  });
  await poll();
}

createServer(async (req, res) => {
  if (!["127.0.0.1:8788", "localhost:8788"].includes(req.headers.host))
    return res.writeHead(403).end();
  if (req.url === "/trial")
    return res
      .writeHead(200, { "Content-Type": "text/plain; charset=utf-8" })
      .end(status);
  if (files[req.url]) {
    const [file, type] = files[req.url];
    return res
      .writeHead(200, { "Content-Type": type })
      .end(readFileSync("demo-dist/" + file));
  }
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const request = new Request("http://127.0.0.1:8788" + req.url, {
    method: req.method,
    headers: req.headers,
    body: chunks.length ? Buffer.concat(chunks) : undefined,
  });
  const response = await api(request, env, rules);
  res
    .writeHead(response.status, Object.fromEntries(response.headers))
    .end(Buffer.from(await response.arrayBuffer()));
}).listen(8788, "127.0.0.1", () => {
  console.log("Modas demo ready on port 8788");
  if (process.argv.includes("--mail")) startTrial();
});
