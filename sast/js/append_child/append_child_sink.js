function appendChildSink(payload, targetId) {
  var target = (targetId && document.getElementById(targetId)) || document.body;
  var range = document.createRange();
  var fragment = range.createContextualFragment(payload);
  target.appendChild(fragment);
}

var appendChildUtils = {
  appendChildSink: appendChildSink,
  clear: function (targetId) { var target = document.getElementById(targetId); if (target) target.replaceChildren(); }
};
