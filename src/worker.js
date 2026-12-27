import { createRemoteJWKSet, jwtVerify } from "jose";
import { receive, queue } from "./mail.js";
import { routing } from "./rules.js";
import { api } from "./api.js";

let keys;
async function authorized(request, env) {
  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!token || !env.ACCESS_AUD || !env.ACCESS_ISSUER || !env.OWNER_EMAIL)
    return false;
  keys ??= createRemoteJWKSet(
    new URL("/cdn-cgi/access/certs", env.ACCESS_ISSUER),
  );
  try {
    const { payload } = await jwtVerify(token, keys, {
      issuer: env.ACCESS_ISSUER,
      audience: env.ACCESS_AUD,
      algorithms: ["RS256"],
      requiredClaims: ["exp", "email"],
    });
    return payload.email.toLowerCase() === env.OWNER_EMAIL.toLowerCase();
  } catch {
    return false;
  }
}

export default {
  email: receive,
  queue,
  async fetch(request, env) {
    if (!(await authorized(request, env)))
      return new Response("Forbidden", { status: 403 });
    const isApi = new URL(request.url).pathname.startsWith("/api/");
    const result = isApi
      ? await api(request, env, routing(env))
      : await env.ASSETS.fetch(request);
    const response = new Response(result.body, result);
    response.headers.set("Cache-Control", "private, no-store");
    response.headers.set("X-Content-Type-Options", "nosniff");
    response.headers.set("Referrer-Policy", "no-referrer");
    response.headers.set(
      "Content-Security-Policy",
      "default-src 'self'; img-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'",
    );
    return response;
  },
};
