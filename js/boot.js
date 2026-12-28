// If part of the app fails to download, say so instead of leaving buttons that do nothing.
// The page's load event waits for the app's code, so by then it has either run or failed.
addEventListener('load', function () {
  setTimeout(function () {
    if (!document.body.dataset.ready) document.getElementById('loadProblem').hidden = false;
  }, 500);
});
