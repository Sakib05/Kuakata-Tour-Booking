import type { Metadata } from "next";
import { BookingExperience } from "@/components/BookingExperience";

export const metadata: Metadata = { title: "Explore the bus & book a seat — KUAKATA TOUR 2026" };

export default function BookPage() {
  return <BookingExperience />;
}
