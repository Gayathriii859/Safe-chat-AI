# Backend (Emotion Shield)

This backend is a small Express app intended to replace the previous Supabase usage. It uses MongoDB (Mongoose) and exposes simple REST endpoints under `/api/*`.

Endpoints summary
- `POST /api/auth/signup` - body: { email, password, username }
- `POST /api/auth/signin` - body: { email, password }
- `GET /api/auth/session` - requires Bearer token
- `GET /api/messages` - list messages (requires Bearer token)
- `POST /api/messages` - create message (requires Bearer token)
- `GET /api/messages/flagged` - flagged messages (requires Bearer token)
- `GET /api/messages/dashboard` - all messages for dashboard (requires Bearer token)
- `PATCH /api/messages/:id/flag` - manually flag/unflag message (requires Bearer token)
- `POST /api/messages/:id/read` - mark message as read (requires Bearer token)
- `GET /api/profiles/:id` - profile for user
- `PUT /api/profiles/:id` - update profile (protected)
- `POST /api/moderation_actions` - add moderation action (protected)

Additional ML / data collection endpoints
- `POST /api/annotations` - submit an annotation/feedback for a message (protected). Body: { message_id, content, labels }
- `GET /api/annotations` - list recent annotations
- `POST /api/analyze` - server-side analysis (accepts { text }). If the backend is configured with HF_API_TOKEN and HF_MODEL it will use the Hugging Face Inference API; otherwise it falls back to a lightweight heuristic.
- `GET /api/export-dataset` - export messages + annotations as JSON (admin only)

Quick start

1. cd backend
2. npm install
3. Copy `.env.example` to `.env` and set `MONGO_URI` and `JWT_SECRET`
4. npm run dev

Notes
- This is a minimal reference backend to get you started. It uses JWTs (signed by `JWT_SECRET`) for authentication.
- For production use, secure the JWT secret, enable HTTPS, and add proper validation and rate limits.

Server-side ML notes
- To enable improved server-side analysis using Hugging Face Inference API, set `HF_API_TOKEN` and optionally `HF_MODEL` in your `.env` (see `.env.example`).
- Use `/api/export-dataset` to download collected messages and user annotations for offline training.
- Consider adding periodic training scripts or CI pipelines to consume exported datasets and produce a model endpoint (this repo includes only dataset collection & a simple HF proxy).

## Deployment

When deploying to production (e.g., Render, Railway, Heroku):

1. **Set environment variables**: Ensure `MONGO_URI`, `JWT_SECRET`, `PORT`, and other required variables are configured
2. **Restart after code changes**: After pushing code updates, trigger a manual deployment or restart
3. **Route ordering matters**: Specific routes (like `/api/messages/flagged`) must be defined BEFORE parameterized routes (like `/api/messages/:id`)
4. **WebSocket configuration**: Ensure your hosting platform supports WebSocket connections for Socket.io
5. **CORS settings**: If frontend and backend are on different domains, configure CORS properly

### Troubleshooting Production Issues

**404 errors on new endpoints:**
- Verify the backend has been redeployed with the latest code
- Check deployment logs for startup errors
- Test endpoints directly using curl or Postman

**WebSocket connection failures:**
- Ensure hosting platform supports WebSocket upgrades
- Check that the backend URL uses wss:// (not ws://) for HTTPS deployments
- Verify firewall/proxy settings allow WebSocket connections

**"Unexpected token '<'" JSON parse errors:**
- Usually means the API is returning HTML (404/500 page) instead of JSON
- Check if the route exists and is properly defined
- Verify authentication tokens are being sent correctly

