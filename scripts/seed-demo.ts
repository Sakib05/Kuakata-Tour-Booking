/**
 * OPTIONAL demo data: books 12 sample passengers (no codes involved) so the 3D bus is not empty.
 * Safe to run once on an empty database; skips seats that are already taken. Remove them from the admin panel.
 */
import "dotenv/config";

async function main() {
  const { pool } = await import("../src/db");
  const { createManualBooking } = await import("../src/server/store");
  const demo: [string, string, "male" | "female"][] = [
    ["A3", "Rahim Uddin", "male"],
    ["A4", "Nusrat Jahan", "female"],
    ["B3", "Tanvir Ahmed", "male"],
    ["B4", "Sumaiya Akter", "female"],
    ["D1", "Arif Hossain", "male"],
    ["D2", "Mim Chowdhury", "female"],
    ["F2", "Imran Khan", "male"],
    ["G1", "Farzana Islam", "female"],
    ["G2", "Sabbir Rahman", "male"],
    ["I2", "Tasnia Haque", "female"],
    ["K2", "Mehedi Hasan", "male"],
    ["K4", "Rubaiya Sultana", "female"],
  ];
  let n = 0;
  for (const [seatLabel, passengerName, gender] of demo) {
    try {
      await createManualBooking({ seatLabel, passengerName, gender, phone: null });
      n++;
    } catch {
      /* seat already taken */
    }
  }
  console.log(`Seeded ${n} demo bookings.`);
  await pool.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
