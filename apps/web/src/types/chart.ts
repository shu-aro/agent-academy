export type NodeState = "demo" | "prac" | "cur" | "seen" | "edge";

export type Node = {
  id: string;
  label: string;
  x: number;
  y: number;
  state: NodeState;
};

export type Point2D = { x: number; y: number };
export type Point3D = { x: number; z: number };

export type Region = {
  name: string;
  sub: string;
  at: Point3D | Point2D;
  cls?: string;
  y: number;
};

export type PlaceData = {
  plain: string;
  mis: string;
  ev: string;
  solo: string;
  ag: string;
  go?: string;
};

export type ChartData = {
  nodes: Node[];
  links: [string, string][];
  river: [number, number][];
  tree: { x: number; y: number };
  lake: { x: number; y: number };
  regions: Region[];
  data: Record<string, PlaceData>;
};
