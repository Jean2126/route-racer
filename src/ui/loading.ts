export function createLoading(root: HTMLElement, onBack: () => void) {
  const el = document.createElement('div');
  el.className = 'panel loading';
  el.innerHTML = `<h2>Préparation du tronçon</h2><div class="step"></div><div class="bar"><div></div></div>
    <div class="error" hidden></div><button class="back" hidden>Retour à la carte</button>`;
  root.appendChild(el);
  const step = el.querySelector('.step') as HTMLElement, fill = el.querySelector('.bar > div') as HTMLElement;
  const err = el.querySelector('.error') as HTMLElement, back = el.querySelector('.back') as HTMLButtonElement;
  back.onclick = onBack;
  return {
    progress(s: string, r: number) { step.textContent = s; fill.style.width = `${Math.round(r * 100)}%`; },
    error(message: string) { err.textContent = message; err.hidden = false; back.hidden = false; },
    dispose() { el.remove(); },
  };
}
