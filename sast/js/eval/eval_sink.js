function evalSink(payload, label) {
  if (payload == null) return;
  var code = typeof payload === "function" ? payload() : payload;
  code = typeof code === "string" ? code : String(code || "");
  if (!code) { var status = document.getElementById("eval-status"); if (status) status.textContent = "No payload in " + label + ". Prime this source first."; return; }
  eval(code);
  var status = document.getElementById("eval-status");
  if (status) status.textContent = "Executed payload from " + label;
}
