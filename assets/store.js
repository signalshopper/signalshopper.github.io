// Each signal stays readable as an article if scripts are unavailable.
const choices = document.querySelector('.choices');
const buttons = Array.from(choices.querySelectorAll('button[aria-controls]'));
const articles = buttons.map(button => document.getElementById(button.getAttribute('aria-controls')));

function show(article) {
  for (const [index, panel] of articles.entries()) {
    panel.hidden = panel !== article;
    // Mount a chart at its visible width. Unmount inactive feeds to stop their refresh timers.
    const slot = panel.querySelector('template');
    const current = panel.querySelector('[data-chart]');
    if (panel.hidden) current?.remove();
    else if (!current) {
      const chart = slot.content.firstElementChild.cloneNode(true);
      chart.dataset.chart = '';
      slot.after(chart);
    }
    buttons[index].setAttribute('aria-pressed', String(panel === article));
  }
}

for (const [index, button] of buttons.entries()) {
  button.addEventListener('click', () => show(articles[index]));
}
show(articles[0]);
choices.hidden = false;
