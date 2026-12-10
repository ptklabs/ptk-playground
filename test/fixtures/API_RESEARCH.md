# Isolated API research fixture

`api-research-app.mjs` owns a loopback-only SPA and in-memory synthetic HttpOnly session. Import `createApiResearchFixture()` from a test. Existing Playground routes/catalogue/server remain unchanged. There are no HTML numeric forms. Normal UI loads private records and an unrelated public bulletin through fetch. Evaluator-only constructor options choose enforcement, misleading response, expiry, hold and renamed field/route variants. They never enter the UI or API metadata. Restarting the fixture resets its state before measurement; never call setup/reset during an agent run. No private PTK rules or scanner APIs exist in this fixture.

`npm run test:research-fixture` checks the isolated server contract. Those direct HTTP checks are not browser/scanner evidence. Private extension browser qualification must drive normal UI and report deterministic-provider mechanics separately from real-model reasoning.
