import { setTimeout as delay } from "node:timers/promises";

// Single-use test mailbox. The CLI holds the credentials only in process memory.
export async function trial(deliver, send = fetch) {
  let token;
  const seen = new Set();
  async function call(path, method = "GET", data) {
    await delay(160);
    const headers = { Accept: "application/ld+json" };
    if (data) headers["Content-Type"] = "application/json";
    if (token) headers.Authorization = "Bearer " + token;
    const response = await send("https://api.mail.tm/" + path, {
      method,
      headers,
      body: JSON.stringify(data),
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok)
      throw Error("Mail.tm request failed (" + response.status + ").");
    return response.status === 204 ? null : response.json();
  }
  const domains = (await call("domains"))["hydra:member"];
  const domain = domains.find((item) => item.isActive && !item.isPrivate);
  if (!domain) throw Error("Mail.tm has no available public domain.");
  const address =
    "modas" + crypto.randomUUID().slice(0, 8) + "@" + domain.domain;
  const credentials = { address, password: crypto.randomUUID() };
  const account = await call("accounts", "POST", credentials);
  token = (await call("token", "POST", credentials)).token;
  return {
    address,
    async poll() {
      const messages = (await call("messages"))["hydra:member"];
      for (const message of messages) {
        if (seen.has(message.id)) continue;
        const source = await call("sources/" + encodeURIComponent(message.id));
        if (typeof source.data !== "string")
          throw Error("Missing message source.");
        await deliver(address, source.data);
        seen.add(message.id);
      }
    },
    close: () => call("accounts/" + encodeURIComponent(account.id), "DELETE"),
  };
}
