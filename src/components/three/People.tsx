import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef, type MutableRefObject } from "react";
import { DRIVER_SEAT_DZ, FLOOR_Y, driverX, type Gender, type Layout, type SeatDef } from "@/lib/layout";
import { driverGeometry, passengerGeometry, peopleMaterial, variantOf } from "./characters";
import type { Motion } from "./scenery";

const easeOutBack = (t: number) => {
  const c1 = 1.5;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};

/** One seated passenger. Pops in when the seat gets booked; eases out of the way when it would block the camera. */
function Passenger({ seat, gender, hidden }: { seat: SeatDef; gender: Gender; hidden: boolean }) {
  const group = useRef<THREE.Group>(null);
  const t = useRef(0);
  const vis = useRef(hidden ? 0 : 1);
  const geo = useMemo(() => passengerGeometry(gender, variantOf(seat.label)), [gender, seat.label]);
  const mat = peopleMaterial();
  useFrame((_, dt) => {
    const g = group.current;
    if (!g) return;
    const goal = hidden ? 0 : 1;
    if (t.current >= 1 && vis.current === goal) return; // settled: nothing to do this frame
    const step = Math.min(dt, 0.05);
    if (t.current < 1) t.current = Math.min(1, t.current + step / 0.45);
    if (vis.current !== goal) {
      const d = step / 0.28;
      vis.current = goal > vis.current ? Math.min(goal, vis.current + d) : Math.max(goal, vis.current - d);
    }
    const s = Math.max(0.001, easeOutBack(t.current) * vis.current);
    g.scale.setScalar(s);
    g.visible = s > 0.004;
  });
  return (
    <group ref={group} position={[seat.x, FLOOR_Y, seat.z]} scale={0.001} userData={{ seat: seat.label, gender }}>
      <mesh geometry={geo} material={mat} castShadow receiveShadow />
    </group>
  );
}

/**
 * One passenger model per booked seat, driven purely by the booking data:
 * add a booking -> a model appears, cancel it -> the model disappears.
 */
export function Passengers({
  layout,
  genders,
  hideAheadOf,
}: {
  layout: Layout;
  genders: Record<string, Gender>;
  /** First-person view: hide whoever sits directly in front so the view is not blocked by a head. */
  hideAheadOf?: string | null;
}) {
  const hidden = useMemo(() => {
    if (!hideAheadOf) return null;
    const me = layout.seats.find((s) => s.label === hideAheadOf);
    if (!me) return null;
    let best: SeatDef | null = null;
    for (const s of layout.seats) {
      if (s === me || Math.abs(s.x - me.x) > 0.2) continue;
      const dz = me.z - s.z;
      if (dz > 0.3 && dz < 1.3 && (!best || s.z > best.z)) best = s;
    }
    return best?.label ?? null;
  }, [layout, hideAheadOf]);

  return (
    <group>
      {layout.seats.map((s) => {
        const g = genders[s.label];
        if (!g) return null;
        return <Passenger key={`${s.label}:${g}`} seat={s} gender={g} hidden={s.label === hidden} />;
      })}
    </group>
  );
}

/** The bus driver: seated, hands on the wheel, glances at the mirrors now and then. */
export function Driver({ layout, motion }: { layout: Layout; motion: MutableRefObject<Motion> }) {
  const { dims } = layout;
  const geo = useMemo(() => driverGeometry(), []);
  const mat = peopleMaterial();
  const body = useRef<THREE.Group>(null);
  const head = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const v = motion.current.v;
    const moving = Math.min(1, v / 8);
    if (body.current) {
      body.current.position.y = Math.sin(t * 17) * 0.0012 * moving;
      body.current.rotation.z = Math.sin(t * 0.9) * 0.006 * moving;
    }
    if (head.current) {
      // slow scan: road ahead -> right mirror -> road -> left mirror
      const ph = (t * 0.22) % 1;
      const look = ph < 0.62 ? 0 : ph < 0.72 ? -0.5 : ph < 0.86 ? 0 : 0.5;
      const target = look + Math.sin(t * 0.7) * 0.04;
      head.current.rotation.y += (target - head.current.rotation.y) * 0.05;
      head.current.rotation.x = 0.03 + Math.sin(t * 1.3) * 0.01 * moving;
    }
  });
  return (
    <group position={[driverX(dims), FLOOR_Y, -dims.length / 2 + DRIVER_SEAT_DZ]}>
      <group ref={body}>
        <mesh geometry={geo.body} material={mat} castShadow receiveShadow />
        <mesh ref={head} geometry={geo.head} material={mat} position={geo.pivot} castShadow receiveShadow />
      </group>
    </group>
  );
}
