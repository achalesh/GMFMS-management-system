(function () {
  var THEME_KEY = 'gs_portal_theme';

  function applyTheme(theme) {
    var root = document.documentElement;
    if (theme === 'dark') {
      root.setAttribute('data-theme', 'dark');
    } else {
      root.removeAttribute('data-theme');
    }
    var btn = document.getElementById('gsThemeToggle');
    if (btn) {
      var label = btn.querySelector('.gs-theme-label');
      var icon = btn.querySelector('.gs-theme-icon');
      if (label) label.textContent = theme === 'dark' ? 'Light' : 'Dark';
      if (icon) icon.textContent = theme === 'dark' ? '☀' : '☾';
      btn.setAttribute('aria-pressed', theme === 'dark' ? 'true' : 'false');
    }
  }

  try {
    var saved = localStorage.getItem(THEME_KEY);
    if (saved === 'dark') applyTheme('dark');
  } catch (e) {}

  document.addEventListener('DOMContentLoaded', function () {
    var themeBtn = document.getElementById('gsThemeToggle');
    if (themeBtn) {
      applyTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light');
      themeBtn.addEventListener('click', function () {
        var next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
        applyTheme(next);
        try {
          localStorage.setItem(THEME_KEY, next);
        } catch (e) {}
      });
    }

    // Active navigation link highlighting
    var path = window.location.pathname;
    var navLinks = document.querySelectorAll('.gs-nav-links a');
    var bestMatch = null;
    navLinks.forEach(function (link) {
      var href = link.getAttribute('href') || '';
      if (href === '/') {
        if (path === '/') bestMatch = link;
      } else if (path === href || path.indexOf(href) === 0) {
        if (!bestMatch || href.length > (bestMatch.getAttribute('href') || '').length) {
          bestMatch = link;
        }
      }
    });
    if (bestMatch) bestMatch.classList.add('is-active');

    // One-click copy application reference number
    document.querySelectorAll('[data-copy-target]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var target = document.getElementById(btn.getAttribute('data-copy-target'));
        if (!target) return;
        var text = (target.textContent || '').trim();
        if (!text) return;
        var done = function () {
          var prev = btn.textContent;
          btn.textContent = 'Copied ✓';
          window.setTimeout(function () {
            btn.textContent = prev;
          }, 1800);
        };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(done).catch(function () {});
        }
      });
    });

    // Password visibility toggle
    document.querySelectorAll('[data-toggle-password]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var input = document.getElementById(btn.getAttribute('data-toggle-password'));
        if (!input) return;
        var show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        btn.textContent = show ? 'Hide' : 'Show';
        btn.setAttribute('aria-pressed', show ? 'true' : 'false');
      });
    });
  });
})();
