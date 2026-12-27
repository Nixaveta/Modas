import test from "node:test";
import assert from "node:assert/strict";
import { api } from "../src/api.js";
import { receive, queue } from "../src/mail.js";
import { routing } from "../src/rules.js";
import worker from "../src/worker.js";
import { local } from "../scripts/local.js";
import { trial } from "../scripts/trial.js";

function setup() {
  const { env, rules, objects } = local();
  function request(path, method = "GET", data) {
    return api(
      new Request("https://example.com/api/" + path, {
        method,
        headers: { "X-Modas": "1", "Content-Type": "application/json" },
        body: JSON.stringify(data),
      }),
      env,
      rules,
    );
  }
  async function send(to, raw) {
    await receive({ to, raw }, env);
    const key = [...objects.keys()].at(-1);
    const event = { body: { object: { key } }, ack() {} };
    await queue({ messages: [event, event] }, env);
  }
  return { request, send, objects };
}

const raw = [
  "From: Team <team@example.net>",
  "To: someone@example.com",
  "Message-ID: <test@example.net>",
  "Subject: News",
  "Content-Type: text/html",
  "",
  "<script>secret</script><p>Hello &amp; welcome</p>",
].join("\r\n");

test("index by envelope recipient, deduplicate retries and preserve different payloads", async () => {
  const { send, request, objects } = setup();
  await send("one@example.com", raw);
  await send("one@example.com", raw);
  await send("two@example.com", raw);
  await send("one@example.com", raw + " Updated");
  assert.equal(objects.size, 3);
  const inbox = await (
    await request("messages?address=two@example.com")
  ).json();
  assert.equal(inbox.messages.length, 1);
  assert.equal(inbox.counts.length, 2);
  const path = "messages/" + inbox.messages[0].id;
  const detail = await (await request(path)).json();
  assert.equal(detail.text, "Hello & welcome");
  await request(path, "PATCH", { unread: false });
  assert.equal(
    (await (await request("messages?unread=1")).json()).messages.length,
    2,
  );
  await request(path, "DELETE");
  assert.equal(objects.size, 2);
  assert.equal((await request(path)).status, 404);
});

test("attachments download separately as binary", async () => {
  const { send, request } = setup();
  await send(
    "one@example.com",
    [
      "Content-Type: multipart/mixed; boundary=x",
      "",
      "--x",
      "Content-Type: text/plain",
      "",
      "Hello",
      "--x",
      "Content-Type: text/html",
      'Content-Disposition: attachment; filename="test.html"',
      "",
      "<b>test</b>",
      "--x--",
    ].join("\r\n"),
  );
  const { messages } = await (await request("messages")).json();
  assert.equal(messages[0].attachments, 1);
  const response = await request("messages/" + messages[0].id + "/files/0");
  assert.equal(
    response.headers.get("Content-Type"),
    "application/octet-stream",
  );
  assert.match(response.headers.get("Content-Disposition"), /^attachment/);
  assert.match(await response.text(), /test/);
});

test("only manage this worker's named rules, preserve history after deletion", async (t) => {
  const { request, send } = setup();
  assert.equal(
    (await request("addresses", "POST", { name: "a@b" })).status,
    400,
  );
  await request("addresses", "POST", { name: "one" });
  const list = async () =>
    (await (await request("addresses")).json()).addresses;
  const path = "addresses/" + (await list())[0].id;
  await send("one@example.com", raw);
  await request(path, "PATCH", { enabled: false });
  assert.equal((await list())[0].enabled, false);
  await request(path, "DELETE");
  assert.equal((await list()).length, 0);
  assert.equal((await (await request("messages")).json()).messages.length, 1);
  const mock = t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      success: true,
      result: { name: "Other", matchers: [{ value: "one@example.com" }] },
    }),
  );
  await assert.rejects(
    routing({ DOMAIN: "example.com" }).change("test", null),
    /not managed/,
  );
  assert.equal(mock.mock.callCount(), 1);
});

test("private API and assets reject unauthenticated requests", async () => {
  for (const path of ["/", "/api/messages"]) {
    assert.equal(
      (await worker.fetch(new Request("https://example.com" + path), {}))
        .status,
      403,
    );
  }
});

test("Mail.tm trial imports each source once and closes the account", async () => {
  const received = [];
  const responses = [
    { "hydra:member": [{ domain: "example.org", isActive: true }] },
    { id: "demo" },
    { token: "fixture" },
    { "hydra:member": [{ id: "one" }] },
    { data: raw },
    { "hydra:member": [{ id: "one" }] },
    {},
  ];
  const inbox = await trial(
    (to, source) => received.push([to, source]),
    async () => Response.json(responses.shift()),
  );
  await inbox.poll();
  await inbox.poll();
  await inbox.close();
  assert.deepEqual(received, [[inbox.address, raw]]);
  assert.equal(responses.length, 0);
});
