import { plainText } from "./text.js";
import { readMail } from "./mail.js";
import { Problem } from "./rules.js";

const json = (value) => Response.json(value);

async function body(request) {
  if (!request.headers.get("content-type")?.startsWith("application/json"))
    throw new Problem(415, "Expected JSON.");
  return request.json().catch(() => {
    throw new Problem(400, "Invalid input.");
  });
}

async function inbox(db, params) {
  const filters = [];
  const values = [];
  if (params.get("address")) {
    filters.push("recipient=?");
    values.push(params.get("address"));
  }
  if (params.get("unread") === "1") filters.push("unread=1");
  const query = params.get("q")?.trim();
  if (query) {
    filters.push(
      "instr(lower(sender || ' ' || email || ' ' || subject || ' ' || recipient || ' ' || preview),lower(?))>0",
    );
    values.push(query);
  }
  const offset = Number(params.get("offset"));
  if (!Number.isSafeInteger(offset) || offset < 0)
    throw new Problem(400, "Invalid offset.");
  const where = filters.length ? "WHERE " + filters.join(" AND ") : "";
  const { results } = await db
    .prepare(
      `
    SELECT id,recipient,sender,email,subject,preview,received,attachments,unread FROM messages
    ${where} ORDER BY received DESC,id DESC LIMIT 51 OFFSET ?
  `,
    )
    .bind(...values, offset)
    .all();
  const counts = await db
    .prepare(
      "SELECT recipient, SUM(unread) AS unread FROM messages GROUP BY recipient",
    )
    .all();
  return json({
    messages: results.slice(0, 50),
    more: results.length > 50,
    counts: counts.results,
  });
}

async function route(request, env, rules) {
  const url = new URL(request.url);
  const { pathname, searchParams } = url;
  const method = request.method;
  if (method !== "GET" && request.headers.get("X-Modas") !== "1") {
    throw new Problem(403, "Invalid request.");
  }
  if (pathname === "/api/addresses") {
    if (method === "GET")
      return json({ domain: env.DOMAIN, addresses: await rules.list() });
    if (method === "POST") {
      const { name } = await body(request);
      if (
        typeof name !== "string" ||
        !/^[a-z0-9][a-z0-9._-]{0,63}$/.test(name) ||
        name.includes("..") ||
        name.endsWith(".")
      ) {
        throw new Problem(
          400,
          "Use letters, digits, dots, underscores or hyphens. Start with a letter or digit.",
        );
      }
      await rules.create(name + "@" + env.DOMAIN);
      return json({ ok: true });
    }
  }
  const address = pathname.match(/^\/api\/addresses\/([a-zA-Z0-9_-]+)$/);
  if (address && ["PATCH", "DELETE"].includes(method)) {
    const enabled = method === "DELETE" ? null : (await body(request)).enabled;
    if (method === "PATCH" && typeof enabled !== "boolean")
      throw new Problem(400, "Invalid status.");
    await rules.change(address[1], enabled);
    return json({ ok: true });
  }
  if (pathname === "/api/messages" && method === "GET")
    return inbox(env.DB, searchParams);
  const match = pathname.match(
    /^\/api\/messages\/([a-f0-9-]{36})(?:\/files\/(\d+))?$/,
  );
  if (match) {
    const [, id, file] = match;
    const db = env.DB;
    if (method === "DELETE" && !file) {
      await env.MAIL.delete("incoming/" + id);
      await db.prepare("DELETE FROM messages WHERE id=?").bind(id).run();
      return json({ ok: true });
    }
    if (method === "PATCH" && !file) {
      const { unread } = await body(request);
      if (typeof unread !== "boolean")
        throw new Problem(400, "Invalid status.");
      await db
        .prepare("UPDATE messages SET unread=? WHERE id=?")
        .bind(Number(unread), id)
        .run();
      return json({ ok: true });
    }
    if (method === "GET") {
      const mail = await readMail(env, id);
      if (!mail) throw new Problem(404, "Message unavailable.");
      if (file) {
        const attachment = mail.attachments[Number(file)];
        if (!attachment) throw new Problem(404, "Attachment unavailable.");
        const name = (attachment.filename || "attachment").replace(
          /[^a-zA-Z0-9._ -]/g,
          "_",
        );
        return new Response(attachment.content, {
          headers: {
            "Content-Type": "application/octet-stream",
            "Content-Disposition": 'attachment; filename="' + name + '"',
          },
        });
      }
      return json({
        text: plainText(mail),
        files: mail.attachments.map((item) => item.filename || "attachment"),
      });
    }
  }
  throw new Problem(404, "Not found.");
}

export async function api(request, env, rules) {
  try {
    return await route(request, env, rules);
  } catch (error) {
    if (error instanceof Problem)
      return Response.json({ error: error.message }, { status: error.status });
    return Response.json(
      { error: "Request failed. Please retry." },
      { status: 500 },
    );
  }
}
