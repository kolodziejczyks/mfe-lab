import { Route, Routes } from 'react-router-dom';
import { Storefront } from './routes/Storefront';
import { Panel } from './routes/Panel';

export function App() {
  return (
    <Routes>
      <Route path="/" element={<Storefront />} />
      <Route path="/panel" element={<Panel />} />
      <Route path="/panel/*" element={<Panel />} />
    </Routes>
  );
}
