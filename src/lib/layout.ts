/**
 * Configurable bus seat layout engine. Pure functions, shared by server and client.
 * World coordinates: bus length along Z (front = -Z), width along X
 * (left of passengers = -X), Y up. Passengers face -Z.
 */

export const SEAT_W = 0.45;
export const PITCH = 0.9;
export const CAB = 2.6;
export const REAR_PAD = 0.7;
export const AISLE_MIN = 0.5;
export const FLOOR_Y = 1.1;
export const CEIL_Y = 3.0;
export const ROOF_TOP = 3.4;
export const EYE_H = 1.3;

/** Driver's cab geometry, shared by the bus shell and the driver character. */
export const DRIVER_SEAT_DZ = 1.55; // seat centre, distance behind the front wall
export const WHEEL_DZ = 1.12; // steering wheel centre, distance behind the front wall
export const WHEEL_Y = 1.02; // steering wheel centre, height above floor
export const WHEEL_TILT = -0.95;
export const WHEEL_R_RING = 0.19;

export function driverX(dims: { rightEdge: number }) {
  return Math.min(0.62, dims.rightEdge - 0.35);
}

/** The coach carries exactly this many passengers (driver excluded). */
export const PASSENGER_SEATS = 45;

export type Gender = "male" | "female";
export const GENDERS: Gender[] = ["male", "female"];

export type Numbering = "row-letter" | "sequential";

export interface BusConfig {
  busName: string;
  busNumber: string;
  busType: string;
  departure: string;
  rows: number;
  leftSeats: number;
  rightSeats: number;
  backRowSeats: number;
  numbering: Numbering;
  allowMultiple: boolean;
  blockedSeats: string[];
}

export const DEFAULT_CONFIG: BusConfig = {
  busName: "Kuakata Express",
  busNumber: "To be announced",
  busType: "AC Luxury Coach",
  departure: "To be announced",
  // 10 rows x (2 + 2) + a 5-seat back bench = exactly 45 passenger seats.
  // The driver's seat is NOT part of this layout.
  rows: 10,
  leftSeats: 2,
  rightSeats: 2,
  backRowSeats: 5,
  numbering: "sequential",
  allowMultiple: false,
  blockedSeats: [],
};

export type SeatSide = "left" | "right" | "back";

export interface SeatDef {
  label: string;
  /** Stable positional key, independent of numbering style. */
  key: string;
  row: number;
  col: number;
  side: SeatSide;
  indexFromWall: number;
  x: number;
  z: number;
  isWindow: boolean;
  isAisle: boolean;
  section: "Front" | "Middle" | "Rear";
  /** Human readable location. */
  description: string;
  short: string;
}

export interface BusDims {
  length: number;
  width: number;
  interiorWidth: number;
  seatZone: number;
  leftEdge: number;
  rightEdge: number;
  aisleW: number;
  aisleX: number;
  totalRows: number;
  rowZ: number[];
}

export interface Layout {
  seats: SeatDef[];
  dims: BusDims;
}

export function buildLayout(cfg: BusConfig): Layout {
  const L = cfg.leftSeats;
  const R = cfg.rightSeats;
  const back = cfg.backRowSeats;
  const rows = cfg.rows;
  const totalRows = rows + (back > 0 ? 1 : 0);

  const seatZone = Math.max((L + R) * SEAT_W + AISLE_MIN, back * SEAT_W + 0.1);
  const interiorWidth = seatZone + 0.12;
  const width = interiorWidth + 0.2;
  const length = CAB + totalRows * PITCH + REAR_PAD;
  const leftEdge = -seatZone / 2;
  const rightEdge = seatZone / 2;
  const aisleW = seatZone - (L + R) * SEAT_W;
  const aisleX = leftEdge + L * SEAT_W + aisleW / 2;

  const rowZ: number[] = [];
  for (let i = 1; i <= totalRows; i++) rowZ.push(-length / 2 + CAB + (i - 0.5) * PITCH);

  const seats: SeatDef[] = [];
  let counter = 0;
  const sectionOf = (row: number): SeatDef["section"] => {
    const t = (row - 0.5) / totalRows;
    return t < 1 / 3 ? "Front" : t < 2 / 3 ? "Middle" : "Rear";
  };
  const mkLabel = (row: number, col: number) => {
    counter += 1;
    return cfg.numbering === "sequential"
      ? String(counter)
      : `${row}${String.fromCharCode(65 + col)}`;
  };

  for (let r = 1; r <= rows; r++) {
    const z = rowZ[r - 1];
    for (let c = 0; c < L + R; c++) {
      const isLeft = c < L;
      const sideCount = isLeft ? L : R;
      const j = isLeft ? c : L + R - 1 - c; // index from outer wall
      const x = isLeft
        ? leftEdge + SEAT_W * (c + 0.5)
        : rightEdge - SEAT_W * (j + 0.5);
      const isWindow = j === 0;
      const isAisle = sideCount > 1 && j === sideCount - 1;
      const label = mkLabel(r, c);
      const kind = isWindow ? "Window seat" : isAisle ? "Aisle seat" : "Middle seat";
      const section = sectionOf(r);
      const sideTxt = isLeft ? "Left side" : "Right side";
      seats.push({
        label,
        key: `${isLeft ? "L" : "R"}${r}-${j}`,
        row: r,
        col: c,
        side: isLeft ? "left" : "right",
        indexFromWall: j,
        x,
        z,
        isWindow,
        isAisle,
        section,
        description: `Row ${r} · ${sideTxt} · ${kind} · ${section} section`,
        short: `Row ${r}, ${sideTxt.toLowerCase()}, ${kind.toLowerCase()}`,
      });
    }
  }

  if (back > 0) {
    const r = rows + 1;
    const z = rowZ[r - 1];
    const span = back * SEAT_W;
    for (let k = 0; k < back; k++) {
      const x = -span / 2 + SEAT_W * (k + 0.5);
      const label = mkLabel(r, k);
      const isWindow = k === 0 || k === back - 1;
      seats.push({
        label,
        key: `B-${k}`,
        row: r,
        col: k,
        side: "back",
        indexFromWall: k,
        x,
        z,
        isWindow: false,
        isAisle: false,
        section: "Rear",
        description: `Back row · Seat ${k + 1} of ${back}${isWindow ? " · Corner seat" : ""} · Rear section`,
        short: `Back row, seat ${k + 1} of ${back}`,
      });
    }
  }

  return {
    seats,
    dims: { length, width, interiorWidth, seatZone, leftEdge, rightEdge, aisleW, aisleX, totalRows, rowZ },
  };
}

export type SeatStatus = "available" | "booked" | "blocked";
export type SeatVisual = SeatStatus | "selected";

export const STATUS_COLORS: Record<SeatVisual, string> = {
  available: "#2fa968",
  booked: "#d64545",
  selected: "#2f7bf0",
  blocked: "#8a919c",
};

export const ACADEMIC_YEARS = ["1st Year", "2nd Year", "3rd Year", "4th Year", "Masters"] as const;
