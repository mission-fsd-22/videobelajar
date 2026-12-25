import { isDemoLoggedIn, markerKey } from '/demo-state.js';

export const wideHeader = window.matchMedia('(min-width: 48rem)');

if (document.querySelector('.public-nav')) {
  const menuButton = document.querySelector('.menu-toggle');
  const links = document.querySelector('#public-links');
  const avatar = document.querySelector('#demo-avatar');
  const dropdown = document.querySelector('#account-dropdown');
  const logoutButton = document.querySelector('#logout-button');
  const sessionFeedback = document.querySelector('#session-feedback');
  let source = 'resolving';

  function showFeedback(value) {
    sessionFeedback.textContent = value;
    sessionFeedback.hidden = false;
  }

  function setSource(value) {
    source = value;
    const loggedIn = value === 'google' || value === 'demo';
    avatar.hidden = !loggedIn;
    avatar.setAttribute(
      'aria-label',
      value === 'google' ? 'Buka menu akun Google' : 'Buka menu akun demo',
    );
    menuButton.hidden = loggedIn || value === 'resolving' || value === 'error';
    if (!loggedIn) closeDropdown();
    syncNavigation();
  }

  async function readSession() {
    const response = await fetch('/api/session', { cache: 'no-store' });
    if (!response.ok) throw new Error('session');
    const data = await response.json();
    if (typeof data.authenticated !== 'boolean') throw new Error('session');
    return data.authenticated;
  }

  async function resolveSession() {
    setSource('resolving');
    showFeedback('Memeriksa sesi…');
    try {
      const serverSession = await readSession();
      setSource(serverSession ? 'google' : isDemoLoggedIn() ? 'demo' : 'public');
      sessionFeedback.hidden = true;
    } catch {
      setSource('error');
      showFeedback('Status sesi tidak tersedia. Muat ulang halaman untuk mencoba lagi.');
    }
  }

  function closeDropdown() {
    dropdown.hidden = true;
    avatar.setAttribute('aria-expanded', 'false');
  }

  avatar.addEventListener('click', () => {
    const opening = dropdown.hidden;
    dropdown.hidden = !opening;
    avatar.setAttribute('aria-expanded', String(opening));
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !dropdown.hidden) {
      closeDropdown();
      avatar.focus();
    }
  });

  document.addEventListener('pointerdown', (event) => {
    if (!dropdown.hidden && !dropdown.contains(event.target) && !avatar.contains(event.target))
      closeDropdown();
  });

  logoutButton.addEventListener('click', async () => {
    if (logoutButton.disabled) return;
    logoutButton.disabled = true;
    showFeedback('Logout sedang diproses…');
    try {
      const response = await fetch('/api/logout', { method: 'POST' });
      if (!response.ok) throw new Error('logout');
      const data = await response.json();
      if (data.authenticated !== false) throw new Error('logout');
      localStorage.removeItem(markerKey);
      if (await readSession()) throw new Error('logout');
      window.location.reload();
    } catch {
      showFeedback('Logout gagal. Coba lagi.');
      logoutButton.disabled = false;
    }
  });

  function syncNavigation() {
    const wide = wideHeader.matches;
    links.hidden = source !== 'public' || !wide;
    menuButton.setAttribute('aria-expanded', 'false');
    menuButton.setAttribute('aria-label', 'Buka menu');
  }

  menuButton.addEventListener('click', () => {
    if (source !== 'public') return;
    const opening = links.hidden;
    links.hidden = !opening;
    menuButton.setAttribute('aria-expanded', String(opening));
    menuButton.setAttribute('aria-label', opening ? 'Tutup menu' : 'Buka menu');
  });

  wideHeader.addEventListener('change', syncNavigation);
  syncNavigation();
  resolveSession();
}
