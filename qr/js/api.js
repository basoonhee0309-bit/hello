/* 공용: Supabase RPC 호출, 오류 문구, 유틸 */
(function () {
  var C = window.QR_CONFIG;
  var MSG = {
    QR_NOTFOUND: "잘못된 링크예요. 받는 사람에게 새 QR을 요청해 주세요.",
    QR_GONE: "이 QR은 만료되었거나 종료되었어요. 새 QR을 요청해 주세요.",
    QR_TAKEN: "이미 다른 기기가 이 QR로 연결했어요. 새 QR을 요청해 주세요.",
    QR_TOOBIG: "사진 한 장은 15MB까지 보낼 수 있어요.",
    QR_TYPE: "사진 파일만 보낼 수 있어요.",
    QR_LIMIT: "받는 쪽 저장 공간이 가득 찼어요. 받는 분께 사진을 정리해 달라고 알려주세요.",
    QR_BUSY: "지금 이용자가 많아요. 잠시 후 다시 시도해 주세요.",
    QR_LOCKED: "비밀번호를 여러 번 틀렸어요. 5분 뒤에 다시 시도해 주세요.",
    QR_NOADMIN: "관리자가 아직 설정되지 않았어요.",
    QR_BAD: "요청이 올바르지 않아요. 다시 시도해 주세요."
  };
  function code(m) { var x = /QR_[A-Z]+/.exec(m || ""); return x ? x[0] : ""; }
  window.QR = {
    rpc: function (name, args, signal) {
      return fetch(C.SUPABASE_URL + "/rest/v1/rpc/" + name, {
        method: "POST", signal: signal,
        headers: { "Content-Type": "application/json", apikey: C.SUPABASE_ANON_KEY, Authorization: "Bearer " + C.SUPABASE_ANON_KEY },
        body: JSON.stringify(args || {})
      }).then(function (r) {
        return r.text().then(function (t) {
          var j = null; try { j = JSON.parse(t); } catch (e) {}
          if (!r.ok) { var c = code(j && j.message); var err = new Error(MSG[c] || "잠깐 문제가 생겼어요. 다시 시도해 주세요."); err.code = c || "NET"; throw err; }
          return j;
        });
      }, function (e) { if (e && e.name === "AbortError") throw e; var err = new Error("네트워크가 불안정해요. 연결을 확인하고 다시 시도해 주세요."); err.code = "NET"; throw err; });
    },
    token: function () { var b = new Uint8Array(16); crypto.getRandomValues(b); return Array.prototype.map.call(b, function (x) { return ("0" + x.toString(16)).slice(-2); }).join(""); },
    size: function (n) { return n >= 1048576 ? (n / 1048576).toFixed(1) + "MB" : Math.max(1, Math.round(n / 1024)) + "KB"; },
    clock: function (s) { s = Math.max(0, s | 0); return Math.floor(s / 60) + ":" + ("0" + (s % 60)).slice(-2); },
    esc: function (s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); },
    CHUNK: 524288,
    MAX_FILE: 15 * 1024 * 1024,
    isImage: function (f) { return /^image\//i.test(f.type) || /\.(jpe?g|png|gif|webp|heic|heif)$/i.test(f.name); }
  };
})();
