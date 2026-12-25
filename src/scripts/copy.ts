/** Adds a Copy button to each code block. Without JavaScript there is none. */
export function initCopy(prose: HTMLElement) {
  const blocks = prose.querySelectorAll<HTMLElement>('.code-block');
  if (!blocks.length || !navigator.clipboard) return;

  // One shared live region; relabelling the button alone is not announced reliably.
  const status = document.createElement('p');
  status.className = 'visually-hidden';
  status.setAttribute('aria-live', 'polite');
  prose.after(status);

  for (const block of blocks) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'copy';
    button.textContent = 'Copy';
    let timer = 0;
    button.addEventListener('click', async () => {
      let message = 'Copied';
      try {
        await navigator.clipboard.writeText(block.querySelector('pre')!.textContent!.trimEnd());
      } catch {
        message = 'Failed';
      }
      button.textContent = status.textContent = message;
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        button.textContent = 'Copy';
        status.textContent = '';
      }, 1500);
    });
    block.append(button);
  }
}
