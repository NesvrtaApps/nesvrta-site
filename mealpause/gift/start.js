// Runs before the page is drawn. The page holds the text for a link that does not pass, for a browser without script;
// with script that text stays hidden while the link is checked, so it never flashes on a good one.
// Whatever goes wrong on the way, from a file that does not load to a browser that is too old, the text is shown again.
(function () {
  var root = document.documentElement;
  root.classList.add('is-checking');
  // another gift link opened in the same tab changes only the part after "#", and the page would stay as it is
  addEventListener('hashchange', function () { location.reload(); });
  Promise.all([import('./page.js'), new Promise(function (ready) { document.addEventListener('DOMContentLoaded', ready); })])
    .then(function (all) { return all[0].openGift(window); })
    .catch(function () {})
    .then(function () { root.classList.remove('is-checking'); });
})();
