// Runs before the page is drawn, as the gift page's start.js does: the text for a link that does not pass stays hidden while
// the link is checked, and is shown again whatever goes wrong on the way.
(function () {
  var root = document.documentElement;
  root.classList.add('is-checking');
  addEventListener('hashchange', function () { location.reload(); });
  Promise.all([import('./send.js'), new Promise(function (ready) { document.addEventListener('DOMContentLoaded', ready); })])
    .then(function (all) { return all[0].prepare(window); })
    .catch(function () {})
    .then(function () { root.classList.remove('is-checking'); });
})();
