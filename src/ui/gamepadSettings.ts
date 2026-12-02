import { InputManager, type GamepadMapping } from '../input/input';
import { safeStorage } from './storage';

const ACTIONS: [keyof GamepadMapping, string][] = [
  ['steerAxis', 'Direction'], ['throttle', 'Accélérateur'], ['brake', 'Frein'], ['clutch', 'Embrayage'],
  ['handbrake', 'Frein à main'], ['shiftUp', 'Rapport +'], ['shiftDown', 'Rapport −'],
];

/** Panneau d'affectation des axes et boutons de la manette ou du volant. */
export function openGamepadSettings(root: HTMLElement): () => void {
  const im = new InputManager(new EventTarget(), undefined, safeStorage());
  const el = document.createElement('div');
  el.className = 'panel pad-settings';
  el.innerHTML = `<h2>Manette / volant</h2><p class="pad-status"></p><table></table>
    <div class="buttons"><button class="reset">Réinitialiser</button><button class="close primary">Fermer</button></div>`;
  root.appendChild(el);
  const table = el.querySelector('table') as HTMLTableElement, status = el.querySelector('.pad-status') as HTMLElement;
  const render = () => {
    table.innerHTML = '';
    for (const [action, label] of ACTIONS) {
      const tr = table.insertRow();
      tr.insertCell().textContent = label;
      tr.insertCell().textContent = im.assigning === action ? 'Bougez l\'axe ou appuyez…' : im.describe(action);
      const b = document.createElement('button');
      b.textContent = 'Affecter';
      b.onclick = () => { im.startAssign(action, render); render(); };
      tr.insertCell().appendChild(b);
    }
  };
  render();
  let open = true;
  const loop = () => {
    if (!open) return;
    const pad = navigator.getGamepads().find((g) => g && g.connected);
    status.textContent = pad ? `Détecté : ${pad.id}` : 'Aucune manette détectée : branchez-la puis appuyez sur un bouton.';
    im.poll(1 / 60, 0);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  const close = () => { open = false; el.remove(); };
  (el.querySelector('.reset') as HTMLElement).onclick = () => { im.resetMapping(); render(); };
  (el.querySelector('.close') as HTMLElement).onclick = close;
  return close;
}
