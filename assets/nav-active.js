// Nav Active Link - Highlights the current section in navigation
// Works on all page types by checking the URL path.

(function() {
  'use strict';

  function init() {
    var path = window.location.pathname;

    document.querySelectorAll('nav .nav-links').forEach(function(navLinks) {
      var writingLink = navLinks.querySelector('a[href="/posts/"]');
      if (writingLink) writingLink.remove();
      var seriesLink = navLinks.querySelector('a[href="/series/"]');
      if (seriesLink && !navLinks.querySelector('a[href="/talks/"]')) {
        var link = document.createElement('a');
        link.href = '/talks/';
        link.textContent = 'Presentations';
        link.style.cssText = seriesLink.style.cssText;
        seriesLink.insertAdjacentElement('afterend', link);
      }
      if (seriesLink && !navLinks.querySelector('a[href="/data-stories/"]')) {
        var ds = document.createElement('a');
        ds.href = '/data-stories/';
        ds.textContent = 'Data Stories';
        ds.style.cssText = seriesLink.style.cssText;
        seriesLink.insertAdjacentElement('afterend', ds);
      }
      navLinks.style.flexWrap = 'wrap';
      var nav = navLinks.closest('nav');
      nav.style.flexWrap = 'wrap';
      nav.style.gap = '1rem';
    });

    // Determine which nav link to highlight
    var activeHref = null;
    if (path.indexOf('/series/') === 0) {
      activeHref = '/series/';
    } else if (path.indexOf('/data-stories/') === 0) {
      activeHref = '/data-stories/';
    } else if (path.indexOf('/talks/') === 0) {
      activeHref = '/talks/';
    } else if (path.indexOf('/about/') === 0) {
      activeHref = '/about/';
    } else if (path.indexOf('/contact/') === 0) {
      activeHref = '/contact/';
    }

    if (activeHref) {
      var links = document.querySelectorAll('nav a, .nav-links a, .nav-right a');
      links.forEach(function(link) {
        var href = link.getAttribute('href');
        if (href === activeHref) {
          link.style.color = 'var(--text, #111827)';
          link.style.fontWeight = '600';
          link.setAttribute('aria-current', 'page');
        }
      });
    }

    document.querySelectorAll('nav.site-nav').forEach(mobileMenu);
  }

  // Below 640px the text links move into a drop-down opened by a menu button,
  // so the header stays one row: name on the left, search, theme and menu on the right.
  var CSS = [
    '.nav-menu-btn,.nav-drawer{display:none}',
    '@media (max-width:640px){',
    'nav.site-nav.has-menu{flex-wrap:nowrap!important;gap:.5rem!important}',
    'nav.site-nav.has-menu .nav-links{flex-wrap:nowrap!important;gap:.25rem!important}',
    'nav.site-nav.has-menu .nav-links>a{display:none!important}',
    '.nav-menu-btn{display:inline-flex;align-items:center;justify-content:center;width:40px;height:40px;margin-right:-8px;background:none;border:0;border-radius:8px;cursor:pointer;color:var(--text-secondary,#6b7280)}',
    '.nav-menu-btn:hover,.nav-menu-btn[aria-expanded="true"]{color:var(--text,#111827)}',
    '.nav-menu-btn .i-close{display:none}',
    '.nav-menu-btn[aria-expanded="true"] .i-open{display:none}',
    '.nav-menu-btn[aria-expanded="true"] .i-close{display:block}',
    '.nav-drawer.open{display:flex;flex-direction:column;margin-top:.75rem;border-top:1px solid var(--border,#e5e7eb)}',
    '.nav-drawer a{display:block;padding:.8rem .25rem;border-bottom:1px solid var(--border,#e5e7eb);color:var(--text-secondary,#6b7280)!important;font:500 1rem/1.3 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;text-decoration:none}',
    '.nav-drawer a:last-child{border-bottom:0}',
    '.nav-drawer a[aria-current="page"]{color:var(--text,#111827)!important;font-weight:600}',
    '}'
  ].join('');

  function mobileMenu(nav, i) {
    var navLinks = nav.querySelector('.nav-links');
    if (!navLinks || nav.classList.contains('has-menu')) return;
    var anchors = Array.prototype.filter.call(navLinks.children, function(el) { return el.tagName === 'A'; });
    if (!anchors.length) return;

    if (!document.getElementById('nav-menu-css')) {
      var style = document.createElement('style');
      style.id = 'nav-menu-css';
      style.textContent = CSS;
      document.head.appendChild(style);
    }

    var drawer = document.createElement('div');
    drawer.className = 'nav-drawer';
    drawer.id = 'nav-drawer-' + i;
    anchors.forEach(function(a) {
      var c = document.createElement('a');
      c.href = a.getAttribute('href');
      c.textContent = a.textContent;
      if (a.getAttribute('aria-current')) c.setAttribute('aria-current', 'page');
      drawer.appendChild(c);
    });

    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'nav-menu-btn';
    btn.setAttribute('aria-label', 'Menu');
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-controls', drawer.id);
    btn.innerHTML = '<svg class="i-open" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>' +
      '<svg class="i-close" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
    navLinks.appendChild(btn);
    nav.insertAdjacentElement('afterend', drawer);
    nav.classList.add('has-menu');

    function setOpen(open) {
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      drawer.classList.toggle('open', open);
    }
    btn.addEventListener('click', function(e) {
      e.stopPropagation();
      setOpen(!drawer.classList.contains('open'));
    });
    drawer.addEventListener('click', function(e) { if (e.target.tagName === 'A') setOpen(false); });
    document.addEventListener('click', function(e) {
      if (drawer.classList.contains('open') && !drawer.contains(e.target)) setOpen(false);
    });
    document.addEventListener('keydown', function(e) {
      if (e.key === 'Escape' && drawer.classList.contains('open')) { setOpen(false); btn.focus(); }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else { init(); }
})();
