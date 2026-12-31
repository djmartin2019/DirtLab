// Debug sliders for tuning by hand. Values last until the page reloads: copy keepers into feel.js.
import GUI from 'lil-gui';
import { RANGES } from '../feel.js';

export function createPanel(container, sim, dozer, rates) {
  const gui = new GUI({ container, title: 'Tuning' });
  gui.add(rates, 'dig', ...RANGES.dig).name('Dig rate (m/tick)');
  const shown = { ...sim.tune }; // the sim's own copy only changes through setTune
  const setting = (key, label) => gui.add(shown, key, ...RANGES[key]).name(label).onChange(v => sim.setTune(key, v));
  setting('reposeDeg', 'Angle of repose (°)');
  setting('slumpRate', 'Slump rate');
  setting('waterDamp', 'Water flow kept');
  gui.add(dozer.tune, 'speed', ...RANGES.speed).name('Dozer speed (m/s)');
  gui.add(dozer.tune, 'turnRate', ...RANGES.turnRate).name('Dozer turn rate');
  gui.add(dozer.tune, 'loadDrag', ...RANGES.loadDrag).name('Drag of load (N/m³)');
  gui.add(dozer.tune, 'packing', ...RANGES.packing).name('Track packing');
  gui.add({ restore: () => gui.reset() }, 'restore').name('Restore defaults');
  if (innerWidth < 700) gui.close();
  return gui;
}
