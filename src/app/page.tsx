import { LandingClient } from "@/components/LandingClient";
import { getPublicSeats } from "@/server/bus";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  let initial = null;
  try {
    initial = await getPublicSeats();
  } catch {
    initial = null;
  }
  return <LandingClient initial={initial} />;
}
