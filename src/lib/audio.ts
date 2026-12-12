/**
 * Thin facade kept for the booking screen. The real audio engine (engine, road, traffic, horns, ambience, mixing,
 * mobile unlock, mute / volume) lives in vehicleAudio.ts.
 */
import { getVehicleAudio } from "./vehicleAudio";

export class JourneyAudio {
  constructor() {
    getVehicleAudio().setActive(true);
  }
  /** Call from a user gesture (creates / resumes the AudioContext). */
  start() {
    const a = getVehicleAudio();
    a.setActive(true);
    void a.unlock();
  }
  /** true = passenger is in a seat (full cabin sound); false = overview camera outside the seats (quieter). */
  setPlaying(p: boolean) {
    getVehicleAudio().setListen(p ? 1 : 0.38);
  }
  setMuted(m: boolean) {
    getVehicleAudio().setMuted(m);
  }
  setIntensity(_i: number) {
    /* engine / road level now follow the real simulated speed */
  }
  dispose() {
    getVehicleAudio().setActive(false);
  }
}
