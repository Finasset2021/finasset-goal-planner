# Notes for Claude working on this repo

Finasset is an AMFI-registered Mutual Fund Distributor (ARN-195172), **not** a SEBI Registered Investment Adviser.

- Never call the product a "robo advisor" or say it gives "investment advice". It shows illustrative model allocations; final scheme selection happens with Finasset.
- Recommend **regular plans** only.
- Fini, the 3D robot guide (`src/components/planner/Fini.tsx`), only delivers the planner's own friendly lines. Never make it suggest schemes or give advice, and never call it a robo advisor.
- Scheme names must never reach the public planner. `publicConfig()` strips them; keep it that way.
- Every output that shows schemes or projections keeps the disclaimer and the line "Mutual Fund investments are subject to market risks, read all scheme related documents carefully." (`src/lib/consent.ts`).

Engineering rules:
- All planner maths lives in `src/lib/engine/` and is pure. The server always recomputes with the live settings; never trust client-sent results.
- Changing scoring or models: update `engine.test.ts`, run `npm test`, `npm run lint`, `npm run build`.
- Schema changes: edit `src/db/schema.ts`, run `npm run db:generate`, commit the new file in `drizzle/`.
- Engine settings are versioned rows in `engine_configs`; never update an existing version, insert a new one.
- Brand colours come from the logo: blue #2477b8, green #8bb443, orange #f67c20. Font: Manrope.
