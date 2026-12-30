(function () {
  var THEME_KEY = 'gs_portal_theme';
  var LANG_KEY = 'gs_portal_lang';
  var savedBiNodes = null;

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

  function collectBilingualTextNodes() {
    if (savedBiNodes) return savedBiNodes;
    savedBiNodes = [];
    var scope = document.getElementById('main-content');
    if (!scope) return savedBiNodes;
    var walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT, {
      acceptNode: function (node) {
        if (!node.nodeValue || node.nodeValue.indexOf(' / ') === -1) return NodeFilter.FILTER_REJECT;
        var parent = node.parentElement;
        if (!parent) return NodeFilter.FILTER_REJECT;
        var tag = parent.tagName;
        if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'TEXTAREA' || tag === 'INPUT') return NodeFilter.FILTER_REJECT;
        // Only split strings where the right side contains Malayalam characters
        if (!/[\u0D00-\u0D7F]/.test(node.nodeValue)) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    var n;
    while ((n = walker.nextNode())) {
      var raw = n.nodeValue;
      var parts = raw.split(' / ');
      if (parts.length === 2) {
        savedBiNodes.push({ node: n, both: raw, en: parts[0], ml: parts[1] });
      }
    }
    return savedBiNodes;
  }

  function applyLang(mode) {
    var allowed = mode === 'en' || mode === 'ml' ? mode : 'both';
    document.documentElement.setAttribute('data-lang', allowed);
    document.querySelectorAll('[data-lang-choice]').forEach(function (btn) {
      var active = btn.getAttribute('data-lang-choice') === allowed;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    var nodes = collectBilingualTextNodes();
    nodes.forEach(function (entry) {
      var lead = entry.both.match(/^\s*/)[0];
      var trail = entry.both.match(/\s*$/)[0];
      if (allowed === 'en') {
        entry.node.nodeValue = lead + entry.en.trim() + trail;
      } else if (allowed === 'ml') {
        entry.node.nodeValue = lead + entry.ml.trim() + trail;
      } else {
        entry.node.nodeValue = entry.both;
      }
    });
  }

  try {
    var savedTheme = localStorage.getItem(THEME_KEY);
    if (savedTheme === 'dark') applyTheme('dark');
  } catch (e) {}

  document.addEventListener('DOMContentLoaded', function () {
    var themeBtn = document.getElementById('gsThemeToggle');
    if (themeBtn) {
      applyTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light');
      themeBtn.addEventListener('click', function () {
        var next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
        applyTheme(next);
        try { localStorage.setItem(THEME_KEY, next); } catch (e) {}
      });
    }

    // Language display switcher (Both / EN / ML)
    var langButtons = document.querySelectorAll('[data-lang-choice]');
    if (langButtons.length) {
      var initialLang = 'both';
      try { initialLang = localStorage.getItem(LANG_KEY) || 'both'; } catch (e) {}
      applyLang(initialLang);
      langButtons.forEach(function (btn) {
        btn.addEventListener('click', function () {
          var next = btn.getAttribute('data-lang-choice');
          applyLang(next);
          try { localStorage.setItem(LANG_KEY, next); } catch (e) {}
        });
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
        var text = (typeof target.value === 'string' ? target.value : target.textContent || '').trim();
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
