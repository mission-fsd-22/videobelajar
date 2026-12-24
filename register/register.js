import { setupAccountAuth } from '/account-auth.js';

const form = document.querySelector('#register-form');
const feedback = document.querySelector('#register-feedback');
const storageKey = 'videobelajar.demoAccount.v1';
const auth = setupAccountAuth({
  form,
  container: document.querySelector('#google-control'),
  feedback: document.querySelector('#auth-feedback'),
  label: 'signup_with',
});
const fields = Object.fromEntries(
  [...form.elements].filter((control) => control.name).map((control) => [control.name, control]),
);

function showFeedback(message, state) {
  feedback.textContent = message;
  feedback.dataset.state = state;
  feedback.hidden = false;
}

function clearFeedback() {
  feedback.textContent = '';
  feedback.hidden = true;
  delete feedback.dataset.state;
}

function reject(name, message) {
  const control = fields[name];
  control.setAttribute('aria-invalid', 'true');
  control.setAttribute('aria-describedby', 'register-feedback');
  showFeedback(message, 'error');
  control.focus();
}

form.addEventListener('input', (event) => {
  if (!event.target.name) return;
  event.target.removeAttribute('aria-invalid');
  event.target.removeAttribute('aria-describedby');
  clearFeedback();
});
form.addEventListener('change', (event) => {
  if (!event.target.name) return;
  event.target.removeAttribute('aria-invalid');
  event.target.removeAttribute('aria-describedby');
  clearFeedback();
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!(await auth.guard())) return;
  clearFeedback();
  for (const control of Object.values(fields)) {
    control.removeAttribute('aria-invalid');
    control.removeAttribute('aria-describedby');
  }

  const name = fields.name.value.trim();
  const email = fields.email.value.trim();
  const gender = fields.gender.value;
  const phone = fields.phone.value.trim();
  const password = fields.password.value;
  const confirmation = fields.passwordConfirmation.value;

  if (!name) return reject('name', 'Nama lengkap wajib diisi.');
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    return reject('email', 'Masukkan e-mail yang valid.');
  if (gender !== 'Wanita' && gender !== 'Pria')
    return reject('gender', 'Pilih jenis kelamin Wanita atau Pria.');
  const phoneDigits = phone.replace(/\D/g, '');
  if (!/^[+\d\s().-]+$/.test(phone) || phoneDigits.length < 8 || phoneDigits.length > 15) {
    return reject('phone', 'Masukkan nomor HP yang valid (8–15 angka).');
  }
  if (!password) return reject('password', 'Kata sandi wajib diisi.');
  if (!confirmation) return reject('passwordConfirmation', 'Konfirmasi kata sandi wajib diisi.');
  if (confirmation !== password)
    return reject('passwordConfirmation', 'Konfirmasi kata sandi tidak cocok.');

  const record = { version: 1, name, email, gender, phone, password };
  try {
    localStorage.setItem(storageKey, JSON.stringify(record));
  } catch {
    showFeedback(
      'Pendaftaran belum tersimpan. Coba lagi saat penyimpanan browser tersedia.',
      'error',
    );
    return;
  }
  showFeedback('Register Berhasil', 'success');
});
