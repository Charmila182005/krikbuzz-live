# AI Usage Log — Krikbuzz Live

## Production AI Integration
- **Provider:** OpenRouter Chat Completions API (`https://openrouter.ai/api/v1/chat/completions`)
- **Model:** Configurable via `OPENROUTER_MODEL` (defaults to `openrouter/free`)
- **Features:**
  1. **Ball Commentary (`generateBallCommentary`):** Asynchronous generation after ball persistence; uses deterministic stored-ball fallback if OpenRouter is unconfigured, rate-limited (`429`), or times out (8s).
  2. **Ask Match (`generateAskAnswer`, `resolveAskQuestion`):** Queries active-cycle PostgreSQL aggregates and passes only verified facts to OpenRouter; refuses unsupported/historical-only questions (`422`); falls back to deterministic local answers on provider failure.
  3. **Chat Moderation (`moderateChat`):** Local profanity filter followed by OpenRouter classification; fails closed with HTTP `503` if provider is unavailable and rejects abusive messages with HTTP `422`.
  4. **Innings Summary (`generateInningsSummary`):** Generates 3 grounded highlights on innings completion with deterministic fallback.

## Development AI Assistance
AI coding assistants were used to audit requirements, align unit test mocks with OpenRouter, implement G2/PWA/notification features, refine the Midnight Sportsboard UI, and update documentation.
