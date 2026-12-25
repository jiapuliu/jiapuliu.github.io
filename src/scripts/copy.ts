let statusTimer = 0;

/** Adds a Copy button to each code block. Without JavaScript there is none. */
export function initCopy(prose: HTMLElement) {
  const blocks = prose.querySelectorAll<HTMLElement>('.code-block');
  if (!blocks.length || !navigator.clipboard) return;

  // One shared live region; relabelling the button alone is not announced reliably.
  const status = document.createElement('p');
  status.className = 'visually-hidden';
  status.setAttribute('aria-live', 'polite');
  prose.after(status);

  // Emptied first, then written a frame later: repeating the same text would not be announced.
  const announce = (message: string) => {
    clearTimeout(statusTimer);
    status.textContent = '';
    requestAnimationFrame(() => (status.textContent = message));
    statusTimer = window.setTimeout(() => (status.textContent = ''), 1500);
  };

  for (const block of blocks) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'copy';
    button.textContent = 'Copy';
    button.setAttribute('aria-label', 'Copy code');
    let timer = 0;
    button.addEventListener('click', async () => {
      let message = 'Copied';
      try {
        await navigator.clipboard.writeText(block.querySelector('pre')!.textContent!.trimEnd());
      } catch {
        message = 'Failed';
      }
      button.textContent = message;
      announce(message);
      clearTimeout(timer);
      timer = window.setTimeout(() => (button.textContent = 'Copy'), 1500);
    });
    block.append(button);
  }
}
