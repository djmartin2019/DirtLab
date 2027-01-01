// Debug sliders for tuning by hand. Values last until the page reloads: copy keepers into feel.js.
import GUI from 'lil-gui';
import { RANGES } from '../feel.js';

export function createPanel(container, sim, { rates, drivers, view }, sound) {
  const gui = new GUI({ container, title: 'Tuning' });
  const slider = (target, key, label) => gui.add(target, key, ...RANGES[key]).name(label);
  slider(rates, 'dig', 'Dig rate (m/tick)');
  const shown = { ...sim.tune }; // the sim's own copy only changes through setTune
  for (const [key, label] of [['reposeDeg', 'Angle of repose (°)'], ['slumpRate', 'Slump rate'], ['waterDamp', 'Water flow kept'], ['hoseRate', 'Hose (m³/s)'], ['drainRate', 'Drain (m³/s)']])
    slider(shown, key, label).onChange(v => sim.setTune(key, v));
  for (const d of drivers) for (const [key, label] of d.sliders) slider(d.machine.tune, key, label);
  slider(view.photo, 'lens', 'Lens (°, photo look)'); slider(view.photo, 'blur', 'Blur (photo look)');
  slider(view.air, 'dust', 'Dust'); slider(sound.settings, 'volume', 'Volume');
  gui.add({ restore: () => gui.reset() }, 'restore').name('Restore defaults');
  if (innerWidth < 700 || matchMedia('(pointer:coarse)').matches) gui.close(); // it would cover too much of a phone or tablet
  return gui;
}
