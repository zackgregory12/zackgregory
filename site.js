/* Navigation drawer, copy-email helper, and Netlify Forms AJAX */
(() => {
  const toggle = document.querySelector('.menu-toggle');
  const nav = document.getElementById('site-nav');
  if (toggle && nav) {
    const close = () => {
      toggle.setAttribute('aria-expanded', 'false');
      nav.classList.remove('is-open');
      const icon = toggle.querySelector('span');
      if (icon) icon.textContent = '+';
    };
    toggle.addEventListener('click', () => {
      const open = toggle.getAttribute('aria-expanded') !== 'true';
      toggle.setAttribute('aria-expanded', String(open));
      nav.classList.toggle('is-open', open);
      const icon = toggle.querySelector('span');
      if (icon) icon.textContent = open ? '−' : '+';
    });
    nav.querySelectorAll('a').forEach(a => a.addEventListener('click', close));
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') {
        close();
        toggle.focus();
      }
    });
    window.matchMedia('(min-width: 741px)').addEventListener('change', e => {
      if (e.matches) close();
    });
  }

  document.querySelectorAll('[data-copy-email]').forEach(btn => {
    const email = btn.getAttribute('data-copy-email');
    const original = btn.textContent;
    let timer = null;
    btn.addEventListener('click', async () => {
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(email);
        } else {
          const ta = document.createElement('textarea');
          ta.value = email;
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.select();
          document.execCommand('copy');
          document.body.removeChild(ta);
        }
        btn.textContent = 'Copied ✓';
      } catch (_) {
        btn.textContent = email;
      }
      clearTimeout(timer);
      timer = setTimeout(() => { btn.textContent = original; }, 2200);
    });
  });

  document.querySelectorAll('form[data-netlify="true"]').forEach(form => {
    const status = form.querySelector('.form-status');
    const submitBtn = form.querySelector('button[type="submit"]');
    const originalLabel = submitBtn ? submitBtn.textContent : '';
    form.addEventListener('submit', async e => {
      e.preventDefault();
      if (!form.checkValidity()) {
        form.reportValidity();
        return;
      }
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Sending…';
      }
      if (status) {
        status.className = 'form-status';
        status.textContent = '';
      }
      const action = form.getAttribute('action') || window.location.pathname;
      const body = new URLSearchParams(new FormData(form)).toString();
      try {
        const res = await fetch(action, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body,
        });
        if (res.ok) {
          form.reset();
          if (status) {
            status.className = 'form-status is-success';
            status.textContent = 'Thanks — your message has been sent to Zack.';
          }
        } else if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
          if (status) {
            status.className = 'form-status is-success';
            status.textContent = 'Local preview mode: Netlify Forms will capture this submission once deployed to zackgregory.com.';
          }
        } else {
          throw new Error(`HTTP ${res.status}`);
        }
      } catch (_) {
        if (status) {
          status.className = 'form-status is-error';
          status.innerHTML = 'Could not send right now. Please email <a href="mailto:jonzgregory@gmail.com">jonzgregory@gmail.com</a> directly.';
        }
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = originalLabel;
        }
      }
    });
  });
})();
