import { isDemoLoggedIn, markerKey } from '/demo-state.js';

const menuButton = document.querySelector('.menu-toggle');
const links = document.querySelector('#public-links');
const avatar = document.querySelector('#demo-avatar');
const dropdown = document.querySelector('#account-dropdown');
const logoutButton = document.querySelector('#logout-button');
const sessionFeedback = document.querySelector('#session-feedback');
const headerCategory = document.querySelector('#header-category');
const categoryToggle = document.querySelector('#category-toggle');
const categoryDropdown = document.querySelector('#category-dropdown');
const footerCategories = document.querySelector('#footer-categories');
const wideHeader = window.matchMedia('(min-width: 48rem)');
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

const footerGroups = document.querySelectorAll('.footer-group');
function syncFooter() {
  for (const group of footerGroups) group.open = wideHeader.matches;
}
wideHeader.addEventListener('change', syncFooter);
syncFooter();

const newsletterKey = 'videobelajar.newsletterEmails.v1';
const newsletterForm = document.querySelector('.newsletter-form');
const newsletterEmail = document.querySelector('#newsletter-email');
const newsletterFeedback = document.querySelector('#newsletter-feedback');
const validNewsletterEmail = (value) =>
  /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i.test(
    value,
  );

function showNewsletterFeedback(message) {
  newsletterFeedback.textContent = message;
  newsletterFeedback.hidden = false;
}

newsletterForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const email = newsletterEmail.value.trim().toLowerCase();
  if (!newsletterEmail.checkValidity() || !validNewsletterEmail(email)) {
    showNewsletterFeedback('Masukkan alamat email yang valid.');
    newsletterEmail.focus();
    return;
  }

  try {
    const stored = localStorage.getItem(newsletterKey);
    const emails = stored === null ? [] : JSON.parse(stored);
    if (
      !Array.isArray(emails) ||
      !emails.every((entry) => typeof entry === 'string' && validNewsletterEmail(entry)) ||
      new Set(emails.map((entry) => entry.toLowerCase())).size !== emails.length
    ) {
      throw new Error('Invalid newsletter list');
    }
    if (emails.some((entry) => entry.toLowerCase() === email)) {
      const message = 'Email kamu sudah terdaftar untuk menerima Newsletter dari kami.';
      showNewsletterFeedback(message);
      return;
    }
    localStorage.setItem(newsletterKey, JSON.stringify([...emails, email]));
    const message = 'Selamat, Newsletter sudah berhasil dikirimkan, silahkan cek email ya.';
    showNewsletterFeedback(message);
  } catch {
    showNewsletterFeedback(
      'Newsletter gagal disimpan. Coba lagi setelah penyimpanan browser tersedia.',
    );
  }
});

export const catalogState = { categories: [], courses: [], cards: [] };
const tabs = document.querySelector('#course-tabs');
const cards = document.querySelector('#course-cards');
const status = document.querySelector('#catalog-status');
const detail = document.querySelector('#course-detail');
const detailContent = document.querySelector('#detail-content');
const detailClose = document.querySelector('#detail-close');
let detailTrigger = null;

function closeCourseDetail() {
  if (!detail.open) return;
  detail.close();
  if (detailTrigger?.isConnected) detailTrigger.focus();
  detailTrigger = null;
  detailContent.replaceChildren();
}

function openCourseDetail(card) {
  const course = catalogState.courses.find((entry) => entry.id === card.dataset.courseId);
  if (!course || !catalogState.cards.includes(card) || !card.isConnected) return;
  closeCourseDetail();
  detailTrigger = card;
  const cover = image(course.cover, course.title, 'detail-cover');
  const title = element('h2', '', course.title);
  title.id = 'detail-title';
  const description = element('p', 'detail-description', course.description);
  const instructor = element('div', 'detail-instructor');
  instructor.append(image(course.instructorAvatar, '', 'instructor-avatar'));
  const instructorText = element('div');
  instructorText.append(
    element('strong', '', course.instructorName),
    element('span', '', course.instructorRole),
  );
  instructor.append(instructorText);
  const summary = element('div', 'detail-summary');
  summary.append(
    element('span', '', `${course.rating} dari 5 (${course.reviewCount} ulasan)`),
    element('strong', '', course.priceLabel),
  );
  detailContent.replaceChildren(cover, title, description, instructor, summary);
  detail.showModal();
  detailClose.focus();
}

cards.addEventListener('click', (event) => {
  const card = event.target.closest('.course-card');
  if (card && cards.contains(card)) openCourseDetail(card);
});

cards.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter' && event.key !== ' ') return;
  const card = event.target.closest('.course-card');
  if (!card || !cards.contains(card)) return;
  event.preventDefault();
  openCourseDetail(card);
});

