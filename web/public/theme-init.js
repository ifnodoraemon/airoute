(function () {
  try {
    var stored = localStorage.getItem('airoute_theme');
    var isDark = stored === 'dark' || (!stored && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    var root = document.documentElement;
    root.classList.toggle('dark', isDark);
    root.classList.toggle('light', !isDark);
    var lang = localStorage.getItem('airoute_lang');
    if (lang === 'en') root.lang = 'en';
  } catch (e) {
    // Ignore storage access errors in restricted browsing modes.
  }
})();
