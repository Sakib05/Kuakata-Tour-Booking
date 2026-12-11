import { getPublicSeats } from "@/server/bus";
import { errorResponse, noStore } from "@/server/http";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const data = await getPublicSeats();
    return Response.json(data, { headers: noStore });
  } catch (e) {
    return errorResponse(e);
  }
}
