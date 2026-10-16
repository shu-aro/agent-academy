// The Chart's places, trails, regions and card text. Mock data with the concept's values until the progress API
// feeds it; the scene builds the world from it and the page renders each place's card from it.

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
  plain: string;
  mis: string;
  ev: string;
  solo: string;
  ag: string;
  go?: string;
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
  cur: "In progress",
  seen: "Seen",
  edge: "Not reached yet",
};

/** A lantern counts as lit once it's practised or demonstrated. */
export const isLit = (s: PlaceState): boolean => s === "demo" || s === "prac";

export const chartData: ChartData = {
  places: [
    { id: "run", label: "How programs run", x: 112, y: 780, state: "demo" },
    { id: "file", label: "Running a file", x: 214, y: 726, state: "demo" },
    { id: "term", label: "Terminal", x: 82, y: 668, state: "prac" },
    { id: "git", label: "Git commits", x: 104, y: 584, state: "seen" },
    { id: "err", label: "Errors & tracebacks", x: 330, y: 772, state: "seen" },
    { id: "vals", label: "Values & variables", x: 196, y: 646, state: "demo" },
    { id: "lists", label: "Lists & dicts", x: 268, y: 584, state: "prac" },
    { id: "cond", label: "Conditions", x: 372, y: 640, state: "prac" },
    { id: "loops", label: "Loops", x: 452, y: 566, state: "cur" },
    { id: "funcs", label: "Functions & tests", x: 398, y: 486, state: "seen" },
    { id: "files", label: "Files & JSON", x: 506, y: 452, state: "seen" },
    { id: "snap", label: "Comparing snapshots", x: 604, y: 522, state: "edge" },
    { id: "brief", label: "Building the brief", x: 566, y: 386, state: "edge" },
  ],
  links: [
    ["run", "file"], ["file", "term"], ["term", "git"], ["file", "err"], ["file", "vals"], ["vals", "lists"],
    ["lists", "cond"], ["cond", "loops"], ["loops", "funcs"], ["funcs", "files"], ["files", "snap"], ["files", "brief"],
  ],
  regions: [
    { name: "Rootfall Glade", sub: "CS101 · How software works", world: { x: -15, z: 27 }, cls: "home", y: 0.6 },
    { name: "The Riverwild", sub: "CS102 · Uncharted", chart: [870, 650], y: 3.6 },
    { name: "Glasswood", sub: "CS201 · Uncharted", chart: [190, 330], y: 4.4 },
    { name: "Ironbark Ridge", sub: "CS202 · Uncharted", chart: [720, 330], y: 12 },
    { name: "Whispering Grove", sub: "AI301 · Uncharted", chart: [900, 470], y: 4 },
    { name: "The Great Tree", sub: "AI401 · Where this road ends", chart: [530, 126], cls: "tree", y: 25.5 },
  ],
  cards: {
    run: { plain: "A program is a list of instructions the computer follows, top to bottom.", mis: "Mission 0 · The first brief", ev: "Explained twice, three days apart · solo", solo: "Demonstrated", ag: "Not yet" },
    file: { plain: "You run a Python file from the terminal. Its output, or its error, appears right there.", mis: "Mission 1a · First light", ev: "Ran a brand-new file without help · 16 Oct", solo: "Demonstrated", ag: "Not yet" },
    term: { plain: "The terminal is where you type commands instead of clicking.", mis: "Mission 1a · First light", ev: "Moved around and ran files · 1 hint", solo: "Practised", ag: "Not yet" },
    git: { plain: "A commit is a saved snapshot of your code, with a note about what changed.", mis: "Mission 1a · First light", ev: "First commit, made with help", solo: "Seen", ag: "Not yet" },
    err: { plain: "A traceback says what went wrong and on which line. Read it from the bottom up.", mis: "Mission 1a · First light", ev: "Read one traceback · 1 hint", solo: "Seen", ag: "Not yet" },
    vals: { plain: "A variable is a name that points to a value, like company = \"HeyClicky\".", mis: "Mission 1 · Write down what we know", ev: "Fresh founder record, no help · 16 Oct", solo: "Demonstrated", ag: "Not yet" },
    lists: { plain: "A list keeps things in order. A dict stores values under names.", mis: "Mission 1 · Write down what we know", ev: "5 of 5 checks · 2 hints · fresh task opens 18 Oct", solo: "Practised", ag: "Not yet" },
    cond: { plain: "A condition lets a program choose: if something is true, do this; otherwise, that.", mis: "Mission 2 · The missing source", ev: "4 of 4 checks, solo · fresh task opens 18 Oct", solo: "Practised", ag: "Not yet" },
    loops: { plain: "A loop repeats the same steps for every item in a collection. Here: every Farza note.", mis: "Mission 3 · Sorting the evidence", ev: "5 of 7 checks · 2 hints · Thu 16 Oct", solo: "In progress", ag: "Not yet", go: "Continue mission 3",
      afterLit: { ev: "7 of 7 checks · just now", go: "Continue to mission 4" } },
    funcs: { plain: "A function is a named, reusable step. A test checks it gives the right answer.", mis: "Mission 4 · Does the link hold?", ev: "Opens after loops", solo: "Seen", ag: "Not yet" },
    files: { plain: "JSON is plain text for saving data, so a program can load it again later.", mis: "Mission 5 · Keep it safe", ev: "Ahead of you", solo: "Seen", ag: "Not yet" },
    snap: { plain: "Compare two saved copies of a page and report what’s new.", mis: "Mission 6 · What changed?", ev: "Still in fog", solo: "Not reached", ag: "Not yet" },
    brief: { plain: "Wire your own functions into the brief you read every week.", mis: "Mission 7 · Put the brief together", ev: "Still in fog · your first agent-assisted build", solo: "Not reached", ag: "Not yet" },
  },
  lit: 6,
  total: 25,
};
