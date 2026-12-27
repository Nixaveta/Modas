import { plainText } from "./text.js";
import PostalMime from "postal-mime";

export async function receive(message, env) {
  const recipient = message.to.toLowerCase();
  if (!recipient.endsWith("@" + env.DOMAIN)) {
    message.setReject("Unknown domain");
    return;
  }
  const key = "incoming/" + crypto.randomUUID();
  const options = { customMetadata: { recipient } };
  if (!(message.raw instanceof ReadableStream)) {
    // The local demo supplies MIME strings or bytes with a known length.
    await env.MAIL.put(key, message.raw, options);
    return;
  }

  // R2 needs a known length. Drain the pipe concurrently to avoid backpressure.
  const { readable, writable } = new FixedLengthStream(message.rawSize);
  await Promise.all([
    message.raw.pipeTo(writable),
    env.MAIL.put(key, readable, options),
  ]);
}

async function digest(data) {
  const bytes = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(bytes), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
}

async function fingerprint(mail, recipient) {
  if (!mail.messageId) return null;
  const parts = [];
  for (const file of mail.attachments) {
    parts.push([file.filename, await digest(file.content)]);
  }
  const identity = [
    recipient,
    mail.messageId,
    mail.from,
    mail.date,
    mail.subject,
    mail.text,
    mail.html,
    parts,
  ];
  return digest(new TextEncoder().encode(JSON.stringify(identity)));
}

export async function indexObject(env, key) {
  if (!/^incoming\/[a-f0-9-]{36}$/.test(key)) return;
  const object = await env.MAIL.get(key);
  if (!object) return;
  const id = key.slice("incoming/".length);
  const { recipient } = object.customMetadata;
  const mail = await PostalMime.parse(await object.arrayBuffer());
  const hash = await fingerprint(mail, recipient);
  const row = await env.DB.prepare(
    `
    INSERT INTO messages (id,recipient,sender,email,subject,preview,received,attachments,fingerprint)
    VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING RETURNING id
  `,
  )
    .bind(
      id,
      recipient,
      mail.from?.name?.slice(0, 200) || "",
      mail.from?.address?.slice(0, 320) || "",
      mail.subject?.slice(0, 500) || "(No subject)",
      plainText(mail).replace(/\s+/g, " ").slice(0, 160),
      object.uploaded.getTime(),
      mail.attachments.length,
      hash,
    )
    .first();
  if (!row && hash) {
    const existing = await env.DB.prepare(
      "SELECT id FROM messages WHERE fingerprint=?",
    )
      .bind(hash)
      .first();
    if (existing && existing.id !== id) await env.MAIL.delete(key);
  }
  // A concurrent delete may have removed the original while it was being parsed.
  if (!(await env.MAIL.head(key))) {
    await env.DB.prepare("DELETE FROM messages WHERE id=?").bind(id).run();
  }
}

export async function queue(batch, env) {
  for (const event of batch.messages) {
    await indexObject(env, event.body.object.key);
    event.ack();
  }
}

export async function readMail(env, id) {
  const object = await env.MAIL.get("incoming/" + id);
  if (!object) return null;
  return PostalMime.parse(await object.arrayBuffer());
}
