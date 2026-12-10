import assert from "node:assert/strict";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const host = "127.0.0.1";

function allocatePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, host, () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : null;
      server.close((error) => error ? reject(error) : resolve(port));
    });
  });
}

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

async function waitForHealth(url, child, stderr, timeoutMs = 10_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`playground server exited before readiness (${child.exitCode}): ${stderr.value.trim()}`);
    }
    try {
      const response = await request(url);
      if (response.status === 200) return response;
    } catch {
      // The child may still be generating its local certificate or binding.
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`playground server did not become ready within ${timeoutMs} ms: ${stderr.value.trim()}`);
}

function assertLocalRoute(route, label) {
  assert.equal(typeof route, "string", `${label} must be a string`);
  assert.notEqual(route.trim(), "", `${label} must not be empty`);
  assert.doesNotMatch(route, /^\/\//, `${label} must not be scheme-relative`);
  const base = new URL("https://playground.invalid/ptk-playground/");
  const resolved = new URL(route, base);
  assert.equal(resolved.origin, base.origin, `${label} must stay on the fixture origin`);
  assert.equal(resolved.username, "", `${label} must not contain URL credentials`);
  assert.equal(resolved.password, "", `${label} must not contain URL credentials`);
}

const encodeJwtPart = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
const jwtPayload = encodeJwtPart({ sub: "ptk-playground", scope: "demo" });
const jwtToken = (header, signature = "invalid") => `${encodeJwtPart(header)}.${jwtPayload}.${signature}`;

// The workshop reuses canonical public targets; this preflight checks readiness,
// never native PTK findings or execution of a browser security scenario.
const workshopChallengeIds = ["saved-workspace", "support-widget", "stored-xss", "on-demand-analytics"];
const workshopSourceAssets = [
  "/targets/saved-workspace/workspace-editor.js",
  "/targets/saved-workspace/vulnerable/dashboard.js",
  "/targets/saved-workspace/fixed/dashboard.js",
  "/targets/support-widget/vulnerable/widget.js",
  "/targets/support-widget/fixed/widget.js",
  "/targets/stored-xss/vulnerable/render.js",
  "/targets/stored-xss/fixed/render.js",
  "/assets/js/stored-xss-lab.js",
  "/targets/on-demand-analytics/analytics-loader.js",
  "/assets/vendor/jquery/jquery-3.4.1.min.js",
  "/assets/vendor/jquery/jquery-3.7.1.min.js"
];

const [httpPort, httpsPort] = await Promise.all([allocatePort(), allocatePort()]);
assert.notEqual(httpPort, httpsPort, "preflight ports must be distinct");

const stdout = { value: "" };
const stderr = { value: "" };
const child = spawn(process.execPath, ["passive/server.mjs"], {
  cwd: root,
  env: {
    ...process.env,
    PTK_PLAYGROUND_HOST: host,
    PTK_PASSIVE_HTTP_PORT: String(httpPort),
    PTK_PASSIVE_HTTPS_PORT: String(httpsPort)
  },
  stdio: ["ignore", "pipe", "pipe"]
});
child.stdout.on("data", (chunk) => { stdout.value += chunk.toString(); });
child.stderr.on("data", (chunk) => { stderr.value += chunk.toString(); });

const httpOrigin = `http://${host}:${httpPort}`;
const httpsOrigin = `https://${host}:${httpsPort}`;

try {
  const health = await waitForHealth(`${httpOrigin}/healthz`, child, stderr);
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

  const [playPage, compatibilityDemoPage, scannerPage, jwtPage, jwtDastPage, demoCatalogResponse, scannerCatalogResponse] = await Promise.all([
    request(`${httpOrigin}/play/?playlist=browser-context-demo`),
    request(`${httpOrigin}/demo/`),
    request(`${httpOrigin}/scanner/`),
    request(`${httpOrigin}/jwt/`),
    request(`${httpOrigin}/targets/jwt-lab/dast/`),
    request(`${httpOrigin}/catalog/demo.json`),
    request(`${httpOrigin}/catalog/scanner-targets.json`)
  ]);
  for (const [label, response] of Object.entries({ playPage, compatibilityDemoPage, scannerPage, jwtPage, jwtDastPage, demoCatalogResponse, scannerCatalogResponse })) {
    assert.equal(response.status, 200, `${label} must return HTTP 200`);
  }

  const demoCatalog = JSON.parse(demoCatalogResponse.body);
  assert.equal(demoCatalog.durationMinutes, 12, "curated demo duration must stay frozen");
  assert.equal(demoCatalog.chapters.length, 3, "curated demo must keep three chapters");
  const engines = new Set(demoCatalog.chapters.flatMap((chapter) => chapter.evidence.map((entry) => entry.engine)));
  for (const engine of ["DAST", "SAST", "IAST", "SCA"]) {
    assert.ok(engines.has(engine), `curated demo must cover ${engine}`);
  }

  const scannerCatalog = JSON.parse(scannerCatalogResponse.body);
  for (const mission of scannerCatalog.missions) {
    assertLocalRoute(mission.route, `${mission.id}.route`);
    assert.ok(Array.isArray(mission.targets), `${mission.id}.targets must be an array`);
    assert.deepEqual(
      mission.targets.map((target) => target.variant).sort(),
      ["repaired", "review"],
      `${mission.id} must expose one review and one repaired target`
    );
    for (const target of mission.targets) {
      assertLocalRoute(target.route, `${mission.id}.targets.${target.variant}.route`);
      if (target.request?.route) {
        assertLocalRoute(target.request.route, `${mission.id}.targets.${target.variant}.request.route`);
      }
    }
  }

  const [workshopPage, playlistsResponse, challengesResponse] = await Promise.all([
    request(`${httpOrigin}/play/?playlist=browser-security-workshop`),
    request(`${httpOrigin}/catalog/playlists.json`),
    request(`${httpOrigin}/catalog/challenges.json`)
  ]);
  for (const [label, response] of Object.entries({ workshopPage, playlistsResponse, challengesResponse })) {
    assert.equal(response.status, 200, `${label} must return HTTP 200`);
  }
  const playlists = JSON.parse(playlistsResponse.body);
  const challenges = JSON.parse(challengesResponse.body);
  assert.equal(playlists.schema, "owasp-ptk-playground-playlists/v1");
  assert.equal(challenges.schema, "owasp-ptk-playground-challenges/v1");
  const workshopPlaylists = playlists.playlists.filter((playlist) => playlist.id === "browser-security-workshop");
  assert.equal(workshopPlaylists.length, 1, "Workshop playlist must have one canonical definition");
  assert.deepEqual(workshopPlaylists[0].challengeIds, workshopChallengeIds, "Workshop playlist must retain its exact four canonical cases and order");
  assert.deepEqual(
    playlists.playlists.find((playlist) => playlist.id === "browser-context-demo")?.challengeIds,
    demoCatalog.chapters.map((chapter) => chapter.missionId),
    "the legacy browser-context-demo playlist must retain its existing chapters"
  );
  assert.ok(playlists.playlists.some((playlist) => playlist.id === "spa-deep-dive"), "the legacy SPA Deep Dive playlist must remain available");

  const workshopPageRoutes = [];
  for (const id of workshopChallengeIds) {
    const entries = challenges.challenges.filter((challenge) => challenge.id === id);
    assert.equal(entries.length, 1, `${id} must have one canonical challenge`);
    const challenge = entries[0];
    assert.equal(challenge.guidance.route, `./campaigns/${id}/`, `${id} must retain its canonical exercise route`);
    workshopPageRoutes.push(challenge.guidance.route);
    for (const [key, variant] of [["review", "vulnerable"], ["repaired", "fixed"]]) {
      const route = challenge.targets[key]?.route;
      assert.equal(route, `./targets/${id}/${variant}/`, `${id}.${key} must retain its existing physical route`);
      workshopPageRoutes.push(route);
      if (id === "saved-workspace") {
        const childRoute = challenge.targets[key].journey?.childRoute;
        assert.equal(childRoute, `/targets/${id}/${variant}/dashboard.html`, "Saved Workspace must retain its dashboard document");
        workshopPageRoutes.push(childRoute);
      }
    }
  }
  for (const route of workshopPageRoutes) {
    assertLocalRoute(route, "Workshop page route");
    const response = await request(new URL(route, `${httpOrigin}/`));
    assert.equal(response.status, 200, `Workshop page ${route} must be available`);
    assert.match(String(response.headers["content-type"]), /^text\/html\b/i, `Workshop page ${route} must return HTML`);
    assert.ok(response.body.length > 0, `Workshop page ${route} must not be empty`);
  }
  for (const route of workshopSourceAssets) {
    const response = await request(`${httpOrigin}${route}`);
    assert.equal(response.status, 200, `Workshop source ${route} must be available`);
    assert.match(String(response.headers["content-type"]), /^(?:application|text)\/javascript\b/i, `Workshop source ${route} must return JavaScript`);
    assert.ok(response.body.length > 0, `Workshop source ${route} must not be empty`);
  }

  // Check that the route-aware API exists without creating identities, changing
  // stored content or resetting state. Browser behavior and native findings are
  // qualified separately from these readiness requests.
  for (const route of ["/api/labs/me", "/api/labs/stored-xss/messages"]) {
    const response = await request(`${httpOrigin}${route}`);
    assert.equal(response.status, 401, `${route} must require a lab session`);
    assert.equal(JSON.parse(response.body).code, "SESSION_REQUIRED", `${route} must return the existing unauthenticated contract`);
  }
  for (const route of ["/api/labs/session", "/api/labs/reset"]) {
    const response = await request(`${httpOrigin}${route}`);
    assert.equal(response.status, 405, `${route} must reject a readiness GET`);
    assert.equal(response.headers.allow, "POST", `${route} must preserve its existing POST method`);
    assert.equal(JSON.parse(response.body).code, "METHOD_NOT_ALLOWED");
  }

  const reviewPage = await request(`${httpsOrigin}/targets/session-bound-order-search/vulnerable/`);
  const repairedPage = await request(`${httpsOrigin}/targets/session-bound-order-search/fixed/`);
  assert.equal(reviewPage.status, 200, "order-search review page must be available over HTTPS");
  assert.equal(repairedPage.status, 200, "order-search repaired page must be available over HTTPS");
  const reviewCookie = String(reviewPage.headers["set-cookie"]?.[0] || "").split(";", 1)[0];
  const repairedCookie = String(repairedPage.headers["set-cookie"]?.[0] || "").split(";", 1)[0];
  assert.equal(reviewCookie, "ptk_order_session=active", "review session cookie must be scoped and available");
  assert.equal(repairedCookie, "ptk_order_session=active", "repaired session cookie must be scoped and available");

  const body = "query=prepared%27";
  const requestOptions = (cookie) => ({
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      "content-length": Buffer.byteLength(body),
      "x-playground-request": "order-search",
      cookie
    },
    body
  });
  const reviewResult = await request(
    `${httpsOrigin}/targets/session-bound-order-search/vulnerable/api/search`,
    requestOptions(reviewCookie)
  );
  const repairedResult = await request(
    `${httpsOrigin}/targets/session-bound-order-search/fixed/api/search`,
    requestOptions(repairedCookie)
  );
  assert.equal(reviewResult.status, 500, "review POST must expose the bounded SQL error oracle");
  assert.equal(JSON.parse(reviewResult.body).code, "ORDER_QUERY_SYNTAX");
  assert.equal(repairedResult.status, 200, "repaired POST must stay clean for the same input");
  assert.equal(JSON.parse(repairedResult.body).ok, true);

  const jwtHeaders = {
    "x-playground-request": "jwt-lab",
    authorization: `Bearer ${jwtToken({ alg: "none", typ: "JWT" }, "")}`
  };
  const [jwtHeaderReview, jwtHeaderControl] = await Promise.all([
    request(`${httpOrigin}/targets/jwt-lab/authorization/vulnerable/api/session`, { method: "POST", headers: jwtHeaders }),
    request(`${httpOrigin}/targets/jwt-lab/authorization/fixed/api/session`, { method: "POST", headers: jwtHeaders })
  ]);
  assert.equal(jwtHeaderReview.status, 200, "JWT Authorization review must retain its bounded acceptance oracle");
  assert.equal(JSON.parse(jwtHeaderReview.body).code, "JWT_ACCEPTED");
  assert.equal(jwtHeaderControl.status, 401, "JWT Authorization control must reject the same token");

  const jwtJsonBody = JSON.stringify({
    auth: { access_token: jwtToken({ alg: "HS256", typ: "JWT", kid: "../../../../../dev/null" }) },
    keep: "unchanged"
  });
  const jwtJsonOptions = {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "content-length": Buffer.byteLength(jwtJsonBody),
      "x-playground-request": "jwt-lab"
    },
    body: jwtJsonBody
  };
  const [jwtJsonReview, jwtJsonControl] = await Promise.all([
    request(`${httpOrigin}/targets/jwt-lab/json/vulnerable/api/session`, jwtJsonOptions),
    request(`${httpOrigin}/targets/jwt-lab/json/fixed/api/session`, jwtJsonOptions)
  ]);
  assert.equal(jwtJsonReview.status, 400, "JWT JSON review must expose the simulated key-selection evidence");
  assert.equal(JSON.parse(jwtJsonReview.body).code, "JWT_KID_PATH");
  assert.equal(jwtJsonControl.status, 401, "JWT JSON control must reject the same token");

  console.log("OWASP PTK Playground demo preflight: PASS (fixture/runtime readiness only)");
  console.log(`  Browser security workshop entry: ${httpOrigin}/play/?playlist=browser-security-workshop`);
  console.log("  Workshop playlist, paired pages, source assets and API availability: PASS");
  console.log("  PTK-native findings, browser scenario outcomes and workshop delivery readiness: NOT CHECKED");
  console.log(`  Local presentation: ${httpOrigin}/play/?playlist=browser-context-demo`);
  console.log(`  Compatibility demo: ${httpOrigin}/demo/`);
  console.log(`  Scanner directory: ${httpOrigin}/scanner/`);
  console.log(`  HTTPS active target: ${httpsOrigin}/targets/session-bound-order-search/vulnerable/`);
  console.log("  Engines represented: DAST, SAST, IAST, SCA");
  console.log("  Session-bound DAST review/control oracle: PASS");
  console.log("  JWT Authorization and nested-JSON review/control oracles: PASS");
} finally {
  if (child.exitCode === null) child.kill("SIGTERM");
  await new Promise((resolve) => {
    if (child.exitCode !== null) return resolve();
    const timeout = setTimeout(resolve, 2_000);
    child.once("exit", () => {
      clearTimeout(timeout);
      resolve();
    });
  });
}
