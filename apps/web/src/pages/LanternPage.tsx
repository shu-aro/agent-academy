import { Link } from "react-router-dom";

export default function LanternPage() {
  return (
    <main style={{ display: "grid", placeItems: "center", height: "100%" }}>
      <div style={{ textAlign: "center" }}>
        <h1 style={{ fontFamily: "var(--f-title)" }}>Rootfall Lantern</h1>
        <Link to="/chart" style={{ color: "var(--grace)" }}>
          Go to The Chart
        </Link>
      </div>
    </main>
  );
}
