import { isDemoLoggedIn } from '/demo-state.js';

const menuButton = document.querySelector('.menu-toggle');
const links = document.querySelector('#public-links');
const avatar = document.querySelector('#demo-avatar');
const headerCategory = document.querySelector('#header-category');
const wideHeader = window.matchMedia('(min-width: 48rem)');
const loggedIn = isDemoLoggedIn();
avatar.hidden = !loggedIn;
headerCategory.hidden = !loggedIn;
menuButton.hidden = loggedIn;

function syncNavigation() {
  const wide = wideHeader.matches;
  links.hidden = loggedIn || !wide;
  menuButton.setAttribute('aria-expanded', 'false');
  menuButton.setAttribute('aria-label', 'Buka menu');
}

menuButton.addEventListener('click', () => {
  if (loggedIn) return;
  const opening = links.hidden;
  links.hidden = !opening;
  menuButton.setAttribute('aria-expanded', String(opening));
  menuButton.setAttribute('aria-label', opening ? 'Tutup menu' : 'Buka menu');
});

wideHeader.addEventListener('change', syncNavigation);
syncNavigation();

const footerGroups = document.querySelectorAll('.footer-group');
function syncFooter() {
  for (const group of footerGroups) group.open = wideHeader.matches;
}
wideHeader.addEventListener('change', syncFooter);
syncFooter();

document.querySelector('.newsletter-form').addEventListener('submit', (event) => {
  event.preventDefault();
});

export const catalogState = { categories: [], courses: [], cards: [] };
const tabs = document.querySelector('#course-tabs');
const cards = document.querySelector('#course-cards');
const status = document.querySelector('#catalog-status');
function selectCategory(id) {
  if (!catalogState.categories.some(category => category.id === id)) return;
  const all = id === 'semua-kelas';
  const visible = catalogState.courses.flatMap((course, index) =>
    all || course.kategori === id ? [catalogState.cards[index]] : []);
  cards.replaceChildren(...visible);
  for (const tab of tabs.querySelectorAll('.course-tab')) {
    const selected = tab.dataset.categoryId === id;
    tab.setAttribute('aria-current', String(selected));
    tab.setAttribute('aria-pressed', String(selected));
  }
  status.textContent = visible.length ? '' : all
    ? 'Belum ada course tersedia.'
    : 'Belum ada course dalam kategori ini.';
}

tabs.addEventListener('click', event => {
  const tab = event.target.closest('.course-tab');
  if (tab && tabs.contains(tab)) selectCategory(tab.dataset.categoryId);
});

function requiredText(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function assetPath(value) {
  return requiredText(value) && /^assets\/[a-zA-Z0-9-]+\.(?:jpg|png|svg)$/.test(value);
}

function validateCatalog(data) {
  if (!data || !Array.isArray(data.categories) || !Array.isArray(data.courses)) throw new Error('catalog shape');
  const categoryIds = new Set();
  for (const category of data.categories) {
    if (!category || !requiredText(category.id) || !requiredText(category.label) || categoryIds.has(category.id)) throw new Error('category');
    categoryIds.add(category.id);
  }
  if (!categoryIds.has('semua-kelas')) throw new Error('all category');
  const courseIds = new Set();
  const mobileOrders = new Set();
  for (const course of data.courses) {
    if (!course || !requiredText(course.id) || courseIds.has(course.id) ||
        !categoryIds.has(course.kategori) || course.kategori === 'semua-kelas' ||
        !Number.isInteger(course.mobileOrder) || course.mobileOrder < 1 || mobileOrders.has(course.mobileOrder) ||
        !['title', 'description', 'instructorName', 'instructorRole', 'priceLabel'].every(key => requiredText(course[key])) ||
        !assetPath(course.cover) || !assetPath(course.instructorAvatar) ||
        typeof course.rating !== 'number' || !Number.isFinite(course.rating) || course.rating < 0 || course.rating > 5 ||
        !Number.isInteger(course.reviewCount) || course.reviewCount < 0) throw new Error('course');
    courseIds.add(course.id);
    mobileOrders.add(course.mobileOrder);
  }
  if (data.courses.length && [...mobileOrders].some(order => order > data.courses.length)) throw new Error('mobile order');
  return data;
}

async function verifyAssets(courses) {
  const paths = new Set(courses.flatMap(course => [course.cover, course.instructorAvatar]));
  for (const path of paths) {
    const response = await fetch(`/${path}`);
    if (!response.ok || !response.headers.get('content-type')?.startsWith('image/')) throw new Error('asset');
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
  card.dataset.courseId = course.id;
  card.dataset.kategori = course.kategori;
  card.dataset.mobileOrder = String(course.mobileOrder);
  card.style.setProperty('--mobile-order', course.mobileOrder);
  card.append(image(course.cover, '', 'course-cover'));
  const content = element('div', 'course-content');
  content.append(element('h3', 'course-title', course.title), element('p', 'course-description', course.description));
  const instructor = element('div', 'course-instructor');
  instructor.append(image(course.instructorAvatar, '', 'instructor-avatar'));
  const instructorText = element('div');
  instructorText.append(element('strong', '', course.instructorName), element('span', '', course.instructorRole));
  instructor.append(instructorText);
  content.append(instructor);
  const bottom = element('div', 'course-bottom');
  const rating = element('div', 'course-rating');
  rating.setAttribute('aria-label', `${course.rating} dari 5, ${course.reviewCount} ulasan`);
  const full = Math.floor(course.rating);
  for (let i = 0; i < 5; i++) {
    rating.append(image(`assets/rating-star-${i < full ? 'full' : i < course.rating ? 'half' : 'empty'}.svg`, '', 'rating-star'));
  }
  rating.append(element('span', 'rating-value', `${course.rating} (${course.reviewCount})`));
  bottom.append(rating, element('strong', 'course-price', course.priceLabel));
  content.append(bottom);
  card.append(content);
  return card;
}

async function loadCatalog() {
  status.textContent = 'Memuat koleksi course…';
  try {
    const response = await fetch('/data/course-catalog.json');
    if (!response.ok) throw new Error('network');
    const data = validateCatalog(await response.json());
    await verifyAssets(data.courses);
    const tabNodes = data.categories.map(category => {
      const tab = element('button', 'course-tab', category.label);
      tab.type = 'button';
      tab.dataset.categoryId = category.id;
      tab.setAttribute('aria-current', String(category.id === 'semua-kelas'));
      tab.setAttribute('aria-pressed', String(category.id === 'semua-kelas'));
      return tab;
    });
    const cardNodes = data.courses.map(cardFor);
    tabs.replaceChildren(...tabNodes);
    cards.replaceChildren(...cardNodes);
    catalogState.categories = data.categories;
    catalogState.courses = data.courses;
    catalogState.cards = cardNodes;
    selectCategory('semua-kelas');
    document.dispatchEvent(new CustomEvent('catalog:ready', { detail: catalogState }));
  } catch {
    tabs.replaceChildren();
    cards.replaceChildren();
    catalogState.categories = [];
    catalogState.courses = [];
    catalogState.cards = [];
    status.textContent = 'Koleksi course tidak dapat dimuat.';
  }
}

loadCatalog();
