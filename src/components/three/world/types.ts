export interface Motion {
  /** Distance the journey has advanced (metres). */
  offset: number;
  /** Own-motion distance (wheel / steering animation phase). */
  own: number;
  /** Current speed (m/s) — now produced by the traffic-aware bus model (world/traffic.ts), not a fixed number. */
  v: number;
  playing: boolean;
  /** Free-road cruise speed the driver wants (m/s). */
  cruise: number;
  /** Longitudinal acceleration (m/s²), for the engine sound. */
  acc: number;
  /** 0..1 congestion at the bus' position (drives ambience / engine load). */
  jam: number;
  /** Gap to the vehicle in front (m), 999 = free road. */
  gap: number;
  /** Lateral position of the bus on the carriageway while overtaking (0 = own lane). */
  lat: number;
  /** True while the driver is braking hard (air-brake hiss). */
  braking: boolean;
}
export const createMotion = (offset = 0): Motion => ({ offset, own: 0, v: 0, playing: false, cruise: 20, acc: 0, jam: 0, gap: 999, lat: 0, braking: false });
