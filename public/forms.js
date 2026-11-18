(() => {
  const publication = document.getElementById('publication-url');
  publication?.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.isComposing) return;
    event.preventDefault();
    publication.form.requestSubmit(document.querySelector('[formaction="/submit/from-url"]'));
  });

  if (publication) {
    const form = publication.form;
    const status = document.getElementById('extraction-status');
    function setExtracting(busy) {
      status.hidden = !busy;
      for (const control of form.elements) {
        if (control.matches('input:not([type="hidden"]), textarea')) control.readOnly = busy;
      }
    }
    form.addEventListener('submit', event => {
      if (!status.hidden) event.preventDefault();
      else if (event.submitter?.getAttribute('formaction') === '/submit/from-url') setExtracting(true);
    });
    window.addEventListener('pageshow', () => setExtracting(false));
  }

  for (const note of document.querySelectorAll('[data-revision-note]')) {
    const form = document.getElementById(note.dataset.revisionNote);
    form.addEventListener('input', () => {
      note.textContent = 'После изменения полей нажмите «Сохранить и перепроверить».';
    }, { once: true });
  }
})();
