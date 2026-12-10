import assert from "node:assert/strict";
import http from "node:http";
import https from "node:https";

const httpOrigin = process.env.PTK_PLAYGROUND_HTTP_ORIGIN || "http://127.0.0.1:3080";
const httpsOrigin = process.env.PTK_PLAYGROUND_HTTPS_ORIGIN || "https://127.0.0.1:3443";

function request(url, options = {}) {
  return new Promise((resolve, reject) => {
    const target = new URL(url);
    const transport = target.protocol === "https:" ? https : http;
    const req = transport.request(target, {
      method: options.method || "GET",
      headers: options.headers || {},
      rejectUnauthorized: target.protocol === "https:" ? false : undefined
    }, (res) => {
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => resolve({
        status: res.statusCode,
        headers: res.headers,
        body: Buffer.concat(chunks).toString("utf8")
      }));
    });
    req.once("error", reject);
    if (options.body) req.write(options.body);
    req.end();
  });
}

const encodeJwtPart = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
const jwtPayload = encodeJwtPart({ sub: "ptk-playground", scope: "demo" });
const jwtToken = (header, signature = "invalid") => `${encodeJwtPart(header)}.${jwtPayload}.${signature}`;

async function waitForHealth(timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs;
  let lastError;
  while (Date.now() < deadline) {
    try {
      const response = await request(`${httpOrigin}/healthz`);
      if (response.status === 200) return response;
      lastError = new Error(`health endpoint returned HTTP ${response.status}`);
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`container did not become healthy: ${lastError?.message || "timeout"}`);
}

const health = await waitForHealth();
const healthBody = JSON.parse(health.body);
assert.deepEqual({
  ok: healthBody.ok,
  service: healthBody.service,
  mode: healthBody.mode,
  protocol: healthBody.protocol,
  httpsAvailable: healthBody.httpsAvailable
}, {
  ok: true,
  service: "owasp-ptk-playground",
  mode: "route-aware",
  protocol: "http",
  httpsAvailable: true
});

const [playPage, playlistResponse, httpsHealth] = await Promise.all([
  request(`${httpOrigin}/play/?playlist=spa-deep-dive`),
  request(`${httpOrigin}/catalog/playlists.json`),
  request(`${httpsOrigin}/healthz`)
]);
assert.equal(playPage.status, 200, "Play must be available over container HTTP");
assert.equal(playlistResponse.status, 200, "playlist catalogue must be available");
assert.equal(httpsHealth.status, 200, "health must be available over container HTTPS");
assert.equal(JSON.parse(httpsHealth.body).protocol, "https");
const playlists = JSON.parse(playlistResponse.body);
assert.ok(
  playlists.playlists.some((playlist) => playlist.id === "spa-deep-dive"),
  "SPA Deep Dive must be present in the container catalogue"
);

// Public fixture/API smoke only. No browser or PTK engine is driven here.
const workshopChallengeIds = ["saved-workspace", "support-widget", "stored-xss", "on-demand-analytics"];
const workshopPlaylists = playlists.playlists.filter((playlist) => playlist.id === "browser-security-workshop");
assert.equal(workshopPlaylists.length, 1, "Workshop must have one canonical playlist");
assert.deepEqual(workshopPlaylists[0].challengeIds, workshopChallengeIds, "Workshop must retain its exact four cases and order");
const [workshopPage, challengesResponse] = await Promise.all([
  request(`${httpOrigin}/play/?playlist=browser-security-workshop`),
  request(`${httpOrigin}/catalog/challenges.json`)
]);
assert.equal(workshopPage.status, 200, "Workshop Play entry must be available");
assert.equal(challengesResponse.status, 200, "canonical challenge feed must be available");
const challenges = JSON.parse(challengesResponse.body);
assert.equal(challenges.schema, "owasp-ptk-playground-challenges/v1");
const workshopSourceUrls = new Set([
  `${httpOrigin}/assets/vendor/jquery/jquery-3.4.1.min.js`,
  `${httpOrigin}/assets/vendor/jquery/jquery-3.7.1.min.js`
]);
for (const id of workshopChallengeIds) {
  const entries = challenges.challenges.filter((challenge) => challenge.id === id);
  assert.equal(entries.length, 1, `${id} must have one canonical challenge`);
  const challenge = entries[0];
  const pages = [challenge.guidance.route];
  assert.equal(challenge.guidance.route, `./campaigns/${id}/`, `${id} guide route changed`);
  for (const [key, variant] of [["review", "vulnerable"], ["repaired", "fixed"]]) {
    assert.equal(challenge.targets[key]?.route, `./targets/${id}/${variant}/`, `${id}.${key} physical route changed`);
    pages.push(challenge.targets[key].route);
    if (id === "saved-workspace") {
      assert.equal(challenge.targets[key].journey?.childRoute, `/targets/${id}/${variant}/dashboard.html`, "Saved Workspace dashboard route changed");
      pages.push(challenge.targets[key].journey.childRoute);
    }
  }
  for (const route of pages) {
    const url = new URL(route, `${httpOrigin}/`);
    assert.equal(url.origin, new URL(httpOrigin).origin, "Workshop pages must stay on the runtime origin");
    const page = await request(url);
    assert.equal(page.status, 200, `${route} must be available`);
    assert.match(String(page.headers["content-type"]), /^text\/html\b/i, `${route} must return HTML`);
    assert.ok(page.body.length > 0, `${route} must not be empty`);
    for (const match of page.body.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["']/gi)) {
      const source = new URL(match[1], url);
      assert.equal(source.origin, new URL(httpOrigin).origin, "Workshop source assets must remain local");
      assert.equal(source.username, "", "Workshop assets must not contain URL credentials");
      assert.equal(source.password, "", "Workshop assets must not contain URL credentials");
      workshopSourceUrls.add(source.href);
    }
  }
}
for (const url of workshopSourceUrls) {
  const source = await request(url);
  assert.equal(source.status, 200, `${url} must be bundled and available`);
  assert.match(String(source.headers["content-type"]), /^(?:application|text)\/javascript\b/i, `${url} must return JavaScript`);
  assert.ok(source.body.length > 0, `${url} must not be empty`);
}

async function labRequest(route, { method = "GET", cookie, value } = {}) {
  const body = value === undefined ? undefined : JSON.stringify(value);
  return request(`${httpOrigin}${route}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { "content-type": "application/json", "content-length": Buffer.byteLength(body) }),
      ...(cookie ? { cookie } : {})
    },
    body
  });
}

// Use synthetic API sessions on the isolated smoke instance. This establishes
// persistence/authorization/reset contracts, not XSS execution or a native alert.
for (const route of ["/api/labs/me", "/api/labs/stored-xss/messages"]) {
  const response = await labRequest(route);
  assert.equal(response.status, 401, `${route} must require a synthetic session`);
  assert.equal(JSON.parse(response.body).code, "SESSION_REQUIRED");
}
const unauthenticatedReset = await labRequest("/api/labs/reset", { method: "POST" });
assert.equal(unauthenticatedReset.status, 401, "unauthenticated reset must be rejected");
assert.equal(JSON.parse(unauthenticatedReset.body).code, "SESSION_REQUIRED");
const sessions = {};
for (const identity of ["alice", "bob"]) {
  const response = await labRequest("/api/labs/session", { method: "POST", value: { identity } });
  assert.equal(response.status, 200, `${identity} synthetic session must start`);
  assert.equal(JSON.parse(response.body).identity, identity);
  const setCookie = String(response.headers["set-cookie"]?.[0] || "");
  assert.ok(/^ptk_lab_session=[^;]+/.test(setCookie), "synthetic session cookie must be set");
  assert.ok(/; Path=\/api\/labs\//.test(setCookie), "synthetic session cookie path must remain scoped");
  assert.ok(/; HttpOnly(?:;|$)/.test(setCookie), "synthetic session cookie must remain HttpOnly");
  assert.ok(/; SameSite=Strict(?:;|$)/.test(setCookie), "synthetic session cookie must remain SameSite Strict");
  sessions[identity] = setCookie.split(";", 1)[0];
}
assert.ok(sessions.alice !== sessions.bob, "Alice and Bob must have distinct sessions");
let storedSmokeFailure = null;
try {
  for (const identity of ["alice", "bob"]) {
    const response = await labRequest("/api/labs/me", { cookie: sessions[identity] });
    assert.equal(response.status, 200);
    assert.equal(JSON.parse(response.body).identity, identity, "synthetic identities must remain isolated");
  }
  for (let round = 1; round <= 2; round += 1) {
    const reset = await labRequest("/api/labs/reset", { method: "POST", cookie: sessions.alice });
    assert.equal(reset.status, 200);
    assert.equal(JSON.parse(reset.body).code, "LAB_RESET");
    const clean = await labRequest("/api/labs/stored-xss/messages", { cookie: sessions.bob });
    assert.equal(clean.status, 200);
    assert.deepEqual(JSON.parse(clean.body), { ok: true, code: "MESSAGE_LOADED", viewer: "bob", message: "" });
    const message = "<strong>Workshop synthetic storage smoke</strong>";
    const saved = await labRequest("/api/labs/stored-xss/messages", { method: "POST", cookie: sessions.alice, value: { message } });
    assert.equal(saved.status, 200);
    assert.equal(JSON.parse(saved.body).code, "MESSAGE_SAVED");
    const viewed = await labRequest("/api/labs/stored-xss/messages", { cookie: sessions.bob });
    assert.equal(viewed.status, 200);
    assert.deepEqual(JSON.parse(viewed.body), { ok: true, code: "MESSAGE_LOADED", viewer: "bob", message });
    const denied = await labRequest("/api/labs/stored-xss/messages", { method: "POST", cookie: sessions.bob, value: { message: "Bob must not overwrite Alice" } });
    assert.equal(denied.status, 403, "Bob must not write Alice's stored message");
    assert.equal(JSON.parse(denied.body).code, "AUTHOR_REQUIRED");
    const unchanged = await labRequest("/api/labs/stored-xss/messages", { cookie: sessions.bob });
    assert.equal(unchanged.status, 200);
    assert.equal(JSON.parse(unchanged.body).message, message, "denied write must preserve stored content");
  }
} catch (error) {
  storedSmokeFailure = error;
  throw error;
} finally {
  try {
    const reset = await labRequest("/api/labs/reset", { method: "POST", cookie: sessions.alice });
    assert.equal(reset.status, 200, "synthetic smoke cleanup reset must succeed");
    assert.equal(JSON.parse(reset.body).code, "LAB_RESET");
    const clean = await labRequest("/api/labs/stored-xss/messages", { cookie: sessions.bob });
    assert.equal(clean.status, 200);
    assert.equal(JSON.parse(clean.body).message, "", "cleanup must restore the empty seed");
  } catch (cleanupError) {
    if (!storedSmokeFailure) throw cleanupError;
    console.error(`Stored-message smoke cleanup failed: ${cleanupError.message}`);
  }
}

const [reviewPage, repairedPage] = await Promise.all([
  request(`${httpsOrigin}/targets/session-bound-order-search/vulnerable/`),
  request(`${httpsOrigin}/targets/session-bound-order-search/fixed/`)
]);
assert.equal(reviewPage.status, 200, "DAST review page must be available over HTTPS");
assert.equal(repairedPage.status, 200, "DAST repaired page must be available over HTTPS");
const reviewCookie = String(reviewPage.headers["set-cookie"]?.[0] || "").split(";", 1)[0];
const repairedCookie = String(repairedPage.headers["set-cookie"]?.[0] || "").split(";", 1)[0];
assert.equal(reviewCookie, "ptk_order_session=active");
assert.equal(repairedCookie, "ptk_order_session=active");

const body = "query=prepared%27";
const post = (cookie) => ({
  method: "POST",
  headers: {
    "content-type": "application/x-www-form-urlencoded",
    "content-length": Buffer.byteLength(body),
    "x-playground-request": "order-search",
    cookie
  },
  body
});
const [reviewResult, repairedResult] = await Promise.all([
  request(`${httpsOrigin}/targets/session-bound-order-search/vulnerable/api/search`, post(reviewCookie)),
  request(`${httpsOrigin}/targets/session-bound-order-search/fixed/api/search`, post(repairedCookie))
]);
assert.equal(reviewResult.status, 500, "review route must retain the bounded DAST oracle");
assert.equal(JSON.parse(reviewResult.body).code, "ORDER_QUERY_SYNTAX");
assert.equal(repairedResult.status, 200, "repaired route must remain clean");
assert.equal(JSON.parse(repairedResult.body).ok, true);

const jwtHeaders = {
  "x-playground-request": "jwt-lab",
  authorization: `Bearer ${jwtToken({ alg: "none", typ: "JWT" }, "")}`
};
const [jwtPage, jwtReview, jwtControl] = await Promise.all([
  request(`${httpOrigin}/jwt/`),
  request(`${httpOrigin}/targets/jwt-lab/authorization/vulnerable/api/session`, { method: "POST", headers: jwtHeaders }),
  request(`${httpOrigin}/targets/jwt-lab/authorization/fixed/api/session`, { method: "POST", headers: jwtHeaders })
]);
assert.equal(jwtPage.status, 200, "JWT Lab must be available in the container");
assert.equal(jwtReview.status, 200, "JWT review route must retain its bounded acceptance oracle");
assert.equal(JSON.parse(jwtReview.body).code, "JWT_ACCEPTED");
assert.equal(jwtControl.status, 401, "JWT control route must reject the same token");

console.log("OWASP PTK Playground container smoke: PASS (fixture/runtime API smoke only)");
console.log(`  HTTP runtime: ${httpOrigin}/`);
console.log(`  HTTPS runtime: ${httpsOrigin}/`);
console.log("  Workshop canonical playlist, paired pages and local source assets: PASS");
console.log("  Stored-message Alice/Bob API authorization, persistence and repeat/reset: PASS");
console.log("  Browser execution, PTK-native findings and workshop delivery readiness: NOT CHECKED");
console.log("  SPA Deep Dive catalogue: PASS");
console.log("  Session-bound DAST review/control oracle: PASS");
console.log("  JWT Authorization review/control oracle: PASS");
