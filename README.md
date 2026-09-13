# Singles of Sofia Match

Internal matchmaking tooling for Singles of Sofia events.

Phase 1 contains a deterministic, explainable TypeScript pre-event matching engine. It accepts synthetic questionnaire submissions for one event, evaluates every valid woman–man candidate pair, calculates directional and harmonic mutual compatibility, and returns Top N rankings for every participant.

See [the matching-engine documentation](docs/matching-engine.md) for the public contract, scoring rules, verification commands, and explicitly deferred functionality.

## Verification

```bash
npm install
npm test
npm run typecheck
npm run lint
npm run build
```

No real participant data, credentials, Google Sheets integration, Supabase integration, live-event choices, organizer workflow, or AI matching belongs in Phase 1.
