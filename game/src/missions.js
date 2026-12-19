// missions.js — the four sorties (plus free flight) that turn flying around
// pretty islands into decisions: a ring course, cargo drops, a sea rescue
// and a judged landing. Each mission is data plus its objective text; the
// moment-to-moment checking lives in main.js beside the game state.

export const MISSIONS = [
  {
    id: 'rings', key: '1', title: 'Amber Ring Run',
    blurb: 'Thread 8 glowing rings around Ember Isle before the fuel gauge argues.',
    goal: 'Fly through every ring, gold one first. Clean passes pay double.',
  },
  {
    id: 'cargo', key: '2', title: 'Cargo for the Cays',
    blurb: 'Drop supply crates onto three beach markers. Low and slow wins.',
    goal: 'Line up over each marker and press Space. Closer crate, bigger pay.',
  },
  {
    id: 'rescue', key: '3', title: 'Raft Rescue',
    blurb: 'A fishing crew is adrift in the storm swell. Swoop low, pick them up.',
    goal: 'Hold low and slow beside the raft, then bring them home to the strip.',
  },
  {
    id: 'landing', key: '4', title: 'Golden Landing',
    blurb: 'One approach, judged like a check ride: centreline, spot, sink rate.',
    goal: 'Touch down on the marks, gently, and roll to a stop on the runway.',
  },
  {
    id: 'free', key: '5', title: 'Free Flight',
    blurb: 'No orders. Chase the light, splash down in any bay you fancy.',
    goal: 'Explore the archipelago. Land on the strip to refuel and repair.',
  },
];

// The ring course: a descending slalom from the home bay around Ember Isle,
// each ring facing the next so the line flows if you fly it smoothly.
export function buildRingCourse() {
  const pts = [
    [350, 208, 180], [150, 235, -1050], [-650, 300, -1750], [-1500, 260, -1250],
    [-1750, 210, -150], [-1050, 175, 750], [-80, 190, 1050], [700, 215, 420],
  ];
  return pts.map(([x, y, z], i) => {
    const next = pts[(i + 1) % pts.length];
    return {
      x, y, z, radius: 62,
      heading: Math.atan2(next[0] - x, -(next[2] - z)),
      passed: false,
    };
  });
}

export const CARGO_TARGETS = [
  { x: -2450, z: 620, name: 'Gull Rock beach' },
  { x: 1850, z: -1650, name: 'Saffron ferry dock' },
  { x: -500, z: 2350, name: 'Low Lantern jetty' },
];

export const RESCUE_RAFT = { x: -1850, z: 1450 };

export function createMission(id) {
  return {
    id,
    index: 0,               // current ring / target
    score: 0,
    time: 0,
    done: false,
    rescued: false,
    pickupProgress: 0,
    crates: [],             // falling cargo {x,y,z,vx,vy,vz,landed}
    message: '',
    messageUntil: 0,
    landingScore: null,
  };
}

export function missionTitle(id) {
  const m = MISSIONS.find((x) => x.id === id);
  return m ? m.title : 'Free Flight';
}

// The one-line objective the HUD shows, always naming the next decision.
export function objectiveText(mission) {
  if (!mission) return '';
  switch (mission.id) {
    case 'rings':
      return mission.index >= 8
        ? 'Course complete — land on the strip to bank your score'
        : `Ring ${mission.index + 1} of 8 — follow the gold ring`;
    case 'cargo':
      return mission.index >= CARGO_TARGETS.length
        ? 'All crates away — head home and land'
        : `Crate ${mission.index + 1}: ${CARGO_TARGETS[mission.index].name} (Space)`;
    case 'rescue':
      return mission.rescued
        ? 'Crew aboard — land gently on the home strip'
        : 'Hold below 180 ft, under 65 kt, beside the raft';
    case 'landing':
      return 'Centreline, threshold marks, sink < 400 fpm';
    default:
      return 'Free flight — land on the strip to refuel & repair';
  }
}

// Did the plane cross this ring's disc between the last position and now?
export function crossedRing(prev, pos, ring) {
  const nx = Math.sin(ring.heading), nz = -Math.cos(ring.heading);
  const sidePrev = (prev.x - ring.x) * nx + (prev.z - ring.z) * nz;
  const sideNow = (pos.x - ring.x) * nx + (pos.z - ring.z) * nz;
  if (sidePrev === 0 || Math.sign(sidePrev) === Math.sign(sideNow)) return 0;
  const t = Math.abs(sidePrev) / (Math.abs(sidePrev) + Math.abs(sideNow));
  const cx = prev.x + (pos.x - prev.x) * t;
  const cy = prev.y + (pos.y - prev.y) * t;
  const cz = prev.z + (pos.z - prev.z) * t;
  const off = Math.hypot(cx - ring.x, cy - ring.y, cz - ring.z);
  if (off > ring.radius) return 0;
  return off < ring.radius * 0.42 ? 2 : 1; // 2 = dead centre, 1 = through
}

export function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}