detailClose.addEventListener('click', closeCourseDetail);
detail.addEventListener('cancel', (event) => {
  event.preventDefault();
  closeCourseDetail();
});
function closeCategoryDropdown(returnFocus = false) {
  openedByHover = false;
  categoryDropdown.hidden = true;
  categoryToggle.setAttribute('aria-expanded', 'false');
  if (returnFocus) categoryToggle.focus();
}

let openedByHover = false;

function openCategoryDropdown() {
  categoryDropdown.hidden = false;
  categoryToggle.setAttribute('aria-expanded', 'true');
}

headerCategory.addEventListener('pointerenter', (event) => {
  if (event.pointerType !== 'mouse' || !matchMedia('(hover: hover)').matches) return;
  if (categoryDropdown.hidden) {
    openedByHover = true;
    openCategoryDropdown();
  }
});

headerCategory.addEventListener('pointerleave', (event) => {
  if (event.pointerType !== 'mouse') return;
  if (!categoryDropdown.contains(document.activeElement)) closeCategoryDropdown();
});

categoryToggle.addEventListener('click', () => {
  if (!categoryDropdown.hidden && !openedByHover) {
    closeCategoryDropdown();
    return;
  }
  openedByHover = false;
  openCategoryDropdown();
  categoryDropdown.querySelector('button[aria-current="true"]')?.focus();
});

headerCategory.addEventListener('focusout', (event) => {
  if (event.relatedTarget && !headerCategory.contains(event.relatedTarget)) closeCategoryDropdown();
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !categoryDropdown.hidden) closeCategoryDropdown(true);
});

document.addEventListener('pointerdown', (event) => {
  if (!headerCategory.contains(event.target)) closeCategoryDropdown();
});

function navigateToCollection() {
  if (window.location.hash !== '#koleksi') window.location.hash = 'koleksi';
  document.querySelector('#koleksi').scrollIntoView();
}

function selectCategory(id) {
  if (!catalogState.categories.some((category) => category.id === id)) return;
  const all = id === 'semua-kelas';
  const visible = catalogState.courses.flatMap((course, index) =>
    all || course.kategori === id ? [catalogState.cards[index]] : [],
  );
  cards.replaceChildren(...visible);
  for (const tab of tabs.querySelectorAll('.course-tab')) {
    const selected = tab.dataset.categoryId === id;
    tab.setAttribute('aria-current', String(selected));
    tab.setAttribute('aria-pressed', String(selected));
  }
  for (const choice of document.querySelectorAll('.category-choice')) {
    choice.setAttribute('aria-current', String(choice.dataset.categoryId === id));
  }
  status.textContent = visible.length
    ? ''
    : all
      ? 'Belum ada course tersedia.'
      : 'Belum ada course dalam kategori ini.';
}

tabs.addEventListener('click', (event) => {
  const tab = event.target.closest('.course-tab');
  if (tab && tabs.contains(tab)) {
    selectCategory(tab.dataset.categoryId);
    navigateToCollection();
  }
});

categoryDropdown.addEventListener('click', (event) => {
  const choice = event.target.closest('.category-choice');
  if (!choice || !categoryDropdown.contains(choice)) return;
  selectCategory(choice.dataset.categoryId);
  closeCategoryDropdown();
  navigateToCollection();
});

footerCategories.addEventListener('click', (event) => {
  const choice = event.target.closest('.category-choice');
  if (!choice || !footerCategories.contains(choice)) return;
  event.preventDefault();
  selectCategory(choice.dataset.categoryId);
  navigateToCollection();
});

