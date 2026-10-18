import { createHashRouter, RouterProvider } from "react-router-dom";

import LanternPage from "./pages/LanternPage";
import ChartPage from "./pages/ChartPage";
import LessonPage from "./pages/LessonPage";
import QualityPage from "./pages/QualityPage";
import WorldPage from "./pages/WorldPage";

const router = createHashRouter([
  { path: "/", element: <LanternPage /> },
  { path: "/chart", element: <ChartPage /> },
  { path: "/lesson/:id", element: <LessonPage /> },
  { path: "/quality", element: <QualityPage /> },
  { path: "/world", element: <WorldPage /> },
]);

export default function App() {
  return <RouterProvider router={router} />;
}
