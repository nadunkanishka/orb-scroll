import { useEffect, useRef, useState } from 'react';
import { createScene } from './scene.js';

export default function OrbScroll({ light }) {
  const canvas = useRef(null);
  const [error, setError] = useState('');

  useEffect(() => {
    try {
      return createScene(canvas.current, light);
    } catch (e) {
      setError(`The 3D scene did not load (needs WebGL). ${e.message}`);
    }
  }, [light]);

  return (
    <>
      <canvas ref={canvas} id="scene" role="img" aria-label="An orb that turns into a sphere of dots and surrounds the page as you scroll" />
      <div id="track" />
      <footer id="footer">
        <div className="footer-card">
          {/* Blank for now. Content put in footer-cta drops into place as the footer rises. */}
          <div className="footer-cta" />
        </div>
      </footer>
      {error && <div id="error" role="alert">{error}</div>}
    </>
  );
}
