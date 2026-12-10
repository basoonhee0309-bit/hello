/* A(보내는 사람) 화면 */
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var tok = new URLSearchParams(location.search).get("t") || "";
  var cid = localStorage.getItem("qr.cid"); if (!cid) { cid = QR.token(); localStorage.setItem("qr.cid", cid); }
  var items = [], seq = 0, sending = false, cancelled = false, gone = false, pollT;

  function view(v) { ["vLoading", "vError", "vMain"].forEach(function (x) { $(x).classList.toggle("hide", x !== v); }); }
  function fail(msg) { gone = true; clearInterval(pollT); abortAll(); $("errMsg").textContent = msg; view("vError"); }

  var savedName = localStorage.getItem("qr.name") || ""; $("nameInput").value = savedName;
  var style = localStorage.getItem("qr.style") === "2" ? "2" : "1";
  function paintStyle() { document.querySelectorAll("[data-style]").forEach(function (b) { b.classList.toggle("on", b.dataset.style === style); }); }
  document.querySelectorAll("[data-style]").forEach(function (b) { b.onclick = function () { style = b.dataset.style; localStorage.setItem("qr.style", style); paintStyle(); pushName(); }; });
  paintStyle();
  function pushName() { var v = $("nameInput").value.trim(); localStorage.setItem("qr.name", v); return QR.rpc("qr_set_name", { p_sender: tok, p_client: cid, p_name: style + "|" + v }).catch(function () {}); }
  $("nameInput").onchange = pushName;
  function showNum(r) {
    if (r && !r.name) { pushName(); } if (r && r.num) { $("myNum").innerHTML = "<span class='numlbl'>내 번호</span><span class='numbig'>" + r.num + "번</span><span class='numhint'>받는 분께 이 번호를 알려주세요 💗</span>"; $("myNum").classList.remove("hide"); } }

  if (!/^[0-9a-f]{32,64}$/.test(tok)) fail("잘못된 링크예요. 받는 사람에게 새 QR을 요청해 주세요.");
  else QR.rpc("qr_info", { p_sender: tok, p_client: cid }).then(function (r) {
    view("vMain"); render(); showNum(r);
    pollT = setInterval(function () { QR.rpc("qr_info", { p_sender: tok, p_client: cid }).then(showNum, function (e) { if (e.code !== "NET") fail(e.code === "QR_GONE" ? "받는 사람이 세션을 닫았거나 시간이 끝났어요. 새 QR을 요청해 주세요." : e.message); }); }, 8000);
  }).catch(function (e) { fail(e.message); });

  $("fileInput").onchange = function (e) {
    Array.prototype.forEach.call(e.target.files, function (f) {
      var it = { id: ++seq, file: f, url: URL.createObjectURL(f), state: "ready", pct: 0, reason: "" };
      if (!QR.isImage(f)) { it.state = "rejected"; it.reason = "사진 파일이 아니에요"; }
      else if (f.size > QR.MAX_FILE) { it.state = "rejected"; it.reason = "15MB를 넘어요"; }
      else if (f.size < 1) { it.state = "rejected"; it.reason = "빈 파일이에요"; }
      items.push(it);
    });
    e.target.value = ""; $("sendMsg").textContent = ""; render();
  };
  $("clearBtn").onclick = function () { if (sending) return; items.forEach(function (i) { URL.revokeObjectURL(i.url); }); items = []; render(); };
  $("grid").onclick = function (e) {
    var b = e.target.closest("button"); if (!b || sending) return;
    var it = items.filter(function (i) { return i.id == b.dataset.rm; })[0]; if (!it) return;
    URL.revokeObjectURL(it.url); items.splice(items.indexOf(it), 1); render();
  };

  var LABEL = { ready: "", rejected: "", uploading: "", done: "✅ 전송 완료", failed: "" };
  function render() {
    $("count").textContent = items.length + "장"; $("empty").classList.toggle("hide", items.length > 0);
    $("grid").innerHTML = items.map(function (i) {
      var meta = i.state === "rejected" ? '<span class="bad">' + QR.esc(i.reason) + " · 제외하세요</span>" : i.state === "failed" ? '<span class="bad">' + QR.esc(i.reason || "전송 실패") + "</span>" : i.state === "uploading" ? "보내는 중 " + Math.round(i.pct * 100) + "%" : LABEL[i.state] || QR.size(i.file.size);
      return '<div class="ph"><div class="img" style="background-image:url(\'' + i.url + '\')">' + "</div>" +
        '<div class="nm" title="' + QR.esc(i.file.name) + '">' + QR.esc(i.file.name) + '</div><div class="meta">' + meta + "</div>" +
        (i.state === "uploading" ? '<div class="bar"><i style="width:' + Math.round(i.pct * 100) + '%"></i></div>' : "") +
        (sending || i.state === "done" ? "" : '<div class="acts"><button class="btn warn" data-rm="' + i.id + '">빼기</button></div>') + "</div>";
    }).join("");
    var todo = items.filter(function (i) { return i.state === "ready" || i.state === "failed"; }).length;
    $("sendBtn").disabled = sending; $("sendBtn").textContent = sending ? "보내는 중…" : items.some(function (i) { return i.state === "failed"; }) ? "💌 실패한 사진 다시 보내기" : "💌 " + (todo ? todo + "장 " : "") + "보내기";
    $("cancelBtn").classList.toggle("hide", !sending); $("pickTxt").textContent = items.length ? "사진 더 추가하기" : "눌러서 사진 선택하기";
  }

  function b64(blob) {
    return new Promise(function (ok, no) { var r = new FileReader(); r.onload = function () { ok(String(r.result).split(",")[1]); }; r.onerror = no; r.readAsDataURL(blob); });
  }
  function put(it, idx, data, tries) {
    return QR.rpc("qr_put_chunk", { p_sender: tok, p_client: cid, p_file: it.fid, p_idx: idx, p_data: data }, it.ctl.signal).catch(function (e) {
      if (e.name === "AbortError" || e.code !== "NET" || tries <= 0) throw e;
      return new Promise(function (r) { setTimeout(r, 1000); }).then(function () { return put(it, idx, data, tries - 1); });
    });
  }
  function abortAll() { items.forEach(function (i) { if (i.ctl) i.ctl.abort(); }); }

  function sendOne(it) {
    it.state = "uploading"; it.pct = 0; it.reason = ""; it.ctl = new AbortController(); render();
    var n = Math.ceil(it.file.size / QR.CHUNK), i = 0;
    return QR.rpc("qr_start_file", { p_sender: tok, p_client: cid, p_name: it.file.name, p_mime: it.file.type || "", p_size: it.file.size, p_chunks: n }, it.ctl.signal).then(function (fid) {
      it.fid = fid;
      var step = function () {
        if (i >= n) return QR.rpc("qr_finish_file", { p_sender: tok, p_client: cid, p_file: fid, p_ok: true }).then(function (s) { if (s !== "uploaded") throw new Error("전송이 완전하지 않아요"); });
        return b64(it.file.slice(i * QR.CHUNK, (i + 1) * QR.CHUNK)).then(function (d) { return put(it, i, d, 2); }).then(function () { i++; it.pct = i / n; render(); return step(); });
      };
      return step();
    }).then(function () { it.state = "done"; it.pct = 1; }).catch(function (e) {
      it.state = "failed"; it.reason = e.name === "AbortError" ? "취소했어요" : e.message;
      if (e.code === "QR_GONE" || e.code === "QR_NOTFOUND" || e.code === "QR_TAKEN") return fail(e.code === "QR_GONE" ? "받는 사람이 세션을 닫았거나 시간이 끝났어요. 새 QR을 요청해 주세요." : e.message);
      if (it.fid) QR.rpc("qr_finish_file", { p_sender: tok, p_client: cid, p_file: it.fid, p_ok: false }).catch(function () {});
      it.fid = null;
    }).then(function () { it.ctl = null; render(); });
  }

  $("sendBtn").onclick = function () {
    if (sending || gone) return;
    var todo = items.filter(function (i) { return i.state === "ready" || i.state === "failed"; });
    if (!items.length || (!todo.length && !items.some(function (i) { return i.state === "rejected"; }))) { $("sendMsg").textContent = "사진을 먼저 선택해 주세요 🌸"; return; }
    if (!todo.length) { $("sendMsg").textContent = "보낼 수 있는 사진이 없어요. 제외 표시된 사진을 빼 주세요."; return; }
    $("sendMsg").textContent = ""; sending = true; cancelled = false; render();
    pushName().then(function () { runQueue(todo); });
  };
  function runQueue(todo) {
    var q = todo.slice(), worker = function () {
      if (!q.length || cancelled || gone) return Promise.resolve();
      return sendOne(q.shift()).then(worker);
    };
    Promise.all([worker(), worker()]).then(function () {
      sending = false; render(); if (gone) return;
      var bad = items.filter(function (i) { return i.state === "failed"; }).length, ok = items.filter(function (i) { return i.state === "done"; }).length;
      $("sendMsg").textContent = bad ? ok + "장 보냈고 " + bad + "장은 실패했어요. 다시 시도할 수 있어요." : "🎉 " + ok + "장을 모두 보냈어요!";
    });
 }
  $("cancelBtn").onclick = function () { cancelled = true; abortAll(); };
})();
