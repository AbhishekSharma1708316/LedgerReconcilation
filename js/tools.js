/* ═══════════════════════════════════════════════════════════════
   RECONCILER AI — "OBSIDIAN" · TOOLS UTILITIES
   No dependencies at load. jsPDF is fetched lazily, only if the
   user actually generates a demand notice. Nothing a visitor
   types ever leaves the browser.
═══════════════════════════════════════════════════════════════ */
(function (global) {
  "use strict";

  /* ── numbers ─────────────────────────────────────────────── */
  var fmt0 = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
  var fmt2 = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2, minimumFractionDigits: 2 });

  function inr(n, dec) {
    if (n === null || n === undefined || isNaN(n)) return "\u20B90";
    return "\u20B9" + (dec ? fmt2.format(n) : fmt0.format(Math.round(n)));
  }
  // PDF-safe: jsPDF's built-in fonts are WinAnsi and have no U+20B9 glyph.
  function rs(n) { return "Rs. " + fmt0.format(Math.round(n)); }

  function num(v) {
    if (v === null || v === undefined) return 0;
    var n = parseFloat(String(v).replace(/[^0-9.\-]/g, ""));
    return isNaN(n) ? 0 : n;
  }
  function pct(n, d) {
    var k = d === undefined ? 2 : d;
    return (Math.round(n * Math.pow(10, k)) / Math.pow(10, k)) + "%";
  }
  function val(id) { var e = document.getElementById(id); return e ? num(e.value) : 0; }
  function raw(id) { var e = document.getElementById(id); return e ? e.value.trim() : ""; }

  /* ── dates ───────────────────────────────────────────────── */
  function parseDate(s) {
    if (!s) return null;
    var p = String(s).split("-");
    if (p.length !== 3) return null;
    var d = new Date(+p[0], +p[1] - 1, +p[2]);
    return isNaN(d.getTime()) ? null : d;
  }
  var MON = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  function fmtDate(d) { return d ? d.getDate() + " " + MON[d.getMonth()] + " " + d.getFullYear() : "\u2014"; }
  function toISO(d) {
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") +
           "-" + String(d.getDate()).padStart(2, "0");
  }
  function addDays(d, n) { var r = new Date(d.getTime()); r.setDate(r.getDate() + n); return r; }
  // 31 Jan + 1 month = 28 Feb, not 3 Mar
  function addMonths(d, n) {
    var r = new Date(d.getFullYear(), d.getMonth() + n, 1);
    var last = new Date(r.getFullYear(), r.getMonth() + 1, 0).getDate();
    r.setDate(Math.min(d.getDate(), last));
    return r;
  }
  function daysBetween(a, b) { return Math.round((b.getTime() - a.getTime()) / 86400000); }
  // Calendar months touched, both ends inclusive — the TRACES convention
  // for TDS interest, where any part of a month counts as a whole month.
  function monthsInclusive(f, t) {
    if (!f || !t || t < f) return 0;
    return (t.getFullYear() - f.getFullYear()) * 12 + (t.getMonth() - f.getMonth()) + 1;
  }
  function today() { var n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); }
  function fyOf(d) {
    if (!d) return "\u2014";
    var y = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1;
    return y + "-" + String((y + 1) % 100).padStart(2, "0");
  }

  /* ── MSMED compound interest, monthly rests ──────────────── */
  // Compounds over whole months from the appointed day, then
  // pro-rates the remaining part month by simple interest.
  function msmedInterest(principal, appointedDay, endDate, annualRate) {
    var m = (annualRate / 100) / 12, k = 0, cur = new Date(appointedDay.getTime());
    while (addMonths(cur, 1) <= endDate) { cur = addMonths(cur, 1); k++; }
    var tail = daysBetween(cur, endDate);
    var span = daysBetween(cur, addMonths(cur, 1));
    var amt = principal * Math.pow(1 + m, k);
    if (tail > 0) amt = amt * (1 + m * (tail / span));
    return { amount: amt, interest: amt - principal, months: k, tailDays: tail };
  }

  /* ── DOM ─────────────────────────────────────────────────── */
  function el(id) { return document.getElementById(id); }
  function setHTML(id, h) { var n = el(id); if (n) n.innerHTML = h; }
  function show(id, on) { var n = el(id); if (n) n.hidden = !on; }
  function row(k, v, cls) {
    return '<div class="tr ' + (cls || "") + '"><span class="k">' + k +
           '</span><span class="v">' + v + "</span></div>";
  }
  function stat(k, v, ac) {
    return '<div class="tstat"><div class="k">' + k + '</div><div class="v' +
           (ac ? " ac" : "") + '">' + v + "</div></div>";
  }
  function pill(t, kind) { return '<span class="pill ' + (kind || "ok") + '">' + t + "</span>"; }

  function segment(id, onChange) {
    var c = el(id);
    if (!c) return;
    c.addEventListener("click", function (e) {
      var b = e.target.closest("button");
      if (!b) return;
      Array.prototype.forEach.call(c.querySelectorAll("button"), function (x) {
        x.setAttribute("aria-pressed", String(x === b));
      });
      onChange(b.dataset.value);
    });
  }
  function segValue(id) {
    var c = el(id); if (!c) return null;
    var b = c.querySelector('button[aria-pressed="true"]');
    return b ? b.dataset.value : null;
  }

  // Results stay hidden behind the Calculate button until first run,
  // then track input changes live.
  function wireCalc(rootId, btnId, fn) {
    var root = el(rootId), btn = el(btnId), live = false;
    if (!root) return;
    function run() { fn(); live = true; }
    if (btn) btn.addEventListener("click", run);
    ["input", "change"].forEach(function (ev) {
      root.addEventListener(ev, function () { if (live) fn(); });
    });
    root.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && e.target.tagName === "INPUT") { e.preventDefault(); run(); }
    });
  }

  function actions() {
    return '<div class="tacts">' +
      '<button class="btn btn-line btn-sm" type="button" id="btnPrint">Print / save as PDF</button>' +
      '<button class="btn btn-line btn-sm" type="button" id="btnCSV">Download CSV</button></div>';
  }
  function wire(filename, rows) {
    var p = el("btnPrint"), c = el("btnCSV");
    if (p) p.onclick = function () { global.print(); };
    if (c) c.onclick = function () { downloadCSV(filename, [["Particulars", "Value"]].concat(rows)); };
  }

  function downloadCSV(filename, rows) {
    var csv = rows.map(function (r) {
      return r.map(function (c) {
        var s = String(c === null || c === undefined ? "" : c);
        return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
      }).join(",");
    }).join("\n");
    var url = URL.createObjectURL(new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" }));
    var a = document.createElement("a");
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  /* ── jsPDF, loaded only on demand ────────────────────────── */
  var pdfPromise = null;
  function loadPDF() {
    if (pdfPromise) return pdfPromise;
    pdfPromise = new Promise(function (res, rej) {
      if (global.jspdf && global.jspdf.jsPDF) return res(global.jspdf.jsPDF);
      // Vendored locally, like three.js — no CDN dependency, works offline.
      var s = document.createElement("script");
      s.src = "../js/jspdf.min.js";
      s.onload = function () {
        (global.jspdf && global.jspdf.jsPDF) ? res(global.jspdf.jsPDF) : rej(new Error("jsPDF missing"));
      };
      s.onerror = function () { rej(new Error("could not load PDF library")); };
      document.head.appendChild(s);
    });
    return pdfPromise;
  }

  /* ── MSMED demand notice ─────────────────────────────────── */
  // Pre-litigation demand. The MSMED Act prescribes no statutory
  // form, so this is a commercial notice, not an advocate's notice.
  function demandNotice(jsPDF, o) {
    var d = new jsPDF({ unit: "mm", format: "a4" });
    var W = 210, L = 22, R = 22, CW = W - L - R, y = 0;

    function hr(yy) { d.setDrawColor(180); d.setLineWidth(0.2); d.line(L, yy, W - R, yy); }
    function para(txt, after) {
      d.setFont("times", "normal"); d.setFontSize(10.5);
      d.splitTextToSize(txt, CW).forEach(function (ln) {
        if (y > 272) { d.addPage(); y = 25; }
        d.text(ln, L, y); y += 4.8;
      });
      y += (after === undefined ? 2.6 : after);
    }

    // letterhead
    y = 20;
    d.setFont("times", "bold"); d.setFontSize(15);
    d.text(o.senderName.toUpperCase(), L, y); y += 5.5;
    d.setFont("times", "normal"); d.setFontSize(9.5); d.setTextColor(70);
    if (o.senderAddress) {
      d.splitTextToSize(o.senderAddress, CW * 0.62).forEach(function (l) { d.text(l, L, y); y += 4.2; });
    }
    if (o.udyam) { d.text("Udyam Registration No.: " + o.udyam, L, y); y += 4.2; }
    if (o.senderEmail) { d.text("Email: " + o.senderEmail, L, y); y += 4.2; }
    d.setTextColor(0);
    y += 2; hr(y); y += 7;

    d.setFontSize(10);
    d.text("Ref: " + o.ref, L, y);
    d.text("Date: " + fmtDate(o.noticeDate), W - R, y, { align: "right" });
    y += 9;

    d.setFontSize(10.5);
    d.text("To,", L, y); y += 5;
    d.setFont("times", "bold"); d.text(o.buyerName, L, y); y += 5;
    d.setFont("times", "normal");
    if (o.buyerAddress) {
      d.splitTextToSize(o.buyerAddress, CW * 0.6).forEach(function (l) { d.text(l, L, y); y += 4.6; });
    }
    y += 6;

    d.setFont("times", "bold"); d.setFontSize(11.5);
    d.text("NOTICE OF DEMAND FOR PAYMENT OF OUTSTANDING DUES", W / 2, y, { align: "center" }); y += 5.5;
    d.setFontSize(9.5);
    d.text("Under Sections 15, 16 and 18 of the Micro, Small and Medium Enterprises", W / 2, y, { align: "center" }); y += 4.5;
    d.text("Development Act, 2006", W / 2, y, { align: "center" }); y += 4;
    hr(y); y += 8;

    d.setFont("times", "bold"); d.setFontSize(10.5);
    d.splitTextToSize("Subject: Demand for payment of " + rs(o.principal) +
      " together with statutory interest of " + rs(o.interest) +
      " payable under Section 16 of the MSMED Act, 2006" +
      (o.invoiceNo ? " \u2014 Invoice No. " + o.invoiceNo : ""), CW)
      .forEach(function (l) { d.text(l, L, y); y += 5; });
    y += 5;

    para("Dear Sir / Madam,", 4);

    para("1.  We are a " + o.enterpriseClass + " Enterprise registered under the Micro, Small and Medium " +
      "Enterprises Development Act, 2006" + (o.udyam ? ", bearing Udyam Registration No. " + o.udyam : "") +
      ". Our registration was valid and subsisting on the date of the transaction referred to below.");

    para("2.  Pursuant to your order, we supplied goods / rendered services to you" +
      (o.invoiceNo ? " and raised Invoice No. " + o.invoiceNo : "") +
      (o.invoiceDate ? " dated " + fmtDate(o.invoiceDate) : "") +
      " for a sum of " + rs(o.principal) + ". The said goods / services were accepted by you on " +
      fmtDate(o.acceptDate) + ", no written objection having been raised within fifteen days of delivery.");

    para("3.  In terms of Section 15 of the said Act, the amount became payable " +
      (o.hasAgreement
        ? "on or before " + fmtDate(o.dueDate) + ", being the credit period agreed in writing between the " +
          "parties. Section 15 caps any such agreed period at forty-five days, and any stipulation to the " +
          "contrary is void to that extent."
        : "within fifteen days of the date of acceptance, that is, on or before " + fmtDate(o.dueDate) +
          ", there being no written agreement between the parties as to the period of credit.") +
      " The appointed day for the purposes of the Act is accordingly " + fmtDate(o.appointedDay) + ".");

    para("4.  Despite the aforesaid, the amount has " + (o.paid
      ? "been paid only on " + fmtDate(o.payDate) + ", that is, after a delay of " + o.delayDays +
        " days beyond the date on which it fell due."
      : "not been paid to date. As on " + fmtDate(o.noticeDate) + ", a delay of " + o.delayDays +
        " days has elapsed, and interest continues to accrue."));

    para("5.  Under Section 16 of the said Act you are liable, notwithstanding anything contained in any " +
      "agreement between us or in any law for the time being in force, to pay compound interest with monthly " +
      "rests at three times the bank rate notified by the Reserve Bank of India. The bank rate presently in " +
      "force being " + o.bankRate + "% per annum, the applicable rate is " + (o.bankRate * 3).toFixed(2) +
      "% per annum. The computation is set out below.");

    y += 2;

    var rows = [
      ["Principal amount outstanding", rs(o.principal)],
      ["Date of acceptance / deemed acceptance", fmtDate(o.acceptDate)],
      ["Credit period applicable", o.creditDays + " days"],
      ["Appointed day (interest runs from)", fmtDate(o.appointedDay)],
      [o.paid ? "Date of payment" : "Computed up to", fmtDate(o.paid ? o.payDate : o.noticeDate)],
      ["Period of delay", o.delayDays + " days"],
      ["Rate under Section 16", (o.bankRate * 3).toFixed(2) + "% p.a., compounded monthly"],
      ["Interest payable", rs(o.interest)]
    ];
    var rh = 6.4, th = rows.length * rh + rh;
    if (y + th + 20 > 272) { d.addPage(); y = 25; }

    d.setFillColor(242, 242, 242); d.rect(L, y, CW, rh, "F");
    d.setDrawColor(150); d.setLineWidth(0.25); d.rect(L, y, CW, th);
    d.setFont("times", "bold"); d.setFontSize(9.5);
    d.text("PARTICULARS", L + 3, y + 4.4);
    d.text("AMOUNT / DETAIL", W - R - 3, y + 4.4, { align: "right" });
    y += rh;

    d.setFont("times", "normal");
    rows.forEach(function (r, i) {
      if (i === rows.length - 1) {
        d.setFillColor(250, 250, 250); d.rect(L, y, CW, rh, "F");
        d.setFont("times", "bold");
      }
      d.text(r[0], L + 3, y + 4.4);
      d.text(String(r[1]), W - R - 3, y + 4.4, { align: "right" });
      d.setDrawColor(205); d.setLineWidth(0.15);
      if (i < rows.length - 1) d.line(L, y + rh, W - R, y + rh);
      y += rh; d.setFont("times", "normal");
    });

    d.setDrawColor(60); d.setLineWidth(0.5); d.rect(L, y, CW, 8);
    d.setFont("times", "bold"); d.setFontSize(10.5);
    d.text("TOTAL AMOUNT NOW DUE AND PAYABLE", L + 3, y + 5.4);
    d.text(rs(o.principal + o.interest), W - R - 3, y + 5.4, { align: "right" });
    y += 14;

    para("6.  We call upon you to pay the aforesaid sum of " + rs(o.principal + o.interest) + " within " +
      o.demandDays + " days of receipt of this notice, failing which we shall be constrained to make a " +
      "reference to the Micro and Small Enterprises Facilitation Council under Section 18 of the said Act " +
      "through the MSME Samadhaan portal, and to pursue such further remedies as are available to us in law, " +
      "entirely at your risk as to costs and consequences.");

    para("7.  Your attention is drawn to Section 24 of the said Act, by which Sections 15 to 23 have effect " +
      "notwithstanding anything inconsistent contained in any other law for the time being in force; and to " +
      "Section 22, which requires disclosure of amounts remaining unpaid to any supplier as at the end of " +
      "each accounting year in your annual statement of accounts.");

    para("8.  This notice is issued without prejudice to any other right, claim or remedy available to us, " +
      "all of which are expressly reserved.", 8);

    if (y > 248) { d.addPage(); y = 25; }
    d.setFont("times", "normal"); d.setFontSize(10.5);
    d.text("Yours faithfully,", L, y); y += 14;
    d.setFont("times", "bold"); d.text("For " + o.senderName, L, y); y += 12;
    d.setDrawColor(120); d.setLineWidth(0.25); d.line(L, y, L + 55, y); y += 4.5;
    d.setFont("times", "normal"); d.setFontSize(9.5);
    d.text("Authorised Signatory", L, y);

    var pages = d.internal.getNumberOfPages();
    for (var p = 1; p <= pages; p++) {
      d.setPage(p);
      d.setFont("times", "italic"); d.setFontSize(7.5); d.setTextColor(130);
      d.text("Computed with the free MSME interest calculator at reconcilerai.com/tools \u2014 " +
             "review before issue.", L, 288);
      d.text("Page " + p + " of " + pages, W - R, 288, { align: "right" });
      d.setTextColor(0);
    }
    return d;
  }

  function generateNotice(o, onStatus) {
    onStatus = onStatus || function () {};
    onStatus("loading");
    return loadPDF().then(function (jsPDF) {
      var doc = demandNotice(jsPDF, o);
      var name = "demand-notice-" + (o.invoiceNo || "msme").replace(/[^A-Za-z0-9-]/g, "") + ".pdf";
      doc.save(name);
      onStatus("done");
    }).catch(function (e) {
      onStatus("error", e && e.message);
    });
  }

  global.RT = {
    inr: inr, rs: rs, num: num, pct: pct, val: val, raw: raw,
    parseDate: parseDate, fmtDate: fmtDate, toISO: toISO, addDays: addDays,
    addMonths: addMonths, daysBetween: daysBetween, monthsInclusive: monthsInclusive,
    today: today, fyOf: fyOf, msmedInterest: msmedInterest,
    el: el, setHTML: setHTML, show: show, row: row, stat: stat, pill: pill,
    segment: segment, segValue: segValue, wireCalc: wireCalc,
    actions: actions, wire: wire, downloadCSV: downloadCSV,
    generateNotice: generateNotice
  };
})(window);
