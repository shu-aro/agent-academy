import { Link } from "react-router-dom";

export default function ChartPage() {
  return (
    <main style={{ display: "grid", placeItems: "center", height: "100%" }}>
      <div style={{ textAlign: "center" }}>
        <h1 style={{ fontFamily: "var(--f-title)" }}>The Chart</h1>
        <Link to="/" style={{ color: "var(--grace)" }}>
          Back to Rootfall Lantern
        </Link>
      </div>
    </main>
  );
}
