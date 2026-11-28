import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import OrbScroll from './OrbScroll.jsx';
import './style.css';

// Add ?theme=light to the address for the light version.
const light = new URLSearchParams(location.search).get('theme') === 'light';
document.documentElement.classList.toggle('light', light);

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <OrbScroll light={light} />
  </StrictMode>,
);
