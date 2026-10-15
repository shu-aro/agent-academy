import { createHashRouter, RouterProvider } from "react-router-dom";

import LanternPage from "./pages/LanternPage";
import ChartPage from "./pages/ChartPage";

const router = createHashRouter([
  { path: "/", element: <LanternPage /> },
  { path: "/chart", element: <ChartPage /> },
]);

export default function App() {
  return <RouterProvider router={router} />;
}
