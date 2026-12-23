const menuButton = document.querySelector('.menu-toggle');
const links = document.querySelector('#public-links');
const wideHeader = window.matchMedia('(min-width: 48rem)');

function syncNavigation() {
  const wide = wideHeader.matches;
  links.hidden = !wide;
  menuButton.setAttribute('aria-expanded', 'false');
  menuButton.setAttribute('aria-label', 'Buka menu');
}

menuButton.addEventListener('click', () => {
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
