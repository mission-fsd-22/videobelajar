import { isDemoLoggedIn } from '/demo-state.js';

async function sessionStatus() {
  const response = await fetch('/api/session', { cache: 'no-store' });
  if (!response.ok) throw new Error('session');
  const data = await response.json();
  if (typeof data.authenticated !== 'boolean') throw new Error('session');
  return data.authenticated;
}

function loadGis() {
  if (window.google?.accounts?.id) return Promise.resolve(window.google.accounts.id);
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    const timeout = window.setTimeout(() => {
      script.remove();
      reject(new Error('gis timeout'));
    }, 10000);
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.onload = () => {
      window.clearTimeout(timeout);
      if (window.google?.accounts?.id) resolve(window.google.accounts.id);
      else reject(new Error('gis'));
    };
    script.onerror = () => {
      window.clearTimeout(timeout);
      reject(new Error('gis'));
    };
    document.head.append(script);
  });
}

// Both account pages use this single GIS callback and server-session contract.
export async function mountGoogleControl({ clientId, container, onCredential, onError, label }) {
  try {
    const gis = await loadGis();
    gis.initialize({
      client_id: clientId,
      callback: ({ credential }) => {
        if (typeof credential === 'string' && credential) onCredential(credential);
        else onError('Pilihan Google dibatalkan. Coba lagi.');
      },
      ux_mode: 'popup',
    });
    let renderedWidth = 0;
    function render(width) {
      const nextWidth = Math.min(Math.round(width), 400);
      if (!nextWidth || nextWidth === renderedWidth) return;
      const hadFocus = container.contains(document.activeElement);
      container.replaceChildren();
      gis.renderButton(container, {
        type: 'standard',
        theme: 'outline',
        size: 'large',
        text: label,
        width: nextWidth,
      });
      renderedWidth = nextWidth;
      if (hadFocus) container.querySelector('[role="button"], button, [tabindex]')?.focus();
    }
    render(container.clientWidth || 320);
    if (!container.firstElementChild)
      await new Promise((resolve, reject) => {
        const observer = new MutationObserver(() => {
          if (container.firstElementChild) {
            observer.disconnect();
            window.clearTimeout(timeout);
            resolve();
          }
        });
        const timeout = window.setTimeout(() => {
          observer.disconnect();
          reject(new Error('gis render'));
        }, 5000);
        observer.observe(container, { childList: true });
      });
    const observer = new ResizeObserver(([entry]) => {
      if (!entry.contentRect.width) return;
      try {
        render(entry.contentRect.width);
      } catch {
        observer.disconnect();
        onError('Google belum dapat dimuat. Coba lagi.');
      }
    });
    observer.observe(container);
    return () => observer.disconnect();
  } catch {
    onError('Google belum dapat dimuat. Coba lagi.');
    throw new Error('gis');
  }
}

export function setupAccountAuth({ form, container, feedback, label }) {
  const retry = document.querySelector('#auth-retry');
  const submit = form.querySelector('[type="submit"]');
  let pending = false;
  let ready = false;
  let stopGoogleControl;

  function message(value, state = 'error') {
    feedback.textContent = value;
    feedback.dataset.state = state;
    feedback.hidden = false;
  }

  function setBusy(value) {
    pending = value;
    submit.disabled = value || !ready;
    container.setAttribute('aria-busy', String(value));
  }

  async function guard() {
    const authenticated = await sessionStatus();
    if (authenticated || isDemoLoggedIn()) {
      ready = false;
      form.hidden = true;
      const route = document.querySelector('#signed-in-route');
      route.hidden = false;
      route.textContent =
        'Anda sudah masuk. Buka Beranda dan gunakan avatar untuk Logout sebelum berganti akun.';
      return false;
    }
    ready = true;
    form.hidden = false;
    submit.disabled = false;
    return true;
  }

  async function credential(value) {
    if (pending || !ready) return;
    setBusy(true);
    retry.hidden = true;
    message('Memverifikasi Google…', 'loading');
    try {
      if (!(await guard())) return;
      const response = await fetch('/api/auth/google', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ credential: value }),
      });
      if (!response.ok) throw new Error('credential');
      if (!(await sessionStatus())) throw new Error('session');
      window.location.assign('/beranda');
    } catch {
      message('Masuk dengan Google gagal. Coba lagi.');
      retry.hidden = false;
    } finally {
      setBusy(false);
    }
  }

  async function start() {
    stopGoogleControl?.();
    stopGoogleControl = undefined;
    retry.hidden = true;
    submit.disabled = true;
    container.replaceChildren();
    message('Memeriksa sesi…', 'loading');
    try {
      if (!(await guard())) return;
      const response = await fetch('/api/auth/config', { cache: 'no-store' });
      if (!response.ok) throw new Error('config');
      const config = await response.json();
      if (typeof config.clientId !== 'string' || !config.clientId.trim()) throw new Error('config');
      stopGoogleControl = await mountGoogleControl({
        clientId: config.clientId,
        container,
        onCredential: credential,
        onError: (error) => {
          message(error);
          retry.hidden = false;
        },
        label,
      });
      feedback.hidden = true;
    } catch {
      if (!feedback.hidden && feedback.textContent !== 'Memeriksa sesi…') {
        retry.hidden = false;
        return;
      }
      message('Status atau Google belum tersedia. Coba lagi.');
      retry.hidden = false;
    }
  }

  retry.addEventListener('click', start);
  start();
  return { guard: async () => ready && !pending && (await guard()), message };
}
