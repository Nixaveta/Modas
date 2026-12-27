import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { Problem } from "../src/rules.js";

export function local() {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync("migrations/0001_inbox.sql", "utf8"));
  const objects = new Map();
  const addresses = new Map();
  const rules = {
    list: () => [...addresses.values()],
    create(address) {
      if (this.list().some((item) => item.address === address))
        throw new Problem(409, "Address already exists.");
      const id = crypto.randomUUID();
      addresses.set(id, { id, address, enabled: true });
    },
    change(id, enabled) {
      if (!addresses.has(id)) throw new Problem(404, "Unknown address.");
      if (enabled === null) addresses.delete(id);
      else addresses.get(id).enabled = enabled;
    },
  };
  const env = {
    DOMAIN: "example.com",
    DB: {
      prepare(sql) {
        const statement = db.prepare(sql);
        function bind(...args) {
          return {
            first: () => statement.get(...args),
            all: () => ({ results: statement.all(...args) }),
            run: () => statement.run(...args),
          };
        }
        return { bind, ...bind() };
      },
    },
    MAIL: {
      async put(key, raw, { customMetadata }) {
        const data = await new Response(raw).arrayBuffer();
        objects.set(key, {
          customMetadata,
          uploaded: new Date(),
          arrayBuffer: () => data,
        });
      },
      get: (key) => objects.get(key),
      head: (key) => objects.get(key),
      delete: (key) => objects.delete(key),
    },
  };
  return { rules, env, objects, db };
}
