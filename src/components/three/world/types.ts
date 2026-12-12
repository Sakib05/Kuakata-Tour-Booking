export interface Motion {
  /** Distance the journey has advanced (metres). */
  offset: number;
  /** Own-motion distance (legacy field, kept for API compatibility). */
  own: number;
  /** Current smoothed speed (m/s). */
  v: number;
  playing: boolean;
}
