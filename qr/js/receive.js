/* B(받는 사람) 화면 */
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var K = { rt: "qr.rt", st: "qr.st", adm: "qr.admin" };
  var admin = localStorage.getItem(K.adm) === "1";
  var store = admin ? localStorage : sessionStorage;
  var rt = store.getItem(K.rt), st = store.getItem(K.st);
  var pollT = null, tickT = null, files = {}, busy = false, queue = [], loading = false, lastStatus = "";

  function show(v) { ["vStart", "vSession", "vEnd"].forEach(function (x) { $(x).classList.toggle("hide", x !== v); }); }
  function stopAll() { clearInterval(pollT); clearInterval(tickT); pollT = tickT = null; }
  function clearFiles() { Object.keys(files).forEach(function (k) { if (files[k].url) URL.revokeObjectURL(files[k].url); }); files = {}; queue = []; $("grid").innerHTML = ""; }
  function end(title, msg) {
    stopAll(); clearFiles(); [sessionStorage, localStorage].forEach(function (x) { x.removeItem(K.rt); x.removeItem(K.st); }); localStorage.removeItem(K.adm); admin = false; store = sessionStorage; rt = st = null;
    $("endTitle").textContent = title; $("endMsg").textContent = msg; show("vEnd");
  }

  function link() { return new URL("send.html?t=" + st, location.href).href; }
  function drawQR() {
    var q = qrcode(0, "M"); q.addData(link()); q.make();
    $("qrBox").innerHTML = q.createImgTag(6, 0); $("linkInput").value = link();
  }

  function begin() {
    show("vSession"); $("closeBtn").textContent = admin ? "사진 모두 삭제" : "세션 종료"; $("logoutBtn").classList.toggle("hide", !admin);
    if (admin) $("closeBtn").classList.add("hide"); drawQR(); render({ status: "waiting", files: [] });
    stopAll(); poll(); pollT = setInterval(poll, 2000);
  }

  $("startBtn").onclick = function () {
    var b = $("startBtn"); b.disabled = true; $("startErr").textContent = "";
    rt = QR.token(); st = QR.token();
    QR.rpc("qr_create", { p_receiver: rt, p_sender: st }).then(function (r) {
      sessionStorage.setItem(K.rt, rt); sessionStorage.setItem(K.st, st); clearFiles(); begin();
    }).catch(function (e) { rt = st = null; $("startErr").textContent = e.message; }).then(function () { b.disabled = false; });
  };
  $("adminBtn").onclick = function () {
    var b = $("adminBtn"); b.disabled = true; $("adminErr").textContent = "";
    QR.rpc("qr_admin_login", { p_pw: $("adminPw").value }).then(function (r) {
      if (!r.ok) { $("adminErr").textContent = "비밀번호가 맞지 않아요."; return; }
      sessionStorage.removeItem(K.rt); sessionStorage.removeItem(K.st);
      rt = r.rt; st = r.st; admin = true; store = localStorage;
      localStorage.setItem(K.adm, "1"); localStorage.setItem(K.rt, rt); localStorage.setItem(K.st, st);
      $("adminPw").value = ""; clearFiles(); begin();
    }).catch(function (e) { $("adminErr").textContent = e.message; }).then(function () { b.disabled = false; });
  };
  $("adminPw").onkeydown = function (e) { if (e.key === "Enter") $("adminBtn").click(); };
  $("logoutBtn").onclick = function () { stopAll(); clearFiles(); [sessionStorage, localStorage].forEach(function (x) { x.removeItem(K.rt); x.removeItem(K.st); }); localStorage.removeItem(K.adm); admin = false; store = sessionStorage; rt = st = null; show("vStart"); };
  $("againBtn").onclick = function () { show("vStart"); };
  $("copyBtn").onclick = function () {
    var done = function () { $("copyBtn").textContent = "복사됨 ✓"; setTimeout(function () { $("copyBtn").textContent = "링크 복사"; }, 1500); };
    if (navigator.clipboard) navigator.clipboard.writeText(link()).then(done, function () { $("linkInput").select(); });
    else { $("linkInput").select(); document.execCommand("copy"); done(); }
  };
  $("closeBtn").onclick = function () {
    if (!confirm("세션을 끝낼까요? 받은 사진도 모두 지워져요. 먼저 다운로드해 주세요.")) return;
    var t = rt; stopAll();
    QR.rpc("qr_close", { p_receiver: t }).catch(function () {}).then(function () { end("세션을 종료했어요", "QR로는 더 이상 사진을 받을 수 없어요. 받은 사진은 지워졌어요."); });
  };

  function poll() {
    if (busy || !rt) return; busy = true;
    QR.rpc("qr_list", { p_receiver: rt }).then(function (d) {
      busy = false; if (!rt) return;
      if (d.status === "gone") return end("세션이 끝났어요", "이 QR은 종료되었거나 만료되었어요. 새 QR을 만들어 주세요.");
      render(d); fetchNew(d.files);
    }).catch(function (e) {
      busy = false; if (e.code === "QR_NOTFOUND") end("세션을 찾을 수 없어요", "새 QR을 만들어 주세요.");
    });
  }

  var STEPS = [["waiting", "기다리는 중"], ["connected", "A 연결됨"], ["uploading", "전송 중"], ["done", "전송 완료"]];
  function render(d) {
    var idx = STEPS.map(function (s) { return s[0]; }).indexOf(d.status);
    $("steps").innerHTML = STEPS.map(function (s, i) { return '<span class="pill' + (i === idx ? " on" : "") + '">' + s[1] + "</span>"; }).join("");
    var list = d.files || [], seen = {};
    list.forEach(function (f) {
      seen[f.id] = 1;
      var o = files[f.id] || (files[f.id] = { meta: f, blob: null, url: null, pct: 0 });
      o.meta = f; draw(o);
    });
    Object.keys(files).forEach(function (k) { if (!seen[k]) { if (files[k].url) URL.revokeObjectURL(files[k].url); var el = $("f" + k); if (el) el.remove(); delete files[k]; } });
    var n = list.filter(function (f) { return f.status === "uploaded"; }).length;
    $("count").textContent = n + "장"; $("empty").classList.toggle("hide", list.length > 0);
    $("zipBtn").disabled = !Object.keys(files).some(function (k) { return files[k].blob; });
    $("delAllBtn").disabled = list.length === 0;
  }

  function parseWho(w) { var m = /^([12])\|(.*)$/.exec(w || ""); return m ? { s: m[1], n: m[2] } : { s: "", n: w || "" }; }
  function label(f) { var w = parseWho(f.who), st = w.s === "1" ? "캐릭터" : w.s === "2" ? "실사화" : "", base = w.n ? (f.num ? f.num + "번 " : "") + w.n : f.num ? f.num + "번" : f.name; return st ? base + " [" + st + "]" : base; }
  function dlName(f) { var e = /\.[^.\/\\]+$/.exec(f.name); return label(f).replace(/[\/\\:*?"<>|]/g, "_") + (e ? e[0] : ""); }
  function draw(o) {
    var f = o.meta, el = $("f" + f.id);
    if (!el) { el = document.createElement("div"); el.className = "ph"; el.id = "f" + f.id; $("grid").appendChild(el); }
    var st2 = f.status === "failed" ? '<span class="bad">전송 실패</span>' : o.blob ? QR.size(f.size) : f.status === "pending" ? "도착 중… " + Math.round(f.got * 100 / f.chunks) + "%" : "받아오는 중… " + Math.round(o.pct * 100) + "%";
    var thumb = o.url ? 'style="background-image:url(\'' + o.url + '\')"' : "";
    el.innerHTML = '<div class="img" ' + thumb + ">" + (o.url ? "" : f.status === "failed" ? "💔" : "🌸") + '</div><div class="nm" title="' + QR.esc(label(f)) + '">' + QR.esc(label(f)) + '</div><div class="meta">' + st2 + "</div>" +
      (o.blob || f.status === "failed" ? '<div class="acts">' + (o.blob ? '<button class="btn" data-dl="' + f.id + '">저장</button>' : "") + '<button class="btn warn" data-del="' + f.id + '">삭제</button></div>' : "");
  }

  function fetchNew(list) {
    list.forEach(function (f) { var o = files[f.id]; if (f.status === "uploaded" && o && !o.blob && !o.queued) { o.queued = true; queue.push(o); } });
    next();
  }
  function next() {
    if (loading || !queue.length) return; loading = true;
    var o = queue.shift(), f = o.meta, parts = [], i = 0;
    var step = function () {
      if (!files[f.id]) { loading = false; return next(); }
      if (i >= f.chunks) {
        o.blob = new Blob(parts, { type: f.mime || "application/octet-stream" }); o.url = URL.createObjectURL(o.blob); draw(o);
        $("zipBtn").disabled = false; loading = false; return next();
      }
      QR.rpc("qr_get_chunk", { p_receiver: rt, p_file: f.id, p_idx: i }).then(function (b64) {
        var bin = atob(b64), u = new Uint8Array(bin.length); for (var k = 0; k < bin.length; k++) u[k] = bin.charCodeAt(k);
        parts.push(u); i++; o.pct = i / f.chunks; draw(o); step();
      }).catch(function (e) {
        loading = false; if (!rt) return;
        if (e.code === "NET") { o.queued = false; setTimeout(function () { fetchNew([f]); }, 3000); }
      });
    };
    step();
  }

  function save(blob, name) {
    var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
  }
  $("grid").onclick = function (e) {
    var b = e.target.closest("button"); if (!b) return;
    if (b.dataset.dl) { var o = files[b.dataset.dl]; if (o && o.blob) save(o.blob, dlName(o.meta)); }
    else if (b.dataset.del) {
      var id = b.dataset.del; if (!confirm("이 사진을 삭제할까요?")) return;
      QR.rpc("qr_delete_file", { p_receiver: rt, p_file: id }).then(function () { poll(); }, function (er) { alert(er.message); });
    }
  };
  $("delAllBtn").onclick = function () {
    if (!confirm("받은 사진을 모두 삭제할까요?")) return;
    QR.rpc("qr_delete_all", { p_receiver: rt }).then(function () { poll(); }, function (er) { alert(er.message); });
  };

  /* 전체 다운로드: 압축 없이 묶기만 하는 ZIP (사진 원본 그대로) */
  var CRC = (function () { var t = []; for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(u) { var c = 0xFFFFFFFF; for (var i = 0; i < u.length; i++) c = CRC[(c ^ u[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  function zip(items) {
    var enc = new TextEncoder(), out = [], cen = [], off = 0, now = new Date();
    var dt = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate(), tm = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
    items.forEach(function (it) {
      var nm = enc.encode(it.name), crc = crc32(it.data), h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
      h.setUint16(10, tm, true); h.setUint16(12, dt, true); h.setUint32(14, crc, true); h.setUint32(18, it.data.length, true); h.setUint32(22, it.data.length, true); h.setUint16(26, nm.length, true);
      out.push(h.buffer, nm, it.data);
      var c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true);
      c.setUint16(12, tm, true); c.setUint16(14, dt, true); c.setUint32(16, crc, true); c.setUint32(20, it.data.length, true); c.setUint32(24, it.data.length, true); c.setUint16(28, nm.length, true); c.setUint32(42, off, true);
      cen.push(c.buffer, nm); off += 30 + nm.length + it.data.length;
    });
    var cs = cen.reduce(function (a, p) { return a + (p.byteLength || p.length); }, 0), e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, items.length, true); e.setUint16(10, items.length, true); e.setUint32(12, cs, true); e.setUint32(16, off, true);
    return new Blob(out.concat(cen, [e.buffer]), { type: "application/zip" });
  }
  $("zipBtn").onclick = function () {
    var ready = Object.keys(files).map(function (k) { return files[k]; }).filter(function (o) { return o.blob; });
    if (!ready.length) return;
    if (ready.length === 1) return save(ready[0].blob, dlName(ready[0].meta));
    var b = $("zipBtn"); b.disabled = true; var used = {};
    Promise.all(ready.map(function (o) {
      return o.blob.arrayBuffer().then(function (ab) {
        var nm = dlName(o.meta), m = /^(.*?)(\.[^.]*)?$/.exec(nm), n = used[nm] = (used[nm] || 0) + 1;
        return { name: n > 1 ? m[1] + " (" + n + ")" + (m[2] || "") : nm, data: new Uint8Array(ab) };
      });
    })).then(function (items) { save(zip(items), "photos.zip"); }).catch(function () { alert("묶는 중 문제가 생겼어요. 사진을 하나씩 저장해 주세요."); }).then(function () { b.disabled = false; });
  };

  if (rt && st) {
    QR.rpc("qr_list", { p_receiver: rt }).then(function (d) {
      if (d.status === "gone") return end("세션이 끝났어요", "이 QR은 종료되었거나 만료되었어요. 새 QR을 만들어 주세요.");
      begin();
    }).catch(function () { rt = st = null; sessionStorage.clear(); show("vStart"); });
  } else show("vStart");
})();
