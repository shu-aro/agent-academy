// The Chart's places, trails, regions and card text. The scene builds the world from it and the page renders
// each place's card from it. The lesson engine will feed the states; until then lesson 1 is where you are.

export type PlaceState = "demo" | "prac" | "cur" | "seen" | "edge";

export interface Place {
  id: string;
  label: string;
  /** Position on the parchment chart, in the concept's coordinates. */
  x: number;
  y: number;
  state: PlaceState;
}

export interface PlaceCard {
  /** The lesson's full title; the map label is a short form of it. */
  title?: string;
  plain: string;
  mis: string;
  ev: string;
  solo: string;
  ag: string;
  go?: string;
  /** Where the card's button goes. */
  href?: string;
  /** What the card says once this place's lantern has been lit. */
  afterLit?: { ev: string; go: string };
}

export interface Region {
  name: string;
  sub: string;
  /** A point on the parchment chart, or a world position (x, z) when the concept places it directly. */
  chart?: [number, number];
  world?: { x: number; z: number };
  cls?: "home" | "tree";
  /** Height of the label above the ground. */
  y: number;
}

export interface ChartData {
  places: Place[];
  links: [string, string][];
  regions: Region[];
  cards: Record<string, PlaceCard>;
  lit: number;
  total: number;
}

export const STATE_TXT: Record<PlaceState, string> = {
  demo: "Demonstrated",
  prac: "Practised",
  cur: "You're here",
  seen: "Seen",
  edge: "Not reached yet",
};

/** A lantern counts as lit once it's practised or demonstrated. */
export const isLit = (s: PlaceState): boolean => s === "demo" || s === "prac";

// CS101's trail: the 15 lessons in syllabus order (docs/syllabus.md), plus the optional side quest after lesson 10.
// Positions are on the parchment chart. Only lesson 1 is lit as "you are here" until the lesson engine says more.
const LESSONS: { id: string; label: string; title: string; x: number; y: number; can: string }[] = [
  { id: "cs101-01", label: "Worth a look?", title: "Which updates deserve a look?", x: 112, y: 780, can: "Turn your judgment about six startup updates into a decision a program runs." },
  { id: "cs101-02", label: "Rules that compete", title: "Rules that compete", x: 214, y: 726, can: "Decide which rule wins when two apply, and code your priority." },
  { id: "cs101-03", label: "A record", title: "An update is a record", x: 330, y: 772, can: "Keep every field of an update together and add your verdict to it." },
  { id: "cs101-04", label: "The whole inbox", title: "The whole inbox", x: 372, y: 640, can: "Triage a dozen updates in one run and count the results." },
  { id: "cs101-05", label: "Headlines", title: "What the headline says", x: 196, y: 646, can: "Pick out funding, hiring and launch news without falling for a trap headline." },
  { id: "cs101-06", label: "Save your work", title: "Save your work", x: 82, y: 668, can: "Commit, read a diff, and get back to any earlier version." },
  { id: "cs101-07", label: "Make it reusable", title: "Make it reusable", x: 104, y: 584, can: "Reshape your own Scout into get, judge and report steps." },
  { id: "cs101-08", label: "Read the crash", title: "Read the crash", x: 268, y: 584, can: "Find a bug from a traceback, and handle errors without hiding them." },
  { id: "cs101-09", label: "Scout in pieces", title: "Scout in pieces", x: 452, y: 566, can: "Split Scout into modules, with its own environment and pinned tools." },
  { id: "cs101-10", label: "Prove it", title: "Prove it", x: 604, y: 522, can: "Write checks that would catch your own mistakes." },
  { id: "cs101-side", label: "Watch an agent", title: "Watch an agent work", x: 540, y: 615, can: "Follow a real agent's trace as it fixes a Scout bug. Optional." },
  { id: "cs101-11", label: "Records on disk", title: "Records on disk", x: 506, y: 452, can: "Load updates from JSON and CSV, and survive bad rows without losing them." },
  { id: "cs101-12", label: "Fresh or stale?", title: "Fresh or stale?", x: 398, y: 486, can: "Rank by recency without being fooled by missing dates." },
  { id: "cs101-13", label: "The digest", title: "A digest worth reading", x: 300, y: 470, can: "Produce a clean digest with sources, sorted your way." },
  { id: "cs101-14", label: "First fetch", title: "First contact with the web", x: 340, y: 400, can: "Fetch one public page and pull out its title." },
  { id: "cs101-15", label: "Scout v0", title: "Milestone: Scout v0", x: 566, y: 386, can: "Run Scout on five real founders and use the digest." },
];