function requiredText(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function assetPath(value) {
  return requiredText(value) && /^assets\/[a-zA-Z0-9-]+\.(?:jpg|png|svg)$/.test(value);
}

function validateCatalog(data) {
  if (!data || !Array.isArray(data.categories) || !Array.isArray(data.courses))
    throw new Error('catalog shape');
  const categoryIds = new Set();
  for (const category of data.categories) {
    if (
      !category ||
      !requiredText(category.id) ||
      !requiredText(category.label) ||
      categoryIds.has(category.id)
    )
      throw new Error('category');
    categoryIds.add(category.id);
  }
  if (!categoryIds.has('semua-kelas')) throw new Error('all category');
  const courseIds = new Set();
  const mobileOrders = new Set();
  for (const course of data.courses) {
    if (
      !course ||
      !requiredText(course.id) ||
      courseIds.has(course.id) ||
      !categoryIds.has(course.kategori) ||
      course.kategori === 'semua-kelas' ||
      !Number.isInteger(course.mobileOrder) ||
      course.mobileOrder < 1 ||
      mobileOrders.has(course.mobileOrder) ||
      !['title', 'description', 'instructorName', 'instructorRole', 'priceLabel'].every((key) =>
        requiredText(course[key]),
      ) ||
      !assetPath(course.cover) ||
      !assetPath(course.instructorAvatar) ||
      typeof course.rating !== 'number' ||
      !Number.isFinite(course.rating) ||
      course.rating < 0 ||
      course.rating > 5 ||
      !Number.isInteger(course.reviewCount) ||
      course.reviewCount < 0
    )
      throw new Error('course');
    courseIds.add(course.id);
    mobileOrders.add(course.mobileOrder);
  }
  if (data.courses.length && [...mobileOrders].some((order) => order > data.courses.length))
    throw new Error('mobile order');
  return data;
}

async function verifyAssets(courses) {
  const paths = new Set(courses.flatMap((course) => [course.cover, course.instructorAvatar]));
  for (const path of paths) {
    const response = await fetch(`/${path}`);
    if (!response.ok || !response.headers.get('content-type')?.startsWith('image/'))
      throw new Error('asset');
    const url = URL.createObjectURL(await response.blob());
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

function element(tag, className, value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value !== undefined) node.textContent = value;
  return node;
}

function image(src, alt, className) {
  const node = element('img', className);
  node.src = `/${src}`;
  node.alt = alt;
  node.loading = 'eager';
  return node;
}

function cardFor(course) {
  const card = element('article', 'course-card');
  card.tabIndex = 0;
  card.setAttribute('role', 'button');
  card.setAttribute('aria-label', `Lihat detail ${course.title}`);
  card.dataset.courseId = course.id;
  card.dataset.kategori = course.kategori;
  card.dataset.mobileOrder = String(course.mobileOrder);
  card.style.setProperty('--mobile-order', course.mobileOrder);
  card.append(image(course.cover, '', 'course-cover'));
  const content = element('div', 'course-content');
  content.append(
    element('h3', 'course-title', course.title),
    element('p', 'course-description', course.description),
  );
  const instructor = element('div', 'course-instructor');
  instructor.append(image(course.instructorAvatar, '', 'instructor-avatar'));
  const instructorText = element('div');
  instructorText.append(
    element('strong', '', course.instructorName),
    element('span', '', course.instructorRole),
  );
  instructor.append(instructorText);
  content.append(instructor);
  const bottom = element('div', 'course-bottom');
  const rating = element('div', 'course-rating');
  rating.setAttribute('aria-label', `${course.rating} dari 5, ${course.reviewCount} ulasan`);
  const full = Math.floor(course.rating);
  for (let i = 0; i < 5; i++) {
    rating.append(
      image(
        `assets/rating-star-${i < full ? 'full' : i < course.rating ? 'half' : 'empty'}.svg`,
        '',
        'rating-star',
      ),
    );
  }
  rating.append(element('span', 'rating-value', `${course.rating} (${course.reviewCount})`));
  bottom.append(rating, element('strong', 'course-price', course.priceLabel));
  content.append(bottom);
  card.append(content);
  return card;
}

async function loadCatalog() {
  status.textContent = 'Memuat koleksi course…';
  closeCourseDetail();
  try {
    const response = await fetch('/data/course-catalog.json');
    if (!response.ok) throw new Error('network');
    const data = validateCatalog(await response.json());
    await verifyAssets(data.courses);
    const tabNodes = data.categories.map((category) => {
      const tab = element('button', 'course-tab', category.label);
      tab.type = 'button';
      tab.dataset.categoryId = category.id;
      tab.setAttribute('aria-current', String(category.id === 'semua-kelas'));
      tab.setAttribute('aria-pressed', String(category.id === 'semua-kelas'));
      return tab;
    });
    const dropdownNodes = data.categories.map((category) => {
      const choice = element('button', 'category-choice', category.label);
      choice.type = 'button';
      choice.dataset.categoryId = category.id;
      return choice;
    });
    const footerNodes = data.categories.map((category) => {
      const item = element('li');
      const choice = element('a', 'category-choice', category.label);
      choice.href = '#koleksi';
      choice.dataset.categoryId = category.id;
      item.append(choice);
      return item;
    });
    const cardNodes = data.courses.map(cardFor);
    tabs.replaceChildren(...tabNodes);
    categoryDropdown.replaceChildren(...dropdownNodes);
    footerCategories.replaceChildren(...footerNodes);
    headerCategory.hidden = false;
    cards.replaceChildren(...cardNodes);
    catalogState.categories = data.categories;
    catalogState.courses = data.courses;
    catalogState.cards = cardNodes;
    selectCategory('semua-kelas');
    document.dispatchEvent(new CustomEvent('catalog:ready', { detail: catalogState }));
  } catch {
    tabs.replaceChildren();
    categoryDropdown.replaceChildren();
    footerCategories.replaceChildren();
    closeCategoryDropdown();
    headerCategory.hidden = true;
    cards.replaceChildren();
    catalogState.categories = [];
    catalogState.courses = [];
    catalogState.cards = [];
    status.textContent = 'Koleksi course tidak dapat dimuat.';
  }
}

loadCatalog();
