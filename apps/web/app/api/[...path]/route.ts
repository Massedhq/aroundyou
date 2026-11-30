import { dispatch } from "@/lib/http";
import { routes } from "@/lib/routes";

export const runtime = "nodejs"; // argon2 + crypto need Node
export const dynamic = "force-dynamic";

const handle = (req: Request) => dispatch(routes, req);
export { handle as GET, handle as POST, handle as PUT, handle as PATCH, handle as DELETE };
