// Hero controller: real-time 3D DualSense (games/controller3d.js) with the accurate 2D SVG as fallback.
import { createController2D } from './controller2d.js';
import * as C3 from '../games/controller3d.js';

function webglOK() { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl') || c.getContext('experimental-webgl')); } catch (e) { return false; } }

export function createControllerView(container, opts = {}) {
  const want3d = opts.prefer3d !== false && typeof C3.createController3D === 'function' && webglOK();
  if (want3d) {
    try {
      const v = C3.createController3D(container, opts);
      if (v) {
        v.kind = '3d'; let lc = '';
        const set = v.setState.bind(v);
        v.setState = (pad) => { set(pad); const c = pad.lightColor; if (c && v.setLight && c.join() !== lc) { lc = c.join(); v.setLight(c[0], c[1], c[2]); } };
        if (!v.update) v.update = () => {};
        return v;
      }
    } catch (e) { console.warn('3D controller unavailable, using 2D', e); container.innerHTML = ''; }
  }
  const v = createController2D(container, opts); v.kind = '2d'; return v;
}
