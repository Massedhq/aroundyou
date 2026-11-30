import { createHub } from "./hub";
const jwt = process.env.AUTH_JWT_SECRET ?? "", pub = process.env.REALTIME_PUBLISH_SECRET ?? "";
if (jwt.length < 32 || pub.length < 32) { console.error("AUTH_JWT_SECRET and REALTIME_PUBLISH_SECRET are required"); process.exit(1); }
createHub({ jwtSecret: jwt, publishSecret: pub }).server.listen(Number(process.env.PORT ?? 8081), () => console.log("realtime listening"));
