export class Problem extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function routing(env) {
  const root =
    "https://api.cloudflare.com/client/v4/zones/" +
    env.ZONE_ID +
    "/email/routing/rules";
  async function request(path, method = "GET", data) {
    const response = await fetch(root + path, {
      method,
      headers: {
        Authorization: "Bearer " + env.ROUTING_TOKEN,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(data),
    });
    const result = await response.json();
    if (!response.ok || !result.success) {
      throw new Problem(
        502,
        "Cloudflare could not complete the request. Check routing rules and permissions.",
      );
    }
    return result;
  }

  function definition(address, enabled) {
    return {
      name: "Modas: " + address,
      matchers: [{ type: "literal", field: "to", value: address }],
      actions: [{ type: "worker", value: [env.WORKER_NAME] }],
      enabled,
    };
  }

  function managed(rule) {
    const address = rule.matchers?.[0]?.value;
    const action = rule.actions?.[0];
    return (
      address?.endsWith("@" + env.DOMAIN) &&
      rule.name === "Modas: " + address &&
      rule.matchers.length === 1 &&
      rule.matchers[0].type === "literal" &&
      rule.matchers[0].field === "to" &&
      rule.actions.length === 1 &&
      action.type === "worker" &&
      action.value?.length === 1 &&
      action.value[0] === env.WORKER_NAME
    );
  }

  return {
    async list() {
      const rules = [];
      for (let page = 1; ; page++) {
        const { result, result_info } = await request(
          "?per_page=50&page=" + page,
        );
        rules.push(...result);
        if (page >= (result_info?.total_pages ?? 1)) break;
      }
      return rules.filter(managed).map((rule) => ({
        id: rule.id,
        address: rule.matchers[0].value,
        enabled: rule.enabled,
      }));
    },
    async create(address) {
      await request("", "POST", definition(address, true));
    },
    async change(id, enabled) {
      const { result } = await request("/" + id);
      if (!managed(result))
        throw new Problem(403, "This address is not managed by Modas.");
      if (enabled === null) await request("/" + id, "DELETE");
      else
        await request(
          "/" + id,
          "PUT",
          definition(result.matchers[0].value, enabled),
        );
    },
  };
}
