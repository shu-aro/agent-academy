import { Link, useParams } from "react-router-dom";

import "./lesson.css";

/** The lesson screen. Until its build lands, it says plainly where things stand. */
export default function LessonPage() {
  const { id = "" } = useParams();
  return (
    <main className="lesson-hold">
      <p className="where">Rootfall Glade</p>
      <h1>Lesson {Number(id.slice(-2)) || 1}</h1>
      <p>The lesson screen is being built right now. Your lessons will open here.</p>
      <Link to="/">Back to the Lantern</Link>
    </main>
  );
}
