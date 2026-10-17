import { createHashRouter, RouterProvider } from "react-router-dom";

import LanternPage from "./pages/LanternPage";
import ChartPage from "./pages/ChartPage";
import LessonPage from "./pages/LessonPage";

const router = createHashRouter([
  { path: "/", element: <LanternPage /> },
  { path: "/chart", element: <ChartPage /> },
  { path: "/lesson/:id", element: <LessonPage /> },
]);

export default function App() {
  return <RouterProvider router={router} />;
}
