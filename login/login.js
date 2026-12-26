import { isValidDemoEmail, markerKey, readAccount } from '/demo-state.js';
import { setupAccountAuth } from '/account-auth.js';

const form = document.querySelector('#login-form');
const feedback = document.querySelector('#login-feedback');
const emailField = form.elements.email;
const passwordField = form.elements.password;
const auth = setupAccountAuth({
  form,
  container: document.querySelector('#google-control'),
  feedback: document.querySelector('#auth-feedback'),
  label: 'signin_with',
});

function showError(message, field) {
  feedback.textContent = message;
  feedback.hidden = false;
  if (field) {
    field.setAttribute('aria-invalid', 'true');
    field.setAttribute('aria-describedby', 'login-feedback');
    field.focus();
  }
}

form.addEventListener('input', (event) => {
  if (event.target !== emailField && event.target !== passwordField) return;
  event.target.removeAttribute('aria-invalid');
  event.target.removeAttribute('aria-describedby');
  feedback.textContent = '';
  feedback.hidden = true;
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!(await auth.guard())) return;
  feedback.textContent = '';
  feedback.hidden = true;
  for (const field of [emailField, passwordField]) {
    field.removeAttribute('aria-invalid');
    field.removeAttribute('aria-describedby');
  }

  const email = emailField.value.trim();
  const password = passwordField.value;
  if (!email || !isValidDemoEmail(email)) {
    return showError('Masukkan e-mail yang valid.', emailField);
  }
  if (!password) return showError('Kata sandi wajib diisi.', passwordField);

  const record = readAccount();
  if (!record || record.email !== email || record.password !== password) {
    return showError('E-mail atau kata sandi tidak cocok, atau akun demo belum tersedia.');
  }
  try {
    localStorage.setItem(markerKey, JSON.stringify({ version: 1, email: record.email }));
  } catch {
    return showError('Login belum tersimpan. Coba lagi saat penyimpanan browser tersedia.');
  }
  window.location.assign('/beranda');
});
