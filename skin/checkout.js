/* =====================================================================
 * 다나로브 주문서 꾸미기 — checkout.js
 * window.DNRB_PAY_CONFIG (config.js) 를 읽어 카페24 원터치 주문서 위에
 * 로고·테마·결제수단 모양/순서·뱃지·혜택문구·무이자할부·안내문구·프로모션·
 * 쿠폰 옵션·오늘배송 타이머를 그린다. 카페24 결제 로직은 건드리지 않는다.
 * ===================================================================== */
(function () {
  'use strict';
  var VER = '2026-12-21.1';
  var cfg = window.DNRB_PAY_CONFIG || {};
  // 카페24 공용 스크립트(앱 할인 계산)는 전역 sPage 로 '지금이 주문서인지'를 보는데, v1 조각으로 만든 우리 주문서 껍데기에는
  // 이 값이 없어 할인코드가 서버에서 통과해도 화면 반영 단계에서 오류로 멈춘다(아무 반응 없음). 비상 스위치로 꺼도 필요하므로 맨 앞에서 채운다.
  if (typeof window.sPage === 'undefined' && /\/order\/orderform/.test(location.pathname)) window.sPage = 'ORDER_ORDERFORM';
  var doc = document;
  var log = function () { if (cfg.debug) try { console.log.apply(console, ['[DNRB]'].concat([].slice.call(arguments))); } catch (e) {} };

  /* 사용 기록(track.js): 설정 tracking 이 켜져 있을 때만 비동기로 불러온다. 결제·화면 동작에는 관여하지 않는다 */
  var TK = cfg.tracking || {};
  var TRACK_ON = TK.enabled !== false && !!TK.url && !!TK.key && (/^\/skin-[^/]+/.test(location.pathname) || TK.live === true);
  function track(name, data, now) {
    try {
      if (!TRACK_ON) return;
      if (window.__dnrbTrack) window.__dnrbTrack(name, data || {}, now);
      else (window.__dnrbQ = window.__dnrbQ || []).push([name, data || {}]);
    } catch (e) {}
  }
  function loadTracker() {
    try {
      if (!TRACK_ON || window.__dnrbTrackLoading) return;
      window.__dnrbTrackLoading = true;
      var me = [].slice.call(document.scripts).filter(function (s) { return /\/(checkout|basket)\.js(\?|$)/.test(s.src || ''); })[0];
      var base = me ? me.src.replace(/[^/]*$/, '') : 'https://danarobe.github.io/danarobe-checkout/';
      var s = document.createElement('script');
      s.async = true; s.src = base + 'track.js?v=' + encodeURIComponent(VER);
      (document.head || document.documentElement).appendChild(s);
    } catch (e) {}
  }

  var SIMPLE = { naverpay: 1, kakaopay: 1, tosspay: 1, payco: 1, smilepay: 1, samsungpay: 1, applepay: 1, kpay: 1, paynow: 1, cafe24pay: 1, ssgpay: 1, lpay: 1, chaipay: 1 };
  var LABELS = { card: '신용카드', tcash: '계좌이체', cash: '무통장입금', icash: '가상계좌', cell: '휴대폰 결제', deferpay: '후불결제',
    naverpay: '네이버페이', kakaopay: '카카오페이', tosspay: '토스페이', payco: '페이코', smilepay: '스마일페이', samsungpay: '삼성페이', applepay: '애플페이', kpay: 'K페이', paynow: '페이나우' };
  // 간편결제 이름 앞 마크 (카페24 조각은 글자만 주므로 우리가 붙인다)
  var MARKS = { naverpay: 'N pay', kakaopay: 'pay', tosspay: 'toss' };

  function $(sel, root) { return (root || doc).querySelector(sel); }
  function $$(sel, root) { return [].slice.call((root || doc).querySelectorAll(sel)); }
  function el(tag, attrs, html) {
    var e = doc.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) { if (k === 'style') e.style.cssText = attrs[k]; else e.setAttribute(k, attrs[k]); });
    if (html != null) e.innerHTML = html;
    return e;
  }
  function safeUrl(u) { try { var p = new URL(String(u || ''), location.href); return /^https?:$/.test(p.protocol) ? p.href : ''; } catch (e) { return ''; } }
  function safeColor(c, fallback) { return /^#[0-9a-f]{3,8}$/i.test(String(c || '')) ? c : fallback; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  // 변화 감시: 콜백 안에서 DOM 을 바꿔도 무한 반복되지 않도록 한 박자 뒤에, 한 번에 하나만 실행
  function watch(target, fn, opts) {
    if (!window.MutationObserver || !target) return;
    var t = null, busy = false;
    new MutationObserver(function () {
      if (busy) return;
      clearTimeout(t); t = setTimeout(function () { busy = true; try { fn(); } finally { busy = false; } }, 120);
    }).observe(target, opts || { childList: true, subtree: true, characterData: true });
  }
  function setHtml(node, html) { if (node.innerHTML !== html) node.innerHTML = html; }
  function setText(node, text) { if (node.textContent !== text) node.textContent = text; }
  // 문구에서 굵게(<b>)만 허용하고 나머지 태그는 글자로 보여준다
  function boldOnly(t) { return esc(String(t || '')).replace(/&lt;b&gt;/g, '<b>').replace(/&lt;\/b&gt;/g, '</b>'); }
  function isGuest() { return !!doc.getElementById('order_password'); }
  function isMobile() { return window.matchMedia('(max-width: 899px)').matches; }
  function methodCode(input) {
    var v = String(input.value || input.id || '').toLowerCase();
    // 카페24 value 예: card, tcash, cash, icash, cell, naverpay, kakaopay, tosspay ... (가끔 'tosspay_card' 처럼 접미어가 붙음)
    var keys = Object.keys(LABELS).concat(Object.keys(SIMPLE));
    for (var i = 0; i < keys.length; i++) if (v === keys[i] || v.indexOf(keys[i] + '_') === 0 || v.indexOf(keys[i]) === 0) return keys[i];
    return v;
  }

  /* 1) 테마 --------------------------------------------------------- */
  function applyTheme() {
    var t = cfg.theme || {};
    var html = doc.documentElement;
    html.classList.add('dnrb');
    if (t.round === false) html.classList.add('dnrb-square');
    var st = html.style;
    if (safeColor(t.mainColor)) st.setProperty('--dnrb-main', t.mainColor);
    if (safeColor(t.subColor)) st.setProperty('--dnrb-sub', t.subColor);
    var lg = cfg.logo || {};
    st.setProperty('--dnrb-logo-h', (parseInt(lg.heightMo, 10) || 24) + 'px');
    st.setProperty('--dnrb-logo-h-pc', (parseInt(lg.heightPc, 10) || 24) + 'px');
    var pm = cfg.paymethod || {};
    html.classList.add('dnrb-pm-' + (pm.mode || 'mixed'));
    if (pm.order === 'normal_first') html.classList.add('dnrb-normal-first');
    lightFont(html);
  }
  /* 1-1) 가벼운 글꼴 (2026-12-21)
   * 주문서 껍데기가 Pretendard 전체 글꼴(굵기 6개 × 약 770KB)을 불러오고, 알파 위젯도 같은 글꼴 전체를 한 번 더 불러와
   * 휴대폰에서 주문서 한 번 열 때 글꼴만 약 9MB 를 받았다(느림·메모리 부족으로 튕김 원인 후보).
   * → 화면에 나온 글자 조각만 받는 'Pretendard Variable' 분할판을 먼저 쓰게 한다(상품 화면이 이미 쓰는 것이라 대개 저장돼 있음).
   *   테스트 스킨에서만, 손님 화면은 설정 perf.lightFontLive. */
  function lightFont(html) {
    try {
      var pf = cfg.perf || {};
      if (pf.lightFont === false || !(/^\/skin-[^/]+/.test(location.pathname) || pf.lightFontLive === true)) return;
      var href = 'https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css';
      if (!doc.querySelector('link[href*="pretendardvariable-dynamic-subset"]')) {
        var l = doc.createElement('link'); l.rel = 'stylesheet'; l.href = href; (doc.head || html).appendChild(l);
      }
      html.style.setProperty('--dnrb-font', "'Pretendard Variable', Pretendard, -apple-system, BlinkMacSystemFont, 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif");
      html.classList.add('dnrb-lightfont');
    } catch (e) {}
  }

  /* 2) 로고 --------------------------------------------------------- */
  function renderLogo() {
    var lg = cfg.logo || {};
    var h1 = $('#header h1');
    if (!h1) return;
    var logoUrl = safeUrl(lg.url);
    if (!lg.visible || !logoUrl) return;
    var a = $('a', h1) || h1;
    var name = (a.textContent || '').trim();
    a.innerHTML = '';
    a.appendChild(el('img', { 'class': 'dnrb-logo', src: logoUrl, alt: name || 'logo' }));
  }

  /* 3) 결제수단 모양/순서/뱃지 ------------------------------------------ */
  function renderPaymethods() {
    var area = $('#ec-jigsaw-area-paymethod');
    if (!area) return;
    // "최근 결제수단" 상자는 숨기고 전체 결제수단 목록을 바로 보여준다 (예전 주문서·결제슉과 같은 동작).
    // 카페24가 최근 결제수단을 이미 체크해 두므로 목록에서도 그 수단이 선택된 채로 보인다.
    var recent = $('.ec-paymethod-recentArea', area), newArea = $('.ec-paymethod-newArea', area);
    if (recent && newArea) {
      recent.classList.add('dnrb-hide');
      area.classList.add('dnrb-pm-norecent');
      var newRadio = doc.getElementById('paymethod-new');
      if (newRadio && !newRadio.checked) newRadio.click();
      if (!newArea.classList.contains('selected')) newArea.classList.add('selected');
    }
    var labels = $$('.ec-paymethod-newArea .ec-base-label', area);
    if (!labels.length) labels = $$('.ec-base-label', area);
    var badges = (cfg.badges || []).filter(function (b) { return b && b.visible !== false && b.text; });
    var mode = (cfg.paymethod || {}).mode || 'mixed';
    var head = null;

    labels.forEach(function (wrap) {
      var input = $('input[type="radio"]', wrap);
      var label = $('label', wrap);
      if (!input || !label) return;
      var code = methodCode(input);
      wrap.setAttribute('data-dnrb-method', code);
      var simple = !!SIMPLE[code];
      wrap.classList.add(simple ? 'dnrb-simple' : 'dnrb-normal');
      // 라디오 줄 모양: 혼합형의 간편결제, 목록형의 전부
      if ((mode === 'mixed' && simple) || mode === 'list') wrap.classList.add('dnrb-row');

      // 이미지 버튼 → 글자 버튼 (pay_name 속성이 있을 때만)
      var img = $('img', label);
      if (img) {
        var name = img.getAttribute('pay_name') || img.getAttribute('alt') || LABELS[code] || '';
        if (name && !SIMPLE[code]) {
          var span = el('span', { 'class': 'dnrb-paylabel' }, esc(name));
          label.appendChild(span);
          wrap.classList.add('dnrb-textonly');
        }
      } else if (!(label.textContent || '').trim() && LABELS[code]) {
        label.appendChild(el('span', { 'class': 'dnrb-paylabel' }, esc(LABELS[code])));
      } else if (!$('.dnrb-paylabel', label)) {
        // 실제 카페24 조각은 이미지 없이 글자만 있다: 글자를 우리 span 으로 감싸 모양을 맞춘다
        var txt = (label.textContent || '').trim();
        if (txt) { label.textContent = ''; label.appendChild(el('span', { 'class': 'dnrb-paylabel' }, esc(txt))); }
        if (!simple) wrap.classList.add('dnrb-textonly');
      }
      var pl = $('.dnrb-paylabel', label);
      if (MARKS[code] && pl && !$('.dnrb-paymark', label)) {
        pl.insertBefore(el('span', { 'class': 'dnrb-paymark dnrb-paymark-' + code, 'aria-hidden': 'true' }, esc(MARKS[code])), pl.firstChild);
      }

      // 뱃지
      badges.forEach(function (b) {
        if (String(b.method).toLowerCase() !== code) return;
        var badge = el('span', { 'class': 'dnrb-badge' }, esc(b.text));
        badge.style.setProperty('--badge-color', safeColor(b.color, 'var(--dnrb-main)'));
        wrap.appendChild(badge);
      });

      // 선택 상태 클래스 (카페24가 체크 상태를 스크립트로 바꾸는 경우 대비)
      input.addEventListener('change', syncChecked);
      label.addEventListener('click', function () { setTimeout(syncChecked, 0); });
    });

    // 혼합형: 일반결제 묶음 위에 "일반결제" 라디오 제목 줄
    var normals = labels.filter(function (w) { return w.classList.contains('dnrb-normal'); });
    if (mode === 'mixed' && normals.length && labels.some(function (w) { return w.classList.contains('dnrb-simple'); })) {
      head = el('div', { 'class': 'dnrb-normal-head', role: 'button', tabindex: '0' }, esc((cfg.paymethod || {}).normalTitle || '일반결제'));
      normals[0].parentNode.insertBefore(head, normals[0]);
      var pickNormal = function () {
        var checked = normals.filter(function (w) { var i = $('input[type="radio"]', w); return i && i.checked; })[0];
        if (checked) return;
        var first = $('label', normals[0]); if (first) first.click();
        setTimeout(syncChecked, 0);
      };
      head.addEventListener('click', pickNormal);
      head.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pickNormal(); } });
    }
    function syncChecked() {
      var anyNormal = false;
      labels.forEach(function (w) {
        var i = $('input[type="radio"]', w); var on = !!(i && i.checked);
        w.classList.toggle('dnrb-checked', on);
        if (on && w.classList.contains('dnrb-normal')) anyNormal = true;
      });
      if (head) head.classList.toggle('dnrb-checked', anyNormal);
    }
    syncChecked();
    area.addEventListener('change', syncChecked);
  }

  /* 3-1) 계좌이체 예금주명·무통장 입금자명 미리 채우기 ------------------------------
   * 카페24는 이 칸을 비워 두어 손님이 이름을 한 번 더 써야 한다 → 비어 있으면 받는 분 이름을 넣어 둔다.
   * 손님이 직접 고친 값은 절대 덮어쓰지 않는다. 받는 분 이름이 없으면 아무것도 하지 않는다. */
  function fillPayerName() {
    var pm = cfg.paymethod || {};
    // 기본은 테스트 스킨(/skin-…) 주소에서만. 손님 화면은 관리 화면에서 '손님 화면에도 적용'을 켜야 동작
    if (pm.fillPayer === false || !(/^\/skin-[^/]+/.test(location.pathname) || pm.fillPayerLive === true)) return;
    var IDS = ['allat_account_nm', 'pname'];
    function fill() {
      try {
        var r = doc.querySelector('[name="rname"]');
        var name = r ? String(r.value || '').replace(/\s+/g, ' ').trim() : '';
        if (!name) return;
        IDS.forEach(function (id) {
          var f = doc.getElementById(id);
          if (!f || f.getAttribute('data-dnrb-user')) return;
          // 우리가 넣은 값이 아닌데 이미 값이 있으면(카페24·손님이 넣음) 그대로 둔다
          if (f.value && f.getAttribute('data-dnrb-auto') !== f.value) return;
          var v = name.slice(0, parseInt(f.getAttribute('maxlength'), 10) || 20);
          if (f.value !== v) { f.value = v; f.setAttribute('data-dnrb-auto', v); }
        });
      } catch (e) {}
    }
    // 손님이 이 칸에 직접 입력하면 그 뒤로는 손대지 않는다
    doc.addEventListener('input', function (e) {
      try {
        var t = e.target; if (!t || !e.isTrusted) return;
        if (IDS.indexOf(t.id) >= 0) t.setAttribute('data-dnrb-user', '1');
        else if (t.name === 'rname') fill();
      } catch (x) {}
    }, true);
    doc.addEventListener('change', function (e) {
      try { var t = e.target; if (t && (t.name === 'addr_paymethod' || t.name === 'rname')) setTimeout(fill, 0); } catch (x) {}
    }, true);
    // 결제 버튼을 누르는 순간에도 한 번 (배송지 목록에서 고르면 카페24가 이름을 조용히 바꾸므로). 막지 않고 채우기만 한다
    doc.addEventListener('click', function (e) {
      try { var t = e.target; if (t && t.closest && (t.closest('#btn_payment') || t.closest('#ec-jigsaw-area-paymethod'))) fill(); } catch (x) {}
    }, true);
    fill();
  }

  /* 4) 결제혜택 문구 ----------------------------------------------------- */
  function renderBenefitMsgs() {
    var msgs = (cfg.benefitMsgs || []).filter(function (m) { return m && m.visible !== false && (m.title || m.body); });
    if (!msgs.length) return;
    var area = $('#ec-jigsaw-area-paymethod .ec-paymethod-newArea') || $('#ec-jigsaw-area-paymethod .segment') || $('#ec-jigsaw-area-paymethod .contents');
    if (!area) return;
    var box = el('div', { 'class': 'dnrb-benefit-msgs' });
    msgs.forEach(function (m) {
      var d = el('div', { 'class': 'dnrb-benefit-msg', 'data-dnrb-method': m.method || 'all' });
      if (m.title) d.appendChild(el('strong', null, esc(m.title)));
      if (m.body) d.appendChild(el('div', null, m.body));
      box.appendChild(d);
    });
    area.appendChild(box);
  }

  /* 5) 무이자 할부 ------------------------------------------------------- */
  function renderInstallment() {
    var ins = cfg.installment || {};
    var items = (ins.items || []).filter(function (i) { return i && i.visible !== false && i.card; });
    if (!ins.visible || !items.length) return;
    var contents = $('#ec-jigsaw-area-paymethod .contents');
    if (!contents) return;
    var box = el('div', { 'class': 'dnrb-installment' });
    var btn = el('button', { type: 'button' }, esc(ins.title || '무이자 할부 안내'));
    var ul = el('ul');
    items.forEach(function (i) {
      ul.appendChild(el('li', null, '<b>' + esc(i.card) + '</b><span>' + esc([i.condition, i.months].filter(Boolean).join(' · ')) + '</span>'));
    });
    btn.addEventListener('click', function () { box.classList.toggle('open'); });
    box.appendChild(btn); box.appendChild(ul);
    contents.appendChild(box);
  }

  /* 6) 안내문구 ---------------------------------------------------------- */
  var AREA_ALIAS = { gift: ['#ec-shop-gift_orderform', '#ec-jigsaw-area-gift'], shippingInfo: ['#ec-jigsaw-area-shippingInfo', '#ec-jigsaw-area-billingNshipping'] };
  function findArea(code) {
    var cands = (AREA_ALIAS[code] || []).concat(['#ec-jigsaw-area-' + code]);
    for (var i = 0; i < cands.length; i++) { var n = $(cands[i]); if (n) return n; }
    return null;
  }
  function renderNotices() {
    var list = (cfg.notices || []).filter(function (n) { return n && n.visible !== false && n.html; });
    list.forEach(function (n) {
      var area = findArea(n.position);
      if (!area) { log('notice area not found', n.position); return; }
      var box = el('div', { 'class': 'dnrb-notice dnrb-notice-inside', 'data-dnrb-pos': n.position }, n.html);
      var fold = area.classList.contains('ec-base-fold') ? area : ($('.ec-base-fold', area) || area);
      fold.appendChild(box);
    });
  }

  /* 7) 프로모션 ---------------------------------------------------------- */
  function renderPromotion() {
    var p = cfg.promotion || {};
    var guest = isGuest();
    var items = (p.type === 'image' ? (p.images || []) : (p.items || [])).filter(function (i) {
      if (!i || i.visible === false) return false;
      var aud = i.audience || 'all';
      if (aud === 'member' && guest) return false;
      if (aud === 'guest' && !guest) return false;
      return p.type === 'image' ? !!i.src : !!(i.title || i.body);
    });
    if (!items.length) return;
    var box = el('div', { 'class': 'dnrb-promo dnrb-pos-' + (p.position || 'default') });
    items.forEach(function (i) {
      var inner;
      if (p.type === 'image') {
        inner = el('img', { 'class': 'dnrb-promo-img', src: safeUrl(i.src), alt: i.alt || '' });
      } else {
        inner = el('div', { 'class': 'dnrb-promo-text' });
        inner.style.setProperty('--promo-color', safeColor(i.color, 'var(--dnrb-main)'));
        if (i.icon) inner.appendChild(el('div', { 'class': 'dnrb-promo-icon' }, /^https?:\/\//.test(i.icon) ? '<img src="' + esc(safeUrl(i.icon)) + '" alt="">' : esc(i.icon)));
        var body = el('div');
        if (i.title) body.appendChild(el('strong', null, esc(i.title)));
        if (i.body) body.appendChild(el('p', null, i.body));
        inner.appendChild(body);
      }
      var href = safeUrl(i.url);
      if (href) { var a = el('a', { href: href }); a.appendChild(inner); box.appendChild(a); }
      else { var d = el('div'); d.appendChild(inner); box.appendChild(d); }
    });
    var order = $('#mCafe24Order');
    if (!order) return;
    var pos = p.position || 'default';
    if (pos === 'top') order.insertBefore(box, order.firstElementChild);
    else if (pos === 'bottom') { var side = $('.dnrb-side') || order; var fix = $('#orderFixItem'); if (fix && fix.parentNode === side) side.insertBefore(box, fix); else side.appendChild(box); }
    else { var pm = $('#ec-jigsaw-area-paymethod'); if (pm) pm.parentNode.insertBefore(box, pm); else order.appendChild(box); }
  }

  /* 8) 쿠폰/적립금 ------------------------------------------------------- */
  function parseWon(t) { var m = String(t || '').replace(/,/g, '').match(/-?\d+/); return m ? Math.abs(parseInt(m[0], 10)) : 0; }
  function fmtWon(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function couponAutoOn() {
    var c = cfg.coupon || {};
    if (!c.autoSelect) return false;
    try { if (localStorage.getItem('dnrb-coupon-auto') === 'off') return false; } catch (e) {}
    if (/[?&]dnrb_auto=off/.test(location.search)) return false;
    return true;
  }
  // 쿠폰 줄을 "쿠폰 최대 혜택가 적용" 패널로 바꾼다 (카페24 원래 줄은 숨긴 채 값만 읽는다)
  function renderCouponPanel(discount) {
    var rows = $$('.discountDetail', discount).filter(function (d) { var h = $('.heading', d); return h && /쿠폰/.test(h.textContent); });
    if (!rows.length) return;
    var c = cfg.coupon || {};
    var panel = el('div', { 'class': 'dnrb-coupon' });
    var head = el('div', { 'class': 'dnrb-coupon-head' });
    head.appendChild(el('span', null, esc(c.panelTitle || '쿠폰 최대 혜택가 적용')));
    var sw = el('label', { 'class': 'dnrb-switch' });
    var swInput = el('input', { type: 'checkbox' }); swInput.checked = couponAutoOn();
    sw.appendChild(swInput); sw.appendChild(el('span'));
    if (c.autoSelect) head.appendChild(sw);
    var body = el('div', { 'class': 'dnrb-coupon-body' });
    var applied = el('div', { 'class': 'dnrb-coupon-applied' });
    var amount = el('div', { 'class': 'dnrb-coupon-amount' });
    var btn = el('button', { type: 'button', 'class': 'dnrb-coupon-btn' });
    body.appendChild(applied); body.appendChild(amount); body.appendChild(btn);
    panel.appendChild(head); panel.appendChild(body);
    rows[0].parentNode.insertBefore(panel, rows[0]);
    rows.forEach(function (r) { r.classList.add('dnrb-coupon-src'); });

    function visibleRow() { return rows.filter(function (r) { return !r.classList.contains('displaynone'); })[0] || rows[0]; }
    function srcButton() { var r = visibleRow(); return $('#btn_coupon_select', r) || $('a.btnNormal, button', r); }
    function readState() {
      var r = visibleRow();
      var own = 0, m = (r.textContent || '').match(/보유\s*쿠폰?\s*([\d,]+)\s*[개장]/);
      if (m) own = parseInt(m[1].replace(/,/g, ''), 10) || 0;
      var ac = $('#appliedCouponCount'); var used = ac ? parseWon(ac.textContent) : 0;
      var od = window.CAFE24 && window.CAFE24.SHOP_FRONT_ORDERFORM_DATA && window.CAFE24.SHOP_FRONT_ORDERFORM_DATA.coupon;
      if (od) used = usedCouponValues().length; // 카페24는 쿠폰이 없으면 "0" 을 준다
      if (panel._ownOverride != null) own = panel._ownOverride;
      var amt = 0;
      var a1 = $('#mProductCouponDiscount'), a2 = $('#mDeliveryCouponDiscount');
      var tc = $('.mTotalCouponDiscount', discount); // 주문서 쿠폰+상품 쿠폰 합계 (실제 카페24 조각)
      if (tc) amt = parseWon(tc.textContent);
      else if (a1 || a2) amt = parseWon(a1 && a1.textContent) + parseWon(a2 && a2.textContent);
      else { var te = $('.control .txtEm', r); amt = parseWon(te && te.textContent); }
      var list = $('#coupon_use_list, [id*="coupon_use_list"]', discount);
      if (!ac && !od && list) used = $$('li', list).filter(function (li) { return li.offsetParent; }).length;
      if (!ac && !od && !list && amt > 0 && !used) used = 1;
      return { own: own, used: used, amount: amt };
    }
    function paint() {
      var st = readState();
      panel.classList.toggle('dnrb-none', st.own === 0);
      setHtml(applied, '<span>🏷️</span><span>지금 적용된 쿠폰 <b>' + st.used + '장</b></span>');
      setText(amount, '-' + fmtWon(st.amount) + '원');
      var mileLock = couponMileageExclusive() && mileageInUse() && st.used === 0;
      setHtml(btn, '<span>할인 쿠폰</span><span class="dnrb-coupon-own">보유 <b>' + st.own + '장</b></span>' +
        (st.own > 0 && st.used === 0 && !mileLock ? '<span class="dnrb-coupon-tip">사용 가능한 쿠폰이 있어요!</span>' : ''));
      var lockNote = $('.dnrb-coupon-lock', panel);
      if (mileLock && !lockNote) body.appendChild(el('div', { 'class': 'dnrb-coupon-lock' }, '적립금을 사용 중이라 쿠폰은 함께 쓸 수 없어요.'));
      else if (!mileLock && lockNote) lockNote.remove();
      panel._state = st;
    }
    btn.addEventListener('click', function () {
      if ((cfg.couponWindow || {}).custom !== false && (couponCore.hasOrderData() || window.DNRB_PREVIEW_COUPONS)) { openCouponLayer(panel); return; }
      var b = srcButton(); if (b) b.click(); else window.dnrbToast && window.dnrbToast('사용할 수 있는 쿠폰이 없어요');
    });
    swInput.addEventListener('change', function () {
      try { localStorage.setItem('dnrb-coupon-auto', swInput.checked ? 'on' : 'off'); } catch (e) {}
      if (swInput.checked) { panel._autoTried = false; try { sessionStorage.removeItem('dnrb-coupon-auto-at:' + location.pathname); } catch (e) {} autoApplyCoupon(panel); }
    });
    panel._paint = paint;
    panel._srcButton = srcButton;
    paint();
    watch(discount, paint, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class', 'style'] });
    return panel;
  }
  /* 쿠폰 창 제어 (카페24 /coupon/coupon_select.html 을 숨은 iframe 에 띄워 카페24 자체 계산·적용 함수를 그대로 쓴다)
   * - 2026-10-29 다나로브 실제 주문서에서 검증: 6,000/5,000/3,000원 쿠폰 중 6,000원을 골라 적용.
   * - 주문서 데이터(CAFE24.SHOP_FRONT_ORDERFORM_DATA)가 없는 화면(미리보기·비회원)에서는 아무것도 하지 않는다. */
  // 계산용 숨은 쿠폰 창 안에서 다른 회사 스크립트(광고·분석·푸시·배너)가 새로 붙는 것을 막는다.
  // 카페24·다나로브 주소의 스크립트(쿠폰 계산 기능)는 그대로 둔다. 실패해도 쿠폰 창 동작에는 영향 없음.
  function blockForeignScripts(w) {
    try {
      var ok = function (u) { u = String(u || ''); return !/^(?:https?:)?\/\//i.test(u) || /^(?:https?:)?\/\/(?:[^\/?#]*\.)?(?:danarobe\.com|cafe24\.com|cafe24img\.com|cafe24api\.com)(?:[\/?#:]|$)/i.test(u); };
      var P = w.HTMLScriptElement && w.HTMLScriptElement.prototype;
      var d = P && Object.getOwnPropertyDescriptor(P, 'src');
      if (d && d.set) Object.defineProperty(P, 'src', { configurable: true, enumerable: d.enumerable, get: d.get, set: function (v) { if (ok(v)) d.set.call(this, v); else this.type = 'text/dnrb-blocked'; } });
      var sa = w.Element.prototype.setAttribute;
      w.Element.prototype.setAttribute = function (n, v) { if (this.tagName === 'SCRIPT' && String(n).toLowerCase() === 'src' && !ok(v)) { this.type = 'text/dnrb-blocked'; return; } return sa.apply(this, arguments); };
    } catch (e) {}
  }
  var couponCore = {
    hasOrderData: function () { return !!(window.CAFE24 && window.CAFE24.SHOP_FRONT_ORDERFORM_DATA && window.EC$); },
    fetchHtml: function () {
      var fd = new URLSearchParams();
      var o = window.CAFE24.SHOP_FRONT_ORDERFORM_DATA;
      if (o.paymethod && o.paymethod.sSelectedPaymethod) fd.set('addr_paymethod', o.paymethod.sSelectedPaymethod);
      if (o.shipping && o.shipping.sDelvType === 'B') fd.set('delvtype', 'B');
      return fetch('/coupon/coupon_select.html', { method: 'POST', body: fd, headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, credentials: 'same-origin' }).then(function (r) { return r.text(); });
    },
    // 사용 가능한 쿠폰 수만 센다 (iframe 없이 HTML 만 읽음)
    countAvailable: function () {
      if (!this.hasOrderData()) return Promise.resolve(null);
      return this.fetchHtml().then(function (html) {
        var d = new DOMParser().parseFromString(html, 'text/html');
        var seen = {};
        $$('select[name="cpnOrdSelect"] option, select[name="cpnPrdSelect"] option', d).forEach(function (o) {
          if (o.value && !o.disabled && o.getAttribute('idx') !== '0') seen[o.value] = 1;
        });
        return Object.keys(seen).length;
      }).catch(function () { return null; });
    },
    openHidden: function (src) {
      var self = this, fix = cpnFixOn(), t0 = Date.now();
      function done(r, extra) { try { var d = { r: r, lt: Date.now() - t0, s: src || 'w', fx: fix ? 1 : 0 }; if (extra) for (var k in extra) d[k] = extra[k]; track('o_cpn_res', d, r !== 'ok'); } catch (e) {} }
      return this.fetchHtml().then(function (html) {
        // 카페24가 쿠폰 창 대신 다른 페이지(로그인 이동 등)를 주면 기다릴 필요 없이 바로 실패로 본다
        // (비회원 등: 쿠폰 선택 칸이 하나도 없고 페이지 이동만 들어 있는 경우)
        if (!/cpn(Ord|Prd)Select|chkCpnSelect|setCpnResult/.test(html) && /location\.replace|member\/login/.test(html)) {
          done('nopage', { kb: Math.round(html.length / 1024) });
          if (fix) throw new Error('coupon page missing');
        }
        // 보이지 않는 계산용 창이라 광고·방문 분석 스크립트(구글·네이버·카카오·틱톡·바이앱스 등)는 필요 없다.
        // 매번 새로 받느라 휴대폰 인앱 브라우저에서 느려지고, 쿠폰 창을 열 때마다 방문 기록이 한 번 더 잡히는 문제도 없앤다.
        if (fix) html = html.replace(/<script\b[^>]*\bsrc\s*=\s*["'](?:https?:)?\/\/(?![^"'\/]*(?:danarobe\.com|cafe24|echosting))[^"']*["'][^>]*>\s*<\/script>/gi, '');
        var f = el('iframe', { 'aria-hidden': 'true', name: 'dnrb_coupon_hidden', style: 'position:fixed;width:1px;height:1px;left:-9999px;top:0;opacity:0;pointer-events:none' });
        doc.body.appendChild(f);
        var w = f.contentWindow;
        try { w.opener = window; } catch (e) {}
        w.alert = function (m) { w.__dnrbAlert = m; };
        w.confirm = function () { return true; };
        w.close = function () {};
        if (fix) blockForeignScripts(w);
        w.document.open(); w.document.write(html); w.document.close();
        // 예전에는 8초만 기다렸는데, 휴대폰(특히 인스타그램 앱 안 브라우저)에서는 카페24 쿠폰 창 스크립트(약 2.8MB)를 받는 데 더 걸린다
        var limit = fix ? 25000 : 8000;
        return new Promise(function (resolve, reject) {
          (function wait() {
            if (w.couponSelect && w.couponSelect.chkCpnSelect && w.EC$) return setTimeout(function () { done('ok'); resolve({ frame: f, win: w }); }, 300);
            if (Date.now() - t0 > limit) { f.remove(); done('timeout'); return reject(new Error('coupon window not ready')); }
            setTimeout(wait, 100);
          })();
        });
      }, function (e) { done('fetch'); throw e; });
    },
    discountOf: function (w) {
      return (parseFloat(w.EC$('#totalSalePrice').val()) || 0) + (parseFloat(w.EC$('#totalShipPrice').val()) || 0);
    },
    // 슬롯(선택 상자)마다 할인 합계가 가장 많이 늘어나는 쿠폰을 차례로 고른다
    pickBest: function (w) {
      var self = this;
      var selects = $$('select[name="cpnOrdSelect"], select[name="cpnPrdSelect"]', w.document);
      var chosen = [], total = 0;
      selects.forEach(function (sel) {
        var bestOpt = null, bestVal = total;
        [].slice.call(sel.options).forEach(function (opt) {
          if (!opt.value || opt.disabled || opt.hidden || opt.getAttribute('idx') === '0') return;
          if (chosen.some(function (c) { return c.value === opt.value; })) return;
          sel.value = opt.value; w.__dnrbAlert = null;
          try { w.couponSelect.chkCpnSelect(sel); } catch (e) {}
          var v = (sel.value === opt.value && !w.__dnrbAlert) ? self.discountOf(w) : -1;
          if (v > bestVal) { bestVal = v; bestOpt = opt; }
        });
        sel.value = bestOpt ? bestOpt.value : ''; w.__dnrbAlert = null;
        try { w.couponSelect.chkCpnSelect(sel); } catch (e) {}
        if (bestOpt) { chosen.push({ value: bestOpt.value, name: bestOpt.text }); total = bestVal; }
      });
      return { chosen: chosen, total: total };
    },
    applyBest: function () {
      var self = this;
      if (!this.hasOrderData()) return Promise.resolve(null);
      return this.openHidden('a').then(function (h) {
        var r = null;
        try { r = self.pickBest(h.win); h.win.couponSelect.setCpnResult('auto'); }
        finally { setTimeout(function () { h.frame.remove(); }, 1500); }
        return r;
      });
    }
  };
  window.dnrbCouponCore = couponCore;

  /* 우리 쿠폰 선택 창 -------------------------------------------------------
   * 카페24 쿠폰 창을 보이지 않게 열어 쿠폰마다 실제 할인액을 계산한 뒤 우리 디자인의 목록으로 보여준다.
   * "적용"은 카페24 창의 선택값을 바꾸고 카페24 적용 함수를 부른다 (계산·적용은 전부 카페24). */
  // PC 쿠폰 창은 "이름 (~2026-12-02 …)", 모바일 쿠폰 창은 "(~12/02 14:02) 이름" 으로 기한 위치가 다르다
  function parseCouponOption(opt) {
    var text = (opt.text || '').trim();
    var m = text.match(/\(~\s*(\d{4})-(\d{2})-(\d{2})(?:\s+(\d{1,2}):(\d{2}))?[^)]*\)\s*$/);
    if (m) return { value: opt.value, name: text.slice(0, m.index).trim(), expires: m[2] + '/' + m[3], expiresFull: m[1] + '-' + m[2] + '-' + m[3], expTime: m[4] != null ? ('0' + m[4]).slice(-2) + ':' + m[5] : '' };
    var p = text.match(/^\(~\s*(\d{1,2})\/(\d{1,2})(?:\s+(\d{1,2}):(\d{2}))?[^)]*\)\s*/);
    if (p) {
      var mm = ('0' + p[1]).slice(-2), dd = ('0' + p[2]).slice(-2), now = new Date(), y = now.getFullYear();
      if (+mm < now.getMonth() + 1) y++; // 12/02 처럼 연도가 없으면 오늘 이후 가장 가까운 날로 본다
      return { value: opt.value, name: text.slice(p[0].length).trim(), expires: mm + '/' + dd, expiresFull: y + '-' + mm + '-' + dd, expTime: p[3] != null ? ('0' + p[3]).slice(-2) + ':' + p[4] : '' };
    }
    return { value: opt.value, name: text, expires: '', expiresFull: '' };
  }
  // 쿠폰 기한 문구. 카페24 기한이 "12-07 00:00" 이면 실제로는 12-06 밤 12시에 끝나므로 "12-06 자정까지" 로 보여 준다
  // (날짜만 보고 12-07 하루 종일 쓸 수 있다고 오해하지 않게). 23:59 도 그날 자정까지, 그 밖의 시각은 시각까지 적는다.
  function couponExpLabel(date, time) {
    var d = String(date || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!d) return date ? String(date) : '';
    var t = String(time || '').match(/^(\d{2}):(\d{2})/);
    if (t && t[1] === '00' && t[2] === '00') {
      var prev = new Date(+d[1], +d[2] - 1, +d[3] - 1);
      return ('0' + (prev.getMonth() + 1)).slice(-2) + '-' + ('0' + prev.getDate()).slice(-2) + ' 자정까지';
    }
    if (t && t[1] === '23' && t[2] === '59') return d[2] + '-' + d[3] + ' 자정까지';
    return d[1] + '-' + d[2] + '-' + d[3] + (t ? ' ' + t[1] + ':' + t[2] : '') + ' 까지';
  }
  // 새 기한 문구는 테스트 스킨(/skin-…)에서만, 손님 화면은 설정 couponWindow.expMidnightLive 가 true 일 때
  function expMidnightOn() { var cw = cfg.couponWindow || {}; return cw.expMidnight !== false && (/^\/skin-[^/]+/.test(location.pathname) || cw.expMidnightLive === true); }
  // 카페24 회원 쿠폰 목록의 "사용가능 기간"(예: 2026-12-01 00:00:00 ~ 2026-12-07 00:00:00)에서 끝나는 때만 골라 같은 문구로
  function couponExpFromPeriod(s) {
    var all = String(s || '').match(/(\d{4}-\d{2}-\d{2})(?:\s+(\d{1,2}:\d{2}))?/g);
    if (!all || !all.length) return String(s || '');
    var last = all[all.length - 1].match(/(\d{4}-\d{2}-\d{2})(?:\s+(\d{1,2}):(\d{2}))?/);
    return couponExpLabel(last[1], last[2] != null ? ('0' + last[2]).slice(-2) + ':' + last[3] : '');
  }
  // 쿠폰 창 불러오기 보완(오래 기다리기·광고 스크립트 빼기·실패하면 카페24 기본 쿠폰 창): 테스트 스킨, 손님 화면은 couponWindow.loadFixLive
  function cpnFixOn() { var cw = cfg.couponWindow || {}; return cw.loadFix !== false && (/^\/skin-[^/]+/.test(location.pathname) || cw.loadFixLive === true); }
  // 쿠폰마다 (혼자 적용했을 때의) 할인액을 잰다
  function measureCoupons(w) {
    var selects = $$('select[name="cpnOrdSelect"], select[name="cpnPrdSelect"]', w.document);
    var reset = function () { selects.forEach(function (sel) { if (sel.value) { sel.value = ''; try { w.couponSelect.chkCpnSelect(sel); } catch (e) {} } }); };
    reset();
    var seen = {}, items = [];
    selects.forEach(function (sel) {
      [].slice.call(sel.options).forEach(function (opt) {
        if (!opt.value || opt.disabled || opt.hidden || opt.getAttribute('idx') === '0' || seen[opt.value]) return;
        seen[opt.value] = 1;
        sel.value = opt.value; w.__dnrbAlert = null;
        try { w.couponSelect.chkCpnSelect(sel); } catch (e) {}
        var ok = sel.value === opt.value && !w.__dnrbAlert;
        var amount = ok ? couponCore.discountOf(w) : 0;
        var it = parseCouponOption(opt); it.amount = amount; it.select = sel; it.ok = ok; it.kind = sel.name === 'cpnPrdSelect' ? 'product' : 'order';
        items.push(it);
        sel.value = ''; try { w.couponSelect.chkCpnSelect(sel); } catch (e) {}
      });
    });
    reset();
    return items;
  }
  // 카페24 쿠폰 창에서 지정한 쿠폰들만 선택한 뒤 카페24 "적용"으로 주문서에 반영한다 (빈 배열이면 쿠폰 없음 상태로)
  function selectCouponsAndApply(w, values) {
    var selects = $$('select[name="cpnOrdSelect"], select[name="cpnPrdSelect"]', w.document);
    selects.forEach(function (sel) { if (sel.value) { sel.value = ''; try { w.couponSelect.chkCpnSelect(sel); } catch (e) {} } });
    var taken = {};
    (values || []).forEach(function (v) {
      var idx = -1;
      selects.some(function (sel, i) { if (taken[i]) return false; if ([].some.call(sel.options, function (o) { return o.value === v; })) { idx = i; return true; } return false; });
      if (idx < 0) return;
      taken[idx] = 1; var sel = selects[idx]; sel.value = v; w.__dnrbAlert = null;
      try { w.couponSelect.chkCpnSelect(sel); } catch (e) {}
    });
    w.couponSelect.setCpnResult('auto');
  }
  function usedCouponValues() {
    var od = window.CAFE24 && window.CAFE24.SHOP_FRONT_ORDERFORM_DATA && window.CAFE24.SHOP_FRONT_ORDERFORM_DATA.coupon;
    if (!od) return [];
    return [od.sUsedOrderCoupon, od.sUsedProductCoupon].filter(Boolean).join('|').split('|').filter(Boolean).map(function (x) { return x.split(',')[0]; }).filter(function (v) { return v && v !== '0'; });
  }
  function openCouponLayer(panel) {
    var cw = cfg.couponWindow || {};
    var usedBefore = usedCouponValues(); // 열기 전에 적용돼 있던 쿠폰 (계산 과정에서 카페24가 지우므로 미리 기억)
    var layer = $('#dnrbCouponLayer');
    if (!layer) {
      layer = el('div', { id: 'dnrbCouponLayer', 'class': 'dnrb-agree-layer', role: 'dialog', 'aria-modal': 'true' },
        '<div class="dnrb-agree-backdrop"></div><div class="dnrb-agree-panel dnrb-cw-panel"><div class="dnrb-agree-head"><h3>할인 쿠폰</h3><button type="button" class="dnrb-agree-close" aria-label="닫기">✕</button></div><div class="dnrb-cw-tabs"></div><div class="dnrb-agree-body dnrb-cw-body"></div><div class="dnrb-agree-foot dnrb-cw-foot"><button type="button" class="dnrb-cw-reset">선택 안 함</button><button type="button" class="dnrb-agree-ok dnrb-cw-apply">적용</button></div></div>');
      doc.body.appendChild(layer);
      $('.dnrb-agree-backdrop', layer).addEventListener('click', function () { closeCouponLayer(); });
      $('.dnrb-agree-close', layer).addEventListener('click', function () { closeCouponLayer(); });
      doc.addEventListener('keydown', function (e) { if (e.key === 'Escape' && layer.classList.contains('show')) closeCouponLayer(); });
    }
    var body = $('.dnrb-cw-body', layer), tabs = $('.dnrb-cw-tabs', layer), applyBtn = $('.dnrb-cw-apply', layer), resetBtn = $('.dnrb-cw-reset', layer);
    body.innerHTML = '<p class="dnrb-agree-loading">쿠폰을 불러오는 중…</p>'; tabs.innerHTML = ''; tabs.style.display = 'none';
    var foot = $('.dnrb-cw-foot', layer); if (foot) foot.style.display = '';
    layer.classList.add('show'); doc.documentElement.classList.add('dnrb-noscroll');
    var state = { hidden: null, items: [], unavailable: [], chosen: null, tab: 'available' };
    layer._state = state;

    function render() {
      var list = state.tab === 'unavailable' ? state.unavailable : state.items;
      var html = '';
      if (!list.length) html += '<p class="dnrb-agree-loading">' + (state.tab === 'unavailable' ? '사용할 수 없는 쿠폰이 없어요.' : '이 주문에 쓸 수 있는 쿠폰이 없어요.') + '</p>';
      html += '<div class="dnrb-cw-list">' + list.map(function (it, i) {
        var on = state.chosen === it.value;
        return '<label class="dnrb-cw-item' + (on ? ' on' : '') + (it.ok === false || state.tab === 'unavailable' ? ' off' : '') + '">' +
          '<input type="radio" name="dnrb_cw" value="' + esc(it.value) + '"' + (on ? ' checked' : '') + (state.tab === 'unavailable' ? ' disabled' : '') + '>' +
          '<span class="dnrb-cw-main"><b class="dnrb-cw-amount">' + (it.amount ? '-' + fmtWon(it.amount) + '원' : (it.reason || '사용 불가')) + '</b><span class="dnrb-cw-name">' + esc(it.name) + '</span>' +
          (it.note ? '<span class="dnrb-cw-note">' + esc(it.note) + '</span>' : '') +
          ((it.expiresFull || it.expires) ? '<span class="dnrb-cw-exp">' + esc(expMidnightOn() ? (it.expLabel || (/^\d{4}-\d{2}-\d{2}$/.test(it.expiresFull || '') ? couponExpLabel(it.expiresFull, it.expTime) : (it.expiresFull || it.expires))) : ((it.expiresFull || it.expires) + (/^\d{4}-\d{2}-\d{2}$/.test(it.expiresFull || '') ? ' 까지' : ''))) + '</span>' : '') + '</span></label>';
      }).join('') + '</div>';
      if (cw.showNotices !== false && (cw.notices || []).filter(Boolean).length) {
        html += '<ul class="dnrb-cw-notes">' + cw.notices.filter(Boolean).map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>';
      }
      body.innerHTML = html;
      $$('input[name="dnrb_cw"]', body).forEach(function (r) { r.addEventListener('change', function () { state.chosen = r.value; render(); }); });
      var chosenItem = state.items.filter(function (it) { return it.value === state.chosen; })[0];
      applyBtn.textContent = chosenItem ? fmtWon(chosenItem.amount) + '원 할인 적용' : '적용';
      var same = (state.chosen || null) === (usedCouponValues()[0] || null);
      applyBtn.disabled = same;
      if (same && chosenItem) applyBtn.textContent = '적용 중인 쿠폰이에요';
    }
    function renderTabs() {
      if (!(cw.showUnavailable !== false && state.unavailable.length)) { tabs.style.display = 'none'; return; }
      tabs.style.display = '';
      tabs.innerHTML = '<button type="button" data-tab="available" class="' + (state.tab === 'available' ? 'on' : '') + '">사용 가능 <b>' + state.items.length + '</b></button><button type="button" data-tab="unavailable" class="' + (state.tab === 'unavailable' ? 'on' : '') + '">사용 불가 <b>' + state.unavailable.length + '</b></button>';
      $$('button', tabs).forEach(function (b) { b.addEventListener('click', function () { state.tab = b.dataset.tab; renderTabs(); render(); }); });
    }
    applyBtn.onclick = function () {
      var it = state.items.filter(function (x) { return x.value === state.chosen; })[0];
      if (state.hidden) {
        var w = state.hidden.win;
        try {
          selectCouponsAndApply(w, it ? [it.value] : []);
          if (window.dnrbToast) window.dnrbToast(it ? '쿠폰을 적용했어요' : '쿠폰을 뺐어요');
        } catch (e) { log(e); if (window.dnrbToast) window.dnrbToast('쿠폰 적용에 실패했어요. 다시 시도해 주세요'); }
      } else if (window.dnrbToast) window.dnrbToast('미리보기에서는 적용되지 않아요');
      closeCouponLayer();
    };
    resetBtn.onclick = function () { state.chosen = null; render(); };

    // 데이터 준비
    if (window.DNRB_PREVIEW_COUPONS && !couponCore.hasOrderData()) {
      state.items = (window.DNRB_PREVIEW_COUPONS.available || []); state.unavailable = (window.DNRB_PREVIEW_COUPONS.unavailable || []);
      state.chosen = (state.items.filter(function (i) { return i.applied; })[0] || {}).value || null;
      if (cw.defaultTab === 'unavailable' && state.unavailable.length) state.tab = 'unavailable';
      renderTabs(); render(); return;
    }
    var slowT = setTimeout(function () { if (layer.classList.contains('show') && !state.hidden && /불러오는 중/.test(body.textContent)) body.innerHTML = '<p class="dnrb-agree-loading">쿠폰을 불러오는 중이에요. 조금만 기다려 주세요…</p>'; }, 4000);
    couponCore.openHidden('w').then(function (h) {
      clearTimeout(slowT);
      if (!layer.classList.contains('show')) { h.frame.remove(); return; }
      state.hidden = h;
      state.items = measureCoupons(h.win).filter(function (it) { return it.ok; });
      // 할인액을 재느라 카페24가 주문서의 적용 쿠폰을 지웠으므로, 원래 쿠폰을 다시 적용해 둔다
      try { selectCouponsAndApply(h.win, usedBefore); } catch (e) { log('restore failed', e); }
      state.chosen = state.items.filter(function (it) { return usedBefore.indexOf(it.value) >= 0; }).map(function (it) { return it.value; })[0] || null;
      return fetchUnavailableCoupons(state.items).then(function (un) { state.unavailable = un; if (cw.defaultTab === 'unavailable' && un.length) state.tab = 'unavailable'; renderTabs(); render(); });
    }).catch(function (e) {
      log(e);
      clearTimeout(slowT);
      if (!layer.classList.contains('show')) return;
      // 우리 창을 못 띄우면 손님이 쿠폰을 못 쓰는 일이 없게 카페24 기본 쿠폰 창을 대신 연다
      // (PC 에서는 카페24 창이 새 창이라, 손님이 직접 누른 버튼으로 열어야 팝업 차단에 걸리지 않는다)
      var cafe = cpnFixOn() && panel && panel._srcButton ? panel._srcButton() : null;
      if (cafe) {
        body.innerHTML = '<p class="dnrb-agree-loading">쿠폰 목록을 불러오지 못했어요.<br>아래 버튼으로 쿠폰을 골라 주세요.</p><p style="text-align:center;margin:12px 0 4px"><button type="button" class="dnrb-agree-ok dnrb-cw-cafe" style="width:auto;padding:0 20px">쿠폰 고르기</button></p>';
        track('o_cpn_fallback', { r: 'show' });
        if (foot) foot.style.display = 'none'; // 이 상태에서는 '적용'이 할 일이 없다
        var cb = $('.dnrb-cw-cafe', body);
        if (cb) cb.addEventListener('click', function () { closeCouponLayer(); track('o_cpn_fallback', { r: 'click' }); try { cafe.click(); } catch (x) {} });
        return;
      }
      body.innerHTML = '<p class="dnrb-agree-loading">쿠폰을 불러오지 못했어요. 잠시 후 다시 눌러주세요.</p>';
    });
  }
  function closeCouponLayer() {
    var layer = $('#dnrbCouponLayer'); if (!layer) return;
    layer.classList.remove('show'); doc.documentElement.classList.remove('dnrb-noscroll');
    var st = layer._state; if (st && st.hidden) { var fr = st.hidden.frame; st.hidden = null; setTimeout(function () { if (fr && fr.parentNode) fr.parentNode.removeChild(fr); }, 1500); }
  }
  // 사용 불가 쿠폰: 회원 쿠폰 목록 페이지(/myshop/coupon/coupon.html)에서 보유 쿠폰을 읽어, 이 주문에 쓸 수 있는 쿠폰을 뺀 나머지
  // (목록 페이지 구조는 몰마다 달라서, 읽지 못하면 빈 목록을 돌려준다)
  function fetchUnavailableCoupons(available) {
    if ((cfg.couponWindow || {}).showUnavailable === false) return Promise.resolve([]);
    return fetch('/myshop/coupon/coupon.html', { credentials: 'same-origin' }).then(function (r) { return r.text(); }).then(function (html) {
      var d = new DOMParser().parseFromString(html, 'text/html');
      // 모바일/태블릿용 머리말("쿠폰명", "할인")은 빼고 읽는다
      $$('.display_tablet_only, .displaynone', d).forEach(function (n) { n.remove(); });
      var rows = $$('.xans-myshop-couponlist tbody tr', d);
      var avail = {}; available.forEach(function (a) { var k = a.name.replace(/\s+/g, ''); avail[k] = (avail[k] || 0) + 1; });
      var out = [];
      rows.forEach(function (tr, i) {
        var nameCell = $('td.coupon_name', tr); if (!nameCell) return;
        var name = nameCell.textContent.replace(/\s+/g, ' ').trim(); if (!name) return;
        var key = name.replace(/\s+/g, '');
        // 이 주문에 쓸 수 있는 쿠폰 (쿠폰 창 이름에 기한 등이 덧붙어 있어도 같은 쿠폰으로 본다)
        var hit = avail[key] ? key : Object.keys(avail).filter(function (k) { return avail[k] > 0 && (k.slice(-key.length) === key || key.slice(-k.length) === k); })[0];
        if (hit) { avail[hit]--; return; }
        var cells = $$('td', tr);
        var disc = cells[2] ? cells[2].textContent.replace(/\s+/g, ' ').trim() : '';
        var info = {};
        var next = rows[i + 1];
        if (next && !$('td.coupon_name', next)) {
          $$('li', next).forEach(function (li) { var k = $('strong', li), v = $('.content', li); if (k && v) info[k.textContent.trim()] = v.textContent.replace(/\s+/g, ' ').trim(); });
        }
        var reasons = [];
        var min = parseWon(info['구매금액']);
        if (min > 0) reasons.push(fmtWon(min) + '원 이상 구매 시');
        if (info['결제수단'] && !/제한\s*없음/.test(info['결제수단'])) reasons.push(info['결제수단'] + ' 결제 시');
        if (info['쿠폰적용상품'] && !/전체/.test(info['쿠폰적용상품'])) reasons.push('일부 상품 전용');
        out.push({ value: 'un-' + out.length, name: name, amount: 0,
          reason: disc ? disc + ' 할인' : '사용 불가',
          note: reasons.length ? reasons.join(' · ') + ' 사용 가능' : '이 주문에는 사용할 수 없어요',
          expiresFull: info['사용가능 기간'] || '', expLabel: info['사용가능 기간'] && expMidnightOn() ? couponExpFromPeriod(info['사용가능 기간']) : '' });
      });
      return out;
    }).catch(function () { return []; });
  }

  // 최대 혜택 쿠폰 자동 적용: 보유 쿠폰이 있고 아직 하나도 안 썼을 때 한 번만
  function autoApplyCoupon(panel) {
    if (!couponAutoOn() || !panel || !panel._state || !couponCore.hasOrderData()) return;
    var st = panel._state;
    if (!(st.own > 0 && st.used === 0)) return;
    if (couponMileageExclusive() && mileageInUse()) return; // 적립금을 먼저 쓰고 있으면 쿠폰 자동 적용 안 함
    // 페이지를 열 때마다 한 번 (카페24는 새로고침하면 적용 쿠폰을 비운다).
    // 혹시 적용이 새로고침을 부르는 경우에 대비해 10초 안에 다시 시도하지 않는다.
    if (panel._autoTried) return; panel._autoTried = true;
    var key = 'dnrb-coupon-auto-at:' + location.pathname;
    try { var last = +sessionStorage.getItem(key) || 0; if (Date.now() - last < 10000) return; sessionStorage.setItem(key, String(Date.now())); } catch (e) {}
    couponCore.applyBest().then(function (r) {
      if (r && r.chosen.length) { log('coupon auto-applied', r); if (window.dnrbToast) window.dnrbToast('가장 할인이 큰 쿠폰을 적용했어요'); }
    }).catch(function (e) { log('coupon auto failed', e); });
  }
  // 쿠폰과 적립금을 함께 쓸 수 없는 몰 설정이면(카페24 hidden 값 F), 쿠폰 적용 중엔 적립금 입력을 막고 안내한다
  function couponMileageExclusive() {
    var a = doc.getElementById('is_used_with_coupon'), b = doc.getElementById('is_used_with_mileage');
    return !!((a && String(a.value).toUpperCase() === 'F') || (b && String(b.value).toUpperCase() === 'F'));
  }
  function mileageInUse() { var m = doc.getElementById('input_mile') || $('[name="input_mile"]'); return !!(m && parseWon(m.value) > 0); }
  function couponsInUse() {
    var od = window.CAFE24 && window.CAFE24.SHOP_FRONT_ORDERFORM_DATA && window.CAFE24.SHOP_FRONT_ORDERFORM_DATA.coupon;
    if (od) return usedCouponValues().length > 0;
    var ac = $('#appliedCouponCount'); return !!(ac && parseWon(ac.textContent) > 0);
  }
  function renderMileageLock(discount) {
    if (!couponMileageExclusive()) return;
    var mile = doc.getElementById('input_mile') || $('[name="input_mile"]', discount); if (!mile) return;
    var row = mile.closest('.discountDetail') || mile.parentNode;
    var allBtn = doc.getElementById('all_use_mileage');
    var note = el('div', { 'class': 'dnrb-mile-lock' }, '쿠폰을 사용 중이라 적립금은 함께 쓸 수 없어요. (쿠폰을 빼면 적립금을 쓸 수 있어요)');
    row.appendChild(note);
    function paint() {
      var lock = couponsInUse() && !mileageInUse();
      row.classList.toggle('dnrb-locked', lock);
      note.style.display = lock ? '' : 'none';
      mile.disabled = lock; if (allBtn) allBtn.disabled = lock;
      if (lock) mile.placeholder = '쿠폰 사용 중';
    }
    paint();
    watch(discount, paint, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class', 'style', 'value'] });
    discount.addEventListener('change', function () { setTimeout(paint, 50); });
    discount.addEventListener('input', function () { setTimeout(paint, 50); });
  }
  function renderCoupon() {
    var c = cfg.coupon || {};
    var discount = $('#ec-jigsaw-area-discount');
    if (!discount) return;
    // 쿠폰 0개여도 영역 노출
    if (c.showNoCoupon) {
      $$('.discountDetail', discount).forEach(function (d) {
        var heading = $('.heading', d);
        if (heading && /쿠폰/.test(heading.textContent) && d.classList.contains('displaynone')) {
          d.classList.remove('displaynone');
          d.classList.add('dnrb-nocoupon');
        }
      });
      discount.classList.remove('displaynone');
    }
    // 적립금 제목 바꾸기
    var pt = (cfg.points || {}).title;
    if (pt) { var h = $('#ec-jigsaw-title-benefit h2'); if (h) h.textContent = pt; }
    // 쿠폰 안내문구 (쿠폰 영역 아래)
    var cw = cfg.couponWindow || {};
    if (cw.showNotices && (cw.notices || []).length && c.showCouponNoticeOnForm) {
      var ul = el('ul', { 'class': 'ec-base-help dnrb-coupon-notice' });
      cw.notices.filter(Boolean).forEach(function (t) { ul.appendChild(el('li', null, esc(t))); });
      var cd = $$('.discountDetail', discount).filter(function (d) { var h = $('.heading', d); return h && /쿠폰/.test(h.textContent) && !d.classList.contains('displaynone'); })[0];
      if (cd) cd.appendChild(ul);
    }
    // 자동할인 줄: 누르면 카페24 할인 내역(#auto_discount_layer)을 우리 레이어로 보여준다
    $$('.discountDetail', discount).forEach(function (d) {
      var h = $('.heading', d); if (!(h && /자동\s*할인/.test(h.textContent))) return;
      d.classList.add('dnrb-auto');
      d.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); openAutoDiscountLayer(); }, true);
    });
    var panel = renderCouponPanel(discount);
    renderMileageLock(discount);
    if (panel && couponCore.hasOrderData()) {
      // 실제 사용 가능한 쿠폰 수로 "보유 N장" 보정 후 자동 적용
      couponCore.countAvailable().then(function (n) {
        if (n != null) { panel._ownOverride = n; panel._paint(); }
        if (c.autoSelect) setTimeout(function () { autoApplyCoupon(panel); }, 300);
      });
    }
  }

  /* 9) 오늘배송 타이머 ---------------------------------------------------- */
  function renderTimer() {
    var t = cfg.deliveryTimer || {};
    if (!t.visible || !t.cutoff) return;
    var order = $('#mCafe24Order'); if (!order) return;
    var box = el('div', { 'class': 'dnrb-timer' });
    box.style.setProperty('--timer-color', safeColor(t.accentColor, '#F51A1A'));
    order.insertBefore(box, order.firstElementChild);
    var holidays = (t.holidays || []).map(String);
    var weekly = t.weeklyOff || [0, 6]; // 일(0), 토(6)
    var DAY = ['일', '월', '화', '수', '목', '금', '토'];
    function ymd(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
    function isOff(d) { return weekly.indexOf(d.getDay()) >= 0 || holidays.indexOf(ymd(d)) >= 0; }
    function nextShip(from) { var d = new Date(from); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + 1); for (var i = 0; i < 60 && isOff(d); i++) d.setDate(d.getDate() + 1); return d; }
    function pad(n) { return ('0' + n).slice(-2); }
    function tick() {
      var now = new Date();
      var hm = String(t.cutoff).split(':');
      var cut = new Date(now); cut.setHours(parseInt(hm[0], 10) || 0, parseInt(hm[1], 10) || 0, 0, 0);
      if (!isOff(now) && now < cut) {
        var s = Math.floor((cut - now) / 1000);
        var timeStr = '<b>' + pad(Math.floor(s / 3600)) + '시간 ' + pad(Math.floor(s % 3600 / 60)) + '분 ' + pad(s % 60) + '초</b>';
        setHtml(box, '<span>📦</span><span>' + boldOnly(t.text || '{time} 안에 결제하면 <b>오늘 출발</b>해요').replace('{time}', timeStr) + '</span>');
      } else if (t.showNextDay !== false) {
        var n = nextShip(now);
        var dateStr = (n.getMonth() + 1) + '/' + n.getDate() + '(' + DAY[n.getDay()] + ')';
        setHtml(box, '<span>📦</span><span>' + boldOnly(t.textAfter || '지금 주문하면 <b>{date}</b> 출발해요').replace('{date}', dateStr) + '</span>');
      } else { box.style.display = 'none'; return; }
      setTimeout(tick, 1000);
    }
    tick();
  }

  /* 9.1) 할인코드 입력칸 접기: "할인코드가 있어요" 링크를 누르면 펼침 ---------- */
  function collapseDiscountCode() {
    var dc = cfg.discountCode || {};
    var collapse = dc.mode ? dc.mode === 'collapse' : !!dc.collapse; // 'collapse' 접어 두기 / 'open' 펼쳐 두기
    if (!collapse) return;
    var discount = $('#ec-jigsaw-area-discount'); if (!discount) return;
    var rows = $$('.discountDetail', discount).filter(function (d) {
      return $('input[name="ec_discountcode"], #ec_discountcode', d) && !$('#ec_discountcode_clear', d);
    });
    // 카페24가 직접 숨긴 줄인지 (우리 접기 클래스는 제외하고 판단)
    function cafeHidden(d) { return d.classList.contains('displaynone') || d.style.display === 'none'; }
    rows.forEach(function (row) {
      var link = el('button', { type: 'button', 'class': 'dnrb-dc-toggle' }, esc(dc.linkText || '할인코드가 있어요') + ' <span>›</span>');
      var opened = false;
      row.classList.add('dnrb-dc-collapsed');
      row.parentNode.insertBefore(link, row);
      // 카페24가 줄을 숨겼거나 이미 코드가 적용된 상태(초기화 버튼 줄이 보임)면 링크도 숨긴다.
      // 카페24 스크립트가 페이지를 연 뒤에 줄을 숨기므로 한 번이 아니라 바뀔 때마다 다시 판단한다.
      function paint() {
        if (opened) return;
        var applied = $$('.discountDetail', discount).some(function (d) { return $('#ec_discountcode_clear', d) && !cafeHidden(d); });
        var want = (cafeHidden(row) || applied) ? 'none' : '';
        if (link.style.display !== want) link.style.display = want;
      }
      link.addEventListener('click', function () {
        opened = true; row.classList.remove('dnrb-dc-collapsed'); link.remove();
        var inp = $('input[name="ec_discountcode"]', row); if (inp) inp.focus();
      });
      paint();
      watch(discount, paint, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'] });
    });
  }

  /* 9.11) 할인코드 입력 보정 (2026-12-21)
   * 카페24 할인코드는 대소문자를 구분하고 띄어쓰기가 있으면 "숫자와 영문만 입력가능합니다"로 막는다.
   * 휴대폰은 첫 글자를 대문자로 바꾸고(Thankyou2026), 복사해 붙이면 끝에 띄어쓰기가 붙기 쉬워 정상 코드도 거절됐다.
   * → 입력칸 자동 대문자·자동 고침을 끄고, 적용 직전에 띄어쓰기를 지우고,
   *   대문자가 섞인 코드가 거절되면 소문자로 한 번 더 확인해 되면 소문자로 적용한다(확인·적용은 카페24 그대로). */
  function fixDiscountCodeInput() {
    var dc = cfg.discountCode || {};
    if (dc.normalize === false || !(/^\/skin-[^/]+/.test(location.pathname) || dc.normalizeLive === true)) return;
    function inputs() { return $$('input[name="ec_discountcode"]'); }
    inputs().forEach(function (i) {
      i.setAttribute('autocapitalize', 'none'); i.setAttribute('autocorrect', 'off');
      i.setAttribute('autocomplete', 'off'); i.setAttribute('spellcheck', 'false');
    });
    function clean(i) { var v = String(i.value || ''), c = v.replace(/\s+/g, ''); if (c !== v) { i.value = c; track('o_dc_fix', { k: 'space' }); } }
    // 카페24 '코드 적용' 검사보다 먼저(캡처 단계) 띄어쓰기를 지운다
    doc.addEventListener('click', function (e) { try { if (e.target && e.target.closest && e.target.closest('#ec_discountcode')) inputs().forEach(clean); } catch (x) {} }, true);
    doc.addEventListener('keydown', function (e) { try { if (e.key === 'Enter' && e.target && e.target.name === 'ec_discountcode') clean(e.target); } catch (x) {} }, true);
    function check(code) {
      return new Promise(function (resolve) {
        try {
          var D = window.CAFE24.SHOP_FRONT_ORDERFORM_DATA;
          window.EC$.ajax({ url: '/exec/front/discountcode/ajaxDiscountinfo', type: 'POST',
            data: { shop_no: window.CAFE24.SDE_SHOP_NUM, input_code: code, basketProductOrderData: window.aBasketProductOrderData,
              memberData: { member_id: D.order.sMemberId, group_no: 0 }, totalProductPrice: D.order.fTotalProductPrice, basicProductAddSalePrice: D.order.fBasicProductAddSalePrice },
            success: function (res) { try { var r = typeof res === 'string' ? JSON.parse(res) : res; resolve(!!(r && r.code === 'success')); } catch (e) { resolve(false); } },
            error: function () { resolve(false); } });
        } catch (e) { resolve(false); }
      });
    }
    var tries = 0;
    (function wrap() {
      var app = window.discount_code_app;
      if (!app || typeof app.getDiscountInfo !== 'function') { if (++tries < 80) setTimeout(wrap, 250); return; }
      if (app.getDiscountInfo.__dnrb) return;
      var orig = app.getDiscountInfo;
      var w = function (code) {
        var self = this, s = String(code == null ? '' : code).replace(/\s+/g, ''), low = s.toLowerCase();
        if (low === s || !window.EC$) return orig.call(self, s);
        // 입력한 그대로 먼저 확인(대문자 코드도 있을 수 있음), 안 되면 소문자로
        check(s).then(function (ok) {
          if (ok) return orig.call(self, s);
          return check(low).then(function (ok2) {
            if (!ok2) return orig.call(self, s); // 둘 다 안 되면 카페24 안내 그대로
            inputs().forEach(function (i) { i.value = low; });
            track('o_dc_fix', { k: 'lower' });
            return orig.call(self, low);
          });
        });
      };
      w.__dnrb = true;
      app.getDiscountInfo = w;
    })();
  }

  /* 9.12) 비회원 주문 정보 카드
   * 카페24는 비회원 주문조회 비밀번호·간편 회원가입을 배송지 영역 안에 두는데, 우리 배송지는 "배송지 입력" 창 안에 있어서
   * 창을 닫으면 비밀번호 칸이 숨겨져 "비밀번호를 입력하세요" 안내가 떠도 손님이 칸을 찾을 수 없다.
   * → 같은 주문서(form) 안에서 배송지 카드 바로 아래로 옮겨 따로 보이는 카드로 만든다(값·검사는 카페24 그대로). */
  function renderGuestInfo() {
    if (!isGuest()) return;
    var g = doc.getElementById('guest');
    var ship = $('#ec-jigsaw-area-shippingInfo');
    if (!g || !ship || !ship.parentNode || g.closest('.dnrb-guest-card')) return; // 없거나 이미 옮겼으면 그만
    var card = el('div', { 'class': 'dnrb-guest-card' });
    ship.parentNode.insertBefore(card, ship.nextSibling);
    card.appendChild(g);
    var pw = $('.ec-orderform-NoMemberPasswdRow', g);
    if (pw) {
      var h = $('.title h2', pw); if (h) h.textContent = '비회원 주문조회 비밀번호';
      var sub = el('p', { 'class': 'dnrb-guest-sub' }, '주문 내역을 확인할 때 필요해요.');
      var t = $('.title', pw); if (t) t.appendChild(sub);
      var pi = doc.getElementById('order_password'); if (pi) pi.setAttribute('placeholder', '비밀번호');
      var pc = doc.getElementById('order_password_confirm'); if (pc) pc.setAttribute('placeholder', '비밀번호 한 번 더');
    }
  }

  /* 9.15) 적립금 최대 사용 안내 문구 바꾸기
   * 카페24 기본 문구 "1회 구매시 적립금 최대 사용금액은 N원입니다." 의 N 은 정책 한도가 아니라
   * 이 손님이 이번 주문에 쓸 수 있는 최대 금액(보유 적립금 등)이라, 정책 한도처럼 읽히지 않게 바꾼다.
   * 카페24가 금액을 다시 채우면(같은 줄을 통째로 다시 씀) 그때마다 그 금액으로 다시 바꾼다. */
  function renderMileageMaxText() {
    var tpl = (cfg.points || {}).maxUseText;
    if (!tpl) return; // 비워 두면 카페24 원래 문구
    var li = doc.getElementById('mileage_max_limit'); if (!li) return;
    function paint() {
      var m = (li.textContent || '').match(/([\d,]+)\s*원/);
      if (!m) return; // 카페24가 아직 금액을 안 채웠으면 그대로 둔다
      setText(li, String(tpl).replace('{amount}', m[1] + '원'));
    }
    paint();
    watch(li, paint, { childList: true, subtree: true, characterData: true });
  }

  /* 9.2) 적립 요약: 결제 금액 아래 "이번 주문으로 N원 적립 예정" ---------- */
  function renderPointsSummary() {
    var pt = cfg.points || {};
    if (!pt.summary) return;
    var benefit = $('#ec-jigsaw-area-benefit'); var pay = $('#ec-jigsaw-area-payment');
    if (!benefit || !pay) return;
    var line = el('div', { 'class': 'dnrb-points-summary' });
    var total = $('.totalPay', pay) || $('.contents', pay);
    if (!total) return;
    if (pt.hideSection !== false) benefit.classList.add('dnrb-benefit-hidden'); // 적립 혜택 카드는 숨기고 요약 한 줄만 보여준다
    total.parentNode.insertBefore(line, total.nextSibling);
    function paint() {
      var src = $('#ec-jigsaw-title-benefit .txtStrong, #ec-jigsaw-heading-benefit', benefit) || $('.totalPay .txtEm', benefit);
      var amt = src ? parseWon(src.textContent) : 0;
      var hidden = benefit.classList.contains('displaynone');
      if (!amt || hidden) { line.style.display = 'none'; return; }
      setHtml(line, '<span>🪙</span><span>' + esc(String(pt.summaryText || '이번 주문으로 {amount} 적립 예정').replace('{amount}', fmtWon(amt) + '원')) + '</span>');
      line.style.display = '';
    }
    paint();
    watch(benefit, paint, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class', 'style'] });
  }

  /* 9.25) 비회원 로그인 유도: 비회원 주문서 맨 위 ---------- */
  function renderGuestNudge() {
    var g = cfg.guestNudge || {};
    if (!g.visible || !isGuest()) return;
    var order = $('#mCafe24Order'); if (!order) return;
    var ret = encodeURIComponent(location.pathname + location.search);
    var box = el('div', { 'class': 'dnrb-guest' });
    var body = el('div', { 'class': 'dnrb-guest-body' });
    if (g.title) body.appendChild(el('strong', null, esc(g.title)));
    if (g.body) body.appendChild(el('p', null, esc(g.body)));
    box.appendChild(el('div', { 'class': 'dnrb-guest-icon' }, '🔑'));
    box.appendChild(body);
    box.appendChild(el('a', { 'class': 'dnrb-guest-link', href: '/member/login.html?returnUrl=' + ret }, esc(g.linkText || '로그인하고 주문하기')));
    var first = $('.dnrb-timer', order);
    order.insertBefore(box, first ? first.nextSibling : order.firstElementChild);
  }

  /* 9.3) 무료배송 안내: "X원만 더 담으면 배송비 무료" / "무료배송 적용됨" ---------- */
  function renderFreeShipping() {
    var fs = cfg.freeShipping || {};
    var threshold = parseInt(fs.threshold, 10) || 0;
    if (!fs.visible || !threshold) return;
    var pay = $('#ec-jigsaw-area-payment'); var order = $('#mCafe24Order');
    if (!pay || !order) return;
    var box = el('div', { 'class': 'dnrb-freeship', role: 'status' });
    var after = $('#ec-jigsaw-area-orderProduct') || $('#ec-jigsaw-area-discount');
    if (after && after.parentNode === order) order.insertBefore(box, after.nextSibling); else order.insertBefore(box, pay);
    function rowAmount(re) {
      var rows = $$('tr', pay).filter(function (tr) { var th = $('th', tr); return th && re.test(th.textContent); });
      return rows.length ? parseWon($('td', rows[0]).textContent) : null;
    }
    function paint() {
      var product = rowAmount(/주문\s*상품|상품\s*금액/);
      if (product == null) { box.style.display = 'none'; return; }
      var discount = rowAmount(/할인\s*\/?\s*부가결제|할인/) || 0;
      var fee = rowAmount(/^\s*배송비/);
      var base = fs.basis === 'product' ? product : Math.max(0, product - discount);
      var gap = threshold - base;
      if (gap <= 0 || fee === 0) {
        if (!fs.doneText) { box.style.display = 'none'; return; }
        box.className = 'dnrb-freeship dnrb-freeship-done';
        setHtml(box, '<span class="dnrb-freeship-icon">✓</span><span>' + esc(fs.doneText) + '</span>');
        box.style.display = '';
        return;
      }
      var gapUnder = parseInt(fs.gapUnder, 10) || 0;
      if (gapUnder && gap > gapUnder) { box.style.display = 'none'; return; }
      var feeText = fee != null && fee > 0 ? fmtWon(fee) + '원' : '배송비';
      var text = esc(String(fs.text || '{gap}원만 더 담으면 배송비 {fee}이 무료예요').replace('{gap}', fmtWon(gap)).replace('{fee}', feeText).replace('{threshold}', fmtWon(threshold)));
      box.className = 'dnrb-freeship';
      setHtml(box, '<span class="dnrb-freeship-icon">🚚</span><span class="dnrb-freeship-text">' + text + '</span>' +
        (fs.linkToCart !== false ? '<a class="dnrb-freeship-link" href="/order/basket.html">' + esc(fs.linkText || '장바구니') + ' ›</a>' : ''));
      box.style.display = '';
    }
    paint();
    watch(pay, paint);
  }

  /* 9.5) 이용약관 동의: 제목 붙이고 "내용보기" → "자세히" --------------------- */
  function styleAgreement() {
    var area = $('#ec-jigsaw-area-agreement');
    if (!area) return;
    if (!$('.title', area) && !area.classList.contains('ec-base-fold')) {
      var t = el('div', { 'class': 'title' }); t.appendChild(el('h2', null, '이용약관동의'));
      area.insertBefore(t, area.firstChild);
    }
    $$('.agree .btnAgree, .agree .btnNormal', area).forEach(function (b) {
      if (/내용보기|보기|자세히/.test(b.textContent)) b.textContent = '자세히';
    });
    // 회원은 가입 때 약관에 동의했으므로 카페24가 약관 줄을 전부 숨긴다 → 빈 제목 카드도 숨긴다 (결제슉과 같은 모습).
    // 비회원처럼 카페24가 약관을 보여주면 다시 나타난다.
    function cafeHidden(e) {
      for (var n = e; n && n !== area; n = n.parentElement) { if (n.classList.contains('displaynone') || n.style.display === 'none') return true; }
      return false;
    }
    // 배송정보 제공방침 동의 · 청약철회방침 동의 줄은 보이지 않게 한다 (운영자 요청 2026-10-29).
    // 단, 카페24에서 [필수]로 켜 두면 숨기면 결제가 막히므로 그때는 그대로 보여준다.
    var HIDE_ROWS = /배송정보\s*제공방침|청약철회방침/;
    function rowRequired(li) { var t = $('.txtEm', li); return !!(t && /필수/.test(t.textContent) && !/선택/.test(t.textContent)); }
    function hideRows() {
      $$('li', area).forEach(function (li) {
        var want = HIDE_ROWS.test(li.textContent || '') && !rowRequired(li);
        if (li.classList.contains('dnrb-agree-row-hide') !== want) li.classList.toggle('dnrb-agree-row-hide', want);
      });
    }
    // 이용약관동의 카드는 비회원 주문서에서만 보인다 (회원은 가입 때 동의함).
    // 혹시 회원 주문서에 카페24가 체크해야 하는 약관을 띄우면(결제가 막히지 않도록) 그때만 보여준다.
    function memberNeedsCheck() {
      return $$('input[type="checkbox"]', area).some(function (c) {
        var li = c.closest('li'); if (!li || cafeHidden(li) || li.classList.contains('dnrb-agree-row-hide')) return false;
        return !c.disabled && !c.checked && rowRequired(li);
      });
    }
    function paintEmpty() {
      hideRows();
      var blocks = $$('.agreeArea, .agreeTextOnly', area);
      var empty = blocks.length ? blocks.every(cafeHidden) : false;
      var hide = empty || (!isGuest() && !memberNeedsCheck());
      if (area.classList.contains('dnrb-agree-empty') !== hide) area.classList.toggle('dnrb-agree-empty', hide);
    }
    paintEmpty();
    watch(area, paintEmpty, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'] });
  }

  /* 9.55) 배송지: 요약 카드 + "배송지 선택" 전체화면 레이어 + 신규 배송지 입력 ------------
   * 카페24 배송지 조각(최근 배송지 목록·직접입력 폼)은 그대로 둔 채 겉모습만 바꾼다.
   * - 요약 카드: 실제 제출되는 입력값(rname, rzipcode1, raddr1, raddr2, rphone2_[])을 읽어 보여준다
   * - 선택 레이어: 카페24 최근 배송지 목록(ul.shippingList li)을 우리 모양으로 다시 그리고,
   *   "선택"은 카페24 라디오를 눌러 주고, "수정"은 카페24 수정 버튼을 눌러 준다
   * - 신규 배송지: 카페24 "직접입력" 폼을 레이어 안에 그대로 보여준다 */
  function renderShippingCard() {
    var fold = $('#ec-jigsaw-area-shippingInfo'); if (!fold) return;
    var contents = $('.contents', fold); if (!contents) return;
    if ((cfg.shipping || {}).card === false) return;
    var F = function (n) { return $('[name="' + n + '"]', fold); };
    var fields = function () {
      var phone = $$('[name="rphone2_[]"]', fold).map(function (e) { return (e.value || '').trim(); }).filter(Boolean).join('-');
      if (!phone) phone = $$('[name="rphone1_[]"]', fold).map(function (e) { return (e.value || '').trim(); }).filter(Boolean).join('-');
      var g = function (n) { var e = F(n); return e ? (e.value || '').trim() : ''; };
      return { name: g('rname'), zip: g('rzipcode1') || g('rzipcode'), addr1: g('raddr1'), addr2: g('raddr2'), phone: phone };
    };
    fold.classList.add('dnrb-ship');

    // 요약 카드
    var card = el('div', { 'class': 'dnrb-ship-card' });
    contents.parentNode.insertBefore(card, contents);
    // 배송 메시지 선택은 카드 안에 둔다 (같은 form 안에서 옮기므로 제출에는 영향 없음)
    var msgSel = $('select[name="omessage_select"]', fold);
    var msgSeg = msgSel ? (msgSel.closest('.segment') || msgSel.parentNode) : null;
    var msgSlot = el('div', { 'class': 'dnrb-ship-msg' });
    var cardMain = el('div', { 'class': 'dnrb-ship-main', role: 'button', tabindex: '0' });
    card.appendChild(cardMain); card.appendChild(msgSlot);
    if (msgSeg) msgSlot.appendChild(msgSeg);

    // 레이어 머리글
    var head = el('div', { 'class': 'dnrb-ship-head' }, '<button type="button" class="dnrb-ship-back" aria-label="뒤로"></button><h3>배송지 선택</h3><span></span>');
    contents.insertBefore(head, contents.firstChild);
    // 우리 목록 + 신규 추가 버튼
    var listBox = el('div', { 'class': 'dnrb-ship-list' });
    head.parentNode.insertBefore(listBox, head.nextSibling);
    var doneBar = el('div', { 'class': 'dnrb-ship-done' }, '<button type="button" class="dnrb-ship-done-btn">입력 완료</button>');
    contents.appendChild(doneBar);

    var tabRecent = $('#ec-jigsaw-tab-shippingInfo-recentAddress a, #ec-jigsaw-tab-shippingInfo-recentAddress', fold);
    var tabNew = $('#ec-jigsaw-tab-shippingInfo-newAddress a, #ec-jigsaw-tab-shippingInfo-newAddress', fold);
    function recentItems() {
      return $$('ul.shippingList li, li[module="Order_DeliveryList"]', fold).map(function (li) {
        var radio = $('input[type="radio"]', li); if (!radio) return null;
        var name = ($('.name', li) || {}).textContent || '';
        var addr = ($('.address', li) || {}).textContent || '';
        // 비회원 등 저장된 배송지가 없으면 카페24가 빈 틀(이름·주소 없음)만 남겨 둔다 → 목록에서 뺀다
        if (!radio.value || !(name.trim() || addr.replace(/[\[\]\s]/g, ''))) return null;
        var dds = $$('dl.contact dd', li).map(function (d) { return d.textContent.trim(); }).filter(Boolean);
        var modify = $('button[id*="modify"], .btnText', li);
        return { li: li, radio: radio, name: name.replace(/\s+/g, ' ').trim(), addr: addr.replace(/\s+/g, ' ').replace(/^\[|\]/g, function (m) { return m === '[' ? '(' : ')'; }).trim(), phone: dds[0] || '', modify: modify };
      }).filter(Boolean);
    }
    var mode = null;
    function open(m) {
      mode = m;
      fold.classList.add('dnrb-ship-open'); fold.classList.toggle('dnrb-ship-mode-new', m === 'new'); fold.classList.toggle('dnrb-ship-mode-list', m === 'list');
      doc.documentElement.classList.add('dnrb-noscroll');
      $('h3', head).textContent = m === 'new' ? '배송지 입력' : '배송지 선택';
      if (m === 'new') { if (tabNew) tabNew.click(); var first = F('rname'); if (first && !first.value) setTimeout(function () { try { first.focus(); } catch (e) {} }, 50); }
      else paintList();
      contents.scrollTop = 0;
    }
    function close() {
      fold.classList.remove('dnrb-ship-open', 'dnrb-ship-mode-new', 'dnrb-ship-mode-list');
      doc.documentElement.classList.remove('dnrb-noscroll');
      paintCard();
    }
    function paintList() {
      var items = recentItems();
      var html = '<button type="button" class="dnrb-ship-add">＋ 신규 배송지 추가</button>';
      if (!items.length) html += '<p class="dnrb-ship-empty">저장된 배송지가 없어요. 새 배송지를 추가해 주세요.</p>';
      listBox.innerHTML = html;
      items.forEach(function (it, i) {
        var card = el('div', { 'class': 'dnrb-ship-item' + (it.radio.checked ? ' on' : '') });
        card.innerHTML = '<div class="dnrb-ship-item-name"><span class="chk">✓</span>' + esc(it.name) + '</div>' +
          '<div class="dnrb-ship-item-phone">' + esc(it.phone) + '</div>' +
          '<div class="dnrb-ship-item-addr">' + esc(it.addr) + '</div>' +
          '<div class="dnrb-ship-item-btns">' + (it.modify ? '<button type="button" class="dnrb-ship-edit">수정</button>' : '') + '<button type="button" class="dnrb-ship-pick">선택</button></div>';
        $('.dnrb-ship-pick', card).addEventListener('click', function (e) { e.stopPropagation(); if (tabRecent) tabRecent.click(); it.radio.click(); setTimeout(close, 80); });
        var ed = $('.dnrb-ship-edit', card); if (ed) ed.addEventListener('click', function (e) { e.stopPropagation(); it.modify.click(); });
        card.addEventListener('click', function () { if (tabRecent) tabRecent.click(); it.radio.click(); setTimeout(close, 80); });
        listBox.appendChild(card);
      });
      $('.dnrb-ship-add', listBox).addEventListener('click', function () { open('new'); });
    }
    function paintCard() {
      var f = fields();
      var has = !!(f.name || f.addr1);
      card.classList.toggle('dnrb-ship-empty-state', !has);
      if (!has) {
        setHtml(cardMain, '<div class="dnrb-ship-need">배송지 입력이 필요합니다.</div><button type="button" class="dnrb-ship-enter">배송지 입력 <b>＋</b></button>');
        $('.dnrb-ship-enter', cardMain).addEventListener('click', function (e) { e.stopPropagation(); open(recentItems().length ? 'list' : 'new'); });
      } else {
        setHtml(cardMain, '<div class="dnrb-ship-line1"><b>' + esc(f.name) + '</b>' + (f.phone ? '<span class="sep"></span><span>' + esc(f.phone) + '</span>' : '') + '</div>' +
          '<div class="dnrb-ship-line2">' + (f.zip ? '(' + esc(f.zip) + ') ' : '') + esc(f.addr1) + (f.addr2 ? ' ' + esc(f.addr2) : '') + '</div><span class="dnrb-ship-chev"></span>');
      }
      msgSlot.style.display = has ? '' : 'none';
    }
    cardMain.addEventListener('click', function () { if (card.classList.contains('dnrb-ship-empty-state')) return; open(recentItems().length ? 'list' : 'new'); });
    cardMain.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); cardMain.click(); } });
    $('.dnrb-ship-back', head).addEventListener('click', function () { if (mode === 'new' && recentItems().length) open('list'); else close(); });
    $('.dnrb-ship-done-btn', doneBar).addEventListener('click', function () {
      var f = fields();
      if (!f.name) { window.dnrbToast('받는사람을 입력해 주세요'); return; }
      if (!f.addr1) { window.dnrbToast('주소를 입력해 주세요'); return; }
      if (!f.phone || f.phone.replace(/\D/g, '').length < 9) { window.dnrbToast('휴대전화 번호를 입력해 주세요'); return; }
      close();
    });
    // 레이어 안에서 Esc 로 닫기
    doc.addEventListener('keydown', function (e) { if (e.key === 'Escape' && fold.classList.contains('dnrb-ship-open')) close(); });
    paintCard();
    // 카페24가 값을 바꾸면(최근 배송지 선택, 주소검색 완료 등) 카드도 따라간다
    fold.addEventListener('change', function () { setTimeout(paintCard, 50); });
    watch(contents, paintCard, { childList: true, subtree: true, attributes: true, attributeFilter: ['value', 'class', 'style'] });
  }

  /* 9.58) 자동 할인 상세: 카페24 할인 내역 표(#auto_discount_layer)에서 보이는 줄만 읽어 레이어로 ---------- */
  function openAutoDiscountLayer() {
    var src = $('#auto_discount_layer');
    var rows = src ? $$('tbody tr', src).filter(function (tr) { return !tr.classList.contains('displaynone') && tr.offsetParent !== null || (!tr.classList.contains('displaynone') && !src.offsetParent); }) : [];
    var items = rows.map(function (tr) { var th = $('th', tr), td = $('td', tr); return th && td ? { name: th.textContent.trim(), amount: td.textContent.replace(/\s+/g, ' ').trim() } : null; }).filter(function (x) { return x && parseWon(x.amount) > 0; });
    var total = src ? ($('.totalPay .txtStrong, .totalPay strong', src) || {}).textContent : '';
    var layer = $('#dnrbAutoLayer');
    if (!layer) {
      layer = el('div', { id: 'dnrbAutoLayer', 'class': 'dnrb-agree-layer', role: 'dialog', 'aria-modal': 'true' },
        '<div class="dnrb-agree-backdrop"></div><div class="dnrb-agree-panel dnrb-auto-panel"><div class="dnrb-agree-head"><h3>자동 할인 내역</h3><button type="button" class="dnrb-agree-close" aria-label="닫기">✕</button></div><div class="dnrb-agree-body"></div><div class="dnrb-agree-foot"><button type="button" class="dnrb-agree-ok">닫기</button></div></div>');
      doc.body.appendChild(layer);
      var close = function () { layer.classList.remove('show'); doc.documentElement.classList.remove('dnrb-noscroll'); };
      $('.dnrb-agree-backdrop', layer).addEventListener('click', close);
      $('.dnrb-agree-close', layer).addEventListener('click', close);
      $('.dnrb-agree-ok', layer).addEventListener('click', close);
      doc.addEventListener('keydown', function (e) { if (e.key === 'Escape' && layer.classList.contains('show')) close(); });
    }
    var body = $('.dnrb-agree-body', layer);
    var html = '<p class="dnrb-auto-desc">회원 등급·신상품·기간·세트 할인처럼 쇼핑몰이 자동으로 적용한 할인이에요.</p>';
    if (items.length) {
      html += '<ul class="dnrb-auto-list">' + items.map(function (i) { return '<li><span>' + esc(i.name) + '</span><b>-' + esc(i.amount.replace(/^-/, '')) + '</b></li>'; }).join('') + '</ul>';
      if (total) html += '<div class="dnrb-auto-total"><span>자동 할인 합계</span><b>' + esc(String(total).trim().replace(/^-/, '-')) + '</b></div>';
    } else html += '<p class="dnrb-agree-loading">적용된 자동 할인이 없어요.</p>';
    body.innerHTML = html;
    layer.classList.add('show'); doc.documentElement.classList.add('dnrb-noscroll');
  }

  /* 9.6) 약관 "자세히": 새 창 대신 페이지 안 레이어로 보여준다 ---------------------
   * 카페24 기본 동작은 viewMallAgree() 등이 window.open(약관 페이지) 를 부르는 것.
   * 약관 버튼을 누른 직후 1초 동안만 window.open 을 가로채 같은 주소를 레이어에 띄운다. */
  function setupAgreementLayer() {
    var area = $('#ec-jigsaw-area-agreement'); if (!area) return;
    if ((cfg.agreement || {}).layer === false) return;
    var armedUntil = 0;
    var origOpen = window.open;
    area.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('.btnAgree, .btnNormal, a[onclick*="view"], button[onclick*="view"]') : null;
      if (b && area.contains(b)) armedUntil = Date.now() + 1000;
    }, true);
    window.open = function (url, name, feats) {
      try {
        if (Date.now() < armedUntil && url && /agreement|payment_agree|protected\/order|preview-terms/.test(String(url))) {
          armedUntil = 0; openAgreementLayer(String(url)); return null;
        }
      } catch (err) { log(err); }
      return origOpen.apply(window, arguments);
    };
  }
  function openAgreementLayer(url) {
    var layer = $('#dnrbAgreeLayer');
    if (!layer) {
      layer = el('div', { id: 'dnrbAgreeLayer', 'class': 'dnrb-agree-layer', role: 'dialog', 'aria-modal': 'true' },
        '<div class="dnrb-agree-backdrop"></div><div class="dnrb-agree-panel"><div class="dnrb-agree-head"><h3></h3><button type="button" class="dnrb-agree-close" aria-label="닫기">✕</button></div><div class="dnrb-agree-body"></div><div class="dnrb-agree-foot"><button type="button" class="dnrb-agree-ok">닫기</button></div></div>');
      doc.body.appendChild(layer);
      var close = function () { layer.classList.remove('show'); doc.documentElement.classList.remove('dnrb-noscroll'); };
      $('.dnrb-agree-backdrop', layer).addEventListener('click', close);
      $('.dnrb-agree-close', layer).addEventListener('click', close);
      $('.dnrb-agree-ok', layer).addEventListener('click', close);
      doc.addEventListener('keydown', function (e) { if (e.key === 'Escape' && layer.classList.contains('show')) close(); });
    }
    var head = $('.dnrb-agree-head h3', layer), body = $('.dnrb-agree-body', layer);
    head.textContent = '약관'; body.innerHTML = '<p class="dnrb-agree-loading">약관 내용을 불러오는 중…</p>';
    layer.classList.add('show'); doc.documentElement.classList.add('dnrb-noscroll');
    body.scrollTop = 0;
    fetch(url, { credentials: 'same-origin' }).then(function (r) { return r.text(); }).then(function (html) {
      var d = new DOMParser().parseFromString(html, 'text/html');
      var box = d.querySelector('.agreementArea, .agreementAreas, .xans-order-agreement, #popup') || d.body;
      var h1 = box.querySelector('h1, h2') || d.querySelector('h1');
      var cont = box.querySelector('.wrap') || box;
      if (h1) { head.textContent = (h1.textContent || '').trim() || '약관'; h1.remove(); }
      $$('script, style, link, iframe, form > input[type="hidden"], button', cont).forEach(function (n) { n.remove(); });
      body.innerHTML = '';
      var frag = doc.createElement('div'); frag.className = 'dnrb-agree-content';
      // 글자만 안전하게 옮긴다 (스크립트·이벤트 속성 제거)
      frag.innerHTML = cont.innerHTML.replace(/\son\w+="[^"]*"/g, '').replace(/\son\w+='[^']*'/g, '');
      body.appendChild(frag);
    }).catch(function () {
      body.innerHTML = '<p class="dnrb-agree-loading">약관 내용을 불러오지 못했어요. 잠시 후 다시 눌러주세요.</p>';
    });
  }

  /* 10) PC 2단 배치용 묶음 ------------------------------------------------ */
  function wrapSide() {
    var order = $('#mCafe24Order'); if (!order) return;
    var pay = $('#ec-jigsaw-area-payment'), agree = $('#ec-jigsaw-area-agreement'), fix = $('#orderFixItem');
    if (!pay || !fix) return;
    var side = el('div', { 'class': 'dnrb-side' });
    var anchor = $('#ec-jigsaw-area-benefit') || $('#ec-jigsaw-area-paymethod');
    if (anchor && anchor.parentNode === order) order.insertBefore(side, anchor.nextSibling); else order.appendChild(side);
    side.appendChild(pay); if (agree) side.appendChild(agree); side.appendChild(fix);
  }

  /* 11) 토스트 ----------------------------------------------------------- */
  window.dnrbToast = function (msg, ms) {
    var t = $('.dnrb-toast') || doc.body.appendChild(el('div', { 'class': 'dnrb-toast' }));
    t.textContent = msg; t.classList.add('show');
    clearTimeout(t._t); t._t = setTimeout(function () { t.classList.remove('show'); }, ms || 2200);
  };

  function init() {
    try { applyTheme(); } catch (e) { log(e); }
    var steps = [renderLogo, styleAgreement, setupAgreementLayer, renderShippingCard, renderGuestInfo, wrapSide, renderPaymethods, fillPayerName, renderBenefitMsgs, renderInstallment, renderNotices, renderPromotion, renderCoupon, collapseDiscountCode, fixDiscountCodeInput, renderMileageMaxText, renderPointsSummary, renderFreeShipping, renderTimer, renderGuestNudge];
    steps.forEach(function (fn) { try { fn(); } catch (e) { log(fn.name, e); } });
    doc.documentElement.classList.add('dnrb-ready');
    if (/\/order\/orderform/.test(location.pathname)) loadTracker();
    log('ready', VER);
  }
  if (cfg.enabled === false) { log('disabled by config'); window.DNRB_PAY = { version: VER, config: cfg, disabled: true }; return; }
  applyTheme(); // 깜빡임 방지: 색/모드 클래스는 가능한 한 빨리
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init); else init();
  window.DNRB_PAY = { version: VER, config: cfg, rerender: init, openCouponLayer: openCouponLayer, closeCouponLayer: closeCouponLayer, openAgreementLayer: openAgreementLayer };
})();
