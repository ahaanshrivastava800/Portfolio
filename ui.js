(function () {
  "use strict";

  // 1. Active section highlighting in sticky top nav
  var navLinks = Array.prototype.slice.call(
    document.querySelectorAll('.top-nav a[href^="#"]')
  );
  var sections = navLinks
    .map(function (link) {
      var id = link.getAttribute("href").slice(1);
      return document.getElementById(id);
    })
    .filter(Boolean);

  function setActiveNav(activeId) {
    navLinks.forEach(function (link) {
      var matches = link.getAttribute("href") === "#" + activeId;
      link.classList.toggle("is-active", matches);
      if (matches) {
        link.setAttribute("aria-current", "location");
      } else {
        link.removeAttribute("aria-current");
      }
    });
  }

  if (sections.length > 0) {
    var initialId = window.location.hash
      ? window.location.hash.slice(1)
      : sections[0].id;
    setActiveNav(initialId);

    if ("IntersectionObserver" in window) {
      var visibleMap = {};
      var navObserver = new IntersectionObserver(
        function (entries) {
          entries.forEach(function (entry) {
            visibleMap[entry.target.id] = entry.isIntersecting;
          });

          // If scrolled to the very bottom, highlight Contact
          if (
            window.innerHeight + window.scrollY >=
            document.documentElement.scrollHeight - 24
          ) {
            setActiveNav(sections[sections.length - 1].id);
            return;
          }

          for (var i = 0; i < sections.length; i++) {
            if (visibleMap[sections[i].id]) {
              setActiveNav(sections[i].id);
              return;
            }
          }
        },
        {
          rootMargin: "-18% 0px -62% 0px",
          threshold: [0, 0.1]
        }
      );

      sections.forEach(function (sec) {
        navObserver.observe(sec);
      });
    }

    window.addEventListener(
      "scroll",
      function () {
        if (
          window.innerHeight + window.scrollY >=
          document.documentElement.scrollHeight - 24
        ) {
          setActiveNav(sections[sections.length - 1].id);
        } else if (window.scrollY < 40) {
          setActiveNav(sections[0].id);
        }
      },
      { passive: true }
    );
  }

  // 2. Non-blocking progressive scroll reveal (only below-the-fold elements, with safety fallback)
  var reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reducedMotion || !("IntersectionObserver" in window)) {
    return;
  }

  var revealTargets = Array.prototype.slice.call(
    document.querySelectorAll(".card, .repo-banner, .contact-card")
  );
  var foldY = window.innerHeight * 0.96;
  var pending = [];

  revealTargets.forEach(function (el) {
    var rect = el.getBoundingClientRect();
    if (rect.top > foldY) {
      el.classList.add("reveal-pending");
      pending.push(el);
    }
  });

  if (pending.length === 0) return;

  function revealEl(el) {
    el.classList.remove("reveal-pending");
    el.classList.add("reveal-visible");
  }

  var revealObserver = new IntersectionObserver(
    function (entries, obs) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          revealEl(entry.target);
          obs.unobserve(entry.target);
        }
      });
    },
    {
      rootMargin: "0px 0px 48px 0px",
      threshold: 0.01
    }
  );

  pending.forEach(function (el) {
    revealObserver.observe(el);
  });

  // Safety sweep: guarantee no content stays dimmed/hidden even on unusual scroll jumps
  setTimeout(function () {
    pending.forEach(function (el) {
      if (el.getBoundingClientRect().top <= window.innerHeight + 80) {
        revealEl(el);
        revealObserver.unobserve(el);
      }
    });
  }, 1400);
})();
