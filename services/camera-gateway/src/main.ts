import { createGateway } from "./gateway";

const API = process.env.API_URL ?? "http://localhost:3000";
const secret = process.env.CAMERA_GATEWAY_SECRET ?? "";
if (secret.length < 32) { console.error("CAMERA_GATEWAY_SECRET must be set (>=32 chars, same value as the web app)"); process.exit(1); }
const { server } = createGateway({
  ticketSecret: secret,
  allowedOrigins: (process.env.ALLOWED_ORIGINS ?? "").split(",").filter(Boolean),
  verifyBridge: async (id, authorization) => (await fetch(`${API}/api/bridge/whoami`, { headers: { "x-bridge-id": id, authorization } })).ok,
});
server.listen(Number(process.env.PORT ?? 8080), () => console.log(`camera-gateway listening on ${process.env.PORT ?? 8080}`));
