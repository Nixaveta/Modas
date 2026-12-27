import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";

test("R2 stores an email stream without an intrinsic length byte-for-byte", async (t) => {
  const { outputFiles } = await build({
    stdin: {
      resolveDir: process.cwd(),
      contents: `
        import worker from "./src/worker.js";

        export default {
          async fetch(request, env) {
            // A JS stream does not carry the request's Content-Length to R2.
            const bytes = new Uint8Array(await request.arrayBuffer());
            const raw = new ReadableStream({
              start(controller) {
                controller.enqueue(bytes.slice(0, 5));
                controller.enqueue(bytes.slice(5));
                controller.close();
              }
            });
            await worker.email({ to: "Test@example.com", raw, rawSize: bytes.length }, env);
            return new Response("Stored");
          }
        };
      `,
    },
    bundle: true,
    format: "esm",
    write: false,
  });
  const runtime = new Miniflare(convertV4MiniflareOptions({
    modules: true,
    script: outputFiles[0].text,
    compatibilityDate: "2026-06-01",
    bindings: { DOMAIN: "example.com" },
    r2Buckets: ["MAIL"],
  }));
  t.after(() => runtime.dispose());

  const body = new TextEncoder().encode("Subject: Test\r\n\r\nCafé\r\n");
  const response = await runtime.dispatchFetch("http://localhost/", { method: "POST", body });
  assert.equal(response.status, 200, await response.text());
  const bucket = await runtime.getR2Bucket("MAIL");
  const { objects } = await bucket.list({ prefix: "incoming/" });
  assert.equal(objects.length, 1);
  const mail = await bucket.get(objects[0].key);
  assert.equal(mail.customMetadata.recipient, "test@example.com");
  assert.deepEqual(new Uint8Array(await mail.arrayBuffer()), body);
});