const MAIN = LESSONS.filter((l) => l.id !== "cs101-side");

export const chartData: ChartData = {
  places: LESSONS.map((l) => ({ id: l.id, label: l.label, x: l.x, y: l.y, state: l.id === "cs101-01" ? "cur" : "edge" })),
  links: [
    ...MAIN.slice(1).map((l, i) => [MAIN[i]!.id, l.id] as [string, string]),
    ["cs101-10", "cs101-side"],
  ],
  regions: [
    { name: "Rootfall Glade", sub: "CS101 · Scout", world: { x: -15, z: 27 }, cls: "home", y: 0.6 },
    { name: "The Riverwild", sub: "CS102 · Study assistant", chart: [870, 650], y: 3.6 },
    { name: "Glasswood", sub: "CS201 · Club assistant", chart: [190, 330], y: 4.4 },
    { name: "Ironbark Ridge", sub: "CS202 · Ghost", chart: [720, 330], y: 12 },
    { name: "Whispering Grove", sub: "AI301 · Continue", chart: [900, 470], y: 4 },
    { name: "The Great Tree", sub: "AI401 · VAR · where this road ends", chart: [530, 126], cls: "tree", y: 25.5 },
  ],
  cards: Object.fromEntries(
    LESSONS.map((l) => {
      const n = l.id === "cs101-side" ? "Side quest, after lesson 10" : `Lesson ${Number(l.id.slice(-2))} of 15`;
      const current = l.id === "cs101-01";
      return [
        l.id,
        {
          title: l.title,
          plain: l.can,
          mis: n,
          ev: current ? "You're here. Nothing done yet." : "Still in the fog.",
          solo: current ? "Not started" : "Not reached",
          ag: "Not yet",
          ...(current ? { go: "Begin lesson 1", href: "#/lesson/cs101-01" } : {}),
        },
      ];
    }),
  ),
  lit: 0,
  total: 15,
};

/** Lesson progress from the engine (GET /api/lessons), as far as the trail needs it. */
export interface LessonProgress {
  id: string;
  step: number;
  step_count: number;
  done: boolean;
}

/** The trail with real progress: done lessons are lit, the first one not done is where he is, the rest wait in
 *  the fog. Lessons the engine doesn't have yet (still being written) stay in the fog too. */
export function withProgress(base: ChartData, lessons: LessonProgress[]): ChartData {
  const byId = new Map(lessons.map((l) => [l.id, l]));
  const current = LESSONS.find((l) => l.id !== "cs101-side" && byId.has(l.id) && !byId.get(l.id)?.done)?.id ?? null;
  const cards: Record<string, PlaceCard> = { ...base.cards };
  const places = base.places.map((p): Place => {
    const progress = byId.get(p.id);
    const card = cards[p.id];
    const n = Number(p.id.slice(-2));
    if (progress?.done) {
      if (card) cards[p.id] = { ...card, ev: "Done. Its lantern is lit.", solo: "Practised", go: `Revisit lesson ${n}`, href: `#/lesson/${p.id}` };
      return { ...p, state: "prac" };
    }
    if (p.id === current && progress) {
      const started = progress.step > 0;
      if (card)
        cards[p.id] = {
          ...card,
          ev: started ? `You're on step ${progress.step + 1} of ${progress.step_count}.` : "You're here. Nothing done yet.",
          solo: started ? "In progress" : "Not started",
          go: `${started ? "Continue" : "Begin"} lesson ${n}`,
          href: `#/lesson/${p.id}`,
        };
      return { ...p, state: "cur" };
    }
    if (card) cards[p.id] = { ...card, ev: byId.has(p.id) ? "Opens after the lessons before it." : "Still in the fog.", solo: "Not reached", go: undefined, href: undefined };
    return { ...p, state: "edge" };
  });
  return { ...base, places, cards, lit: places.filter((p) => p.state === "prac").length };
}
