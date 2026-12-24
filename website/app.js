(function () {
  "use strict";

  var cfg = window.QUICKRECHARGE_CONFIG || {};
  var doc = document;

  /* Sticky header state */
  var header = doc.getElementById("site-header");
  function onScroll() {
    if (header) header.classList.toggle("is-scrolled", window.scrollY > 12);
  }
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  /* Mobile navigation */
  var toggle = doc.getElementById("nav-toggle");
  var nav = doc.getElementById("site-nav");
  if (toggle && nav) {
    function closeNav() {
      nav.classList.remove("open");
      toggle.setAttribute("aria-expanded", "false");
      toggle.setAttribute("aria-label", "Open menu");
    }
    toggle.addEventListener("click", function () {
      var open = nav.classList.toggle("open");
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
      toggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    });
    nav.querySelectorAll("a").forEach(function (link) {
      link.addEventListener("click", closeNav);
    });
    doc.addEventListener("keydown", function (event) {
      if (event.key === "Escape") closeNav();
    });
  }

  /* Play Store call-to-action.
     With no configured URL the static HTML keeps the honest pre-launch pill.
     Once a real Play listing URL is set in config.js, every [data-play-cta]
     becomes a real link and the MobileApplication JSON-LD is added. */
  var playUrl = typeof cfg.playStoreUrl === "string" ? cfg.playStoreUrl.trim() : "";
  if (/^https:\/\/play\.google\.com\//.test(playUrl)) {
    var playIcon =
      '<span class="store-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M7 5.5v13l11-6.5-11-6.5Z"/></svg></span>';
    doc.querySelectorAll("[data-play-cta]").forEach(function (el) {
      var link = doc.createElement("a");
      link.className = el.className + " store-live";
      link.href = playUrl;
      link.target = "_blank";
      link.rel = "noopener";
      link.setAttribute("data-play-cta", "");
      link.innerHTML =
        playIcon +
        '<span class="store-text"><small>Get it on</small><strong>Google Play</strong></span>';
      el.replaceWith(link);
    });

    var jsonLd = {
      "@context": "https://schema.org",
      "@type": "MobileApplication",
      name: cfg.appName || "QuickRecharge",
      operatingSystem: "Android 8.0+",
      applicationCategory: "UtilitiesApplication",
      installUrl: playUrl,
      description:
        "Power Mode makes your Android battery last longer. Safe mode needs no accessibility; optional strict blocking prompts for apps unused for 30 minutes."
    };
    var script = doc.createElement("script");
    script.type = "application/ld+json";
    script.textContent = JSON.stringify(jsonLd);
    doc.head.appendChild(script);
  }

  /* Current year in footer */
  var yearEl = doc.getElementById("year");
  if (yearEl) yearEl.textContent = String(new Date().getFullYear());

  /* Reveal on scroll (content is visible without JS / with reduced motion) */
  var reveals = doc.querySelectorAll(".reveal");
  var reduceMotion =
    window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if ("IntersectionObserver" in window && !reduceMotion && reveals.length) {
    try {
      var observer = new IntersectionObserver(
        function (entries) {
          entries.forEach(function (entry) {
            if (entry.isIntersecting) {
              entry.target.classList.add("is-visible");
              observer.unobserve(entry.target);
            }
          });
        },
        { rootMargin: "0px 0px -6% 0px", threshold: 0.06 }
      );
      reveals.forEach(function (el) {
        observer.observe(el);
      });
      /* Only hide content once the observer is live, so an earlier script
         error or a missing observer can never leave sections invisible. */
      doc.documentElement.classList.add("js");
    } catch (err) {
      reveals.forEach(function (el) {
        el.classList.add("is-visible");
      });
    }
  } else {
    reveals.forEach(function (el) {
      el.classList.add("is-visible");
    });
  }
})();
