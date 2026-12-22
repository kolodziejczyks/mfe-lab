import { Route, Routes } from "react-router-dom";
import { Shell } from "./layout/Shell";
import { Storefront } from "./routes/Storefront";
import { Panel } from "./routes/Panel";

export function App() {
  return (
    <Shell>
      <Routes>
        <Route path="/" element={<Storefront />} />
        <Route path="/panel" element={<Panel />} />
        <Route path="/panel/*" element={<Panel />} />
      </Routes>
    </Shell>
  );
}
