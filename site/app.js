(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const SVGNS = "http://www.w3.org/2000/svg";
  const DAY = 86400000;
  const fmt = new Intl.NumberFormat("en");
  const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
  const dShort = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" });
  const dLong = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  const dMonthYear = new Intl.DateTimeFormat("en", { month: "short", year: "numeric", timeZone: "UTC" });
  const dMonth = new Intl.DateTimeFormat("en", { month: "short", timeZone: "UTC" });

  const MERGE_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5.45 5.154A4.25 4.25 0 0 0 9.25 7.5h1.378a2.251 2.251 0 1 1 0 1.5H9.25A5.734 5.734 0 0 1 5 7.123v3.505a2.25 2.25 0 1 1-1.5 0V5.372a2.25 2.25 0 1 1 1.95-.218ZM4.25 13.5a.75.75 0 1 0 0-1.5.75.75 0 0 0 0 1.5Zm8.5-4.5a.75.75 0 1 0 0-1.5.75.75 0 0 0 0 1.5ZM5 3.25a.75.75 0 1 0 0 .005V3.25Z"/></svg>';
  const OPEN_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M1.5 3.25a2.25 2.25 0 1 1 3 2.122v5.256a2.251 2.251 0 1 1-1.5 0V5.372A2.25 2.25 0 0 1 1.5 3.25Zm5.677-.177L9.573.677A.25.25 0 0 1 10 .854V2.5h1A2.5 2.5 0 0 1 13.5 5v5.628a2.251 2.251 0 1 1-1.5 0V5a1 1 0 0 0-1-1h-1v1.646a.25.25 0 0 1-.427.177L7.177 3.427a.25.25 0 0 1 0-.354ZM3.75 2.5a.75.75 0 1 0 0 1.5.75.75 0 0 0 0-1.5Zm0 9.5a.75.75 0 1 0 0 1.5.75.75 0 0 0 0-1.5Zm8.25.75a.75.75 0 1 0 1.5 0 .75.75 0 0 0-1.5 0Z"/></svg>';

  const state = { q: "", project: "", status: "", limit: 40, showAllProjects: false };
  let DATA, REPOS, MERGED;

  /* ---------- theme ---------- */
  $("theme-toggle").addEventListener("click", () => {
    const root = document.documentElement;
    const current = root.dataset.theme || (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark");
    const next = current === "light" ? "dark" : "light";
    root.dataset.theme = next;
    try { localStorage.setItem("theme", next); } catch (e) { /* storage may be blocked */ }
  });

  /* ---------- tooltip ---------- */
  const tip = $("tip");
  function showTip(html, x, y) {
    tip.innerHTML = html;
    tip.hidden = false;
    const r = tip.getBoundingClientRect();
    let left = x + 14, top = y - r.height - 12;
    if (left + r.width > innerWidth - 8) left = x - r.width - 14;
    if (top < 8) top = y + 16;
    tip.style.left = left + "px";
    tip.style.top = top + "px";
  }
  function hideTip() { tip.hidden = true; }
  function bindTip(el, html) {
    el.addEventListener("pointermove", (e) => showTip(html, e.clientX, e.clientY));
    el.addEventListener("pointerleave", hideTip);
    el.addEventListener("focus", () => { const r = el.getBoundingClientRect(); showTip(html, r.left + r.width / 2, r.top); });
    el.addEventListener("blur", hideTip);
  }

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const svgEl = (tag, attrs) => { const el = document.createElementNS(SVGNS, tag); for (const k in attrs) el.setAttribute(k, attrs[k]); return el; };
  const utcDay = (iso) => { const d = new Date(iso); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()); };
  const weekStart = (t) => { const dow = (new Date(t).getUTCDay() + 6) % 7; return t - dow * DAY; }; // Monday

  /* ---------- load ---------- */
  fetch("data/contributions.json", { cache: "no-cache" })
    .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(init)
    .catch((e) => { console.error(e); $("load-error").hidden = false; });

  function init(data) {
    DATA = data;
    REPOS = new Map(data.repos.map((r) => [r.name, r]));
    MERGED = data.pullRequests.filter((p) => p.state === "merged");
    $("search-link").href = data.searchUrl;
    $("updated").textContent = "Data updated " + dLong.format(new Date(data.updatedAt));
    renderStats();
    renderWeekly();
    renderOrgs();
    renderCalendar();
    renderProjects();
    fillProjectFilter();
    bindFilters();
    renderPRs();
  }

  /* ---------- stats ---------- */
  function renderStats() {
    const mergedRepos = new Set(MERGED.map((p) => p.repo));
    const orgs = new Set([...mergedRepos].map((r) => REPOS.get(r).owner));
    const first = Math.min(...MERGED.map((p) => Date.parse(p.mergedAt)));
    const now = Date.now();
    const thisWeek = MERGED.filter((p) => Date.parse(p.mergedAt) >= weekStart(utcDay(new Date(now).toISOString()))).length;
    countUp($("s-merged"), MERGED.length);
    $("s-since").textContent = `since ${dMonthYear.format(new Date(first))} · ${thisWeek} this week`;
    $("s-projects").textContent = mergedRepos.size;
    $("s-orgs").textContent = orgs.size;
    $("s-open").textContent = DATA.pullRequests.length - MERGED.length;
    $("s-stars").textContent = compact.format([...mergedRepos].reduce((s, r) => s + REPOS.get(r).stars, 0));
    $("s-add").textContent = "+" + compact.format(MERGED.reduce((s, p) => s + p.additions, 0));
    $("s-del").textContent = "−" + compact.format(MERGED.reduce((s, p) => s + p.deletions, 0));
  }

  function countUp(el, to) {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { el.textContent = fmt.format(to); return; }
    const start = performance.now(), dur = 1100;
    (function step(t) {
      const k = Math.min(1, (t - start) / dur), e = 1 - Math.pow(1 - k, 3);
      el.textContent = fmt.format(Math.round(to * e));
      if (k < 1) requestAnimationFrame(step);
    })(start);
  }

  /* ---------- merged per week (single series, so no legend) ---------- */
  function renderWeekly() {
    const counts = new Map();
    MERGED.forEach((p) => { const w = weekStart(utcDay(p.mergedAt)); counts.set(w, (counts.get(w) || 0) + 1); });
    const first = Math.min(...counts.keys());
    const last = weekStart(utcDay(new Date().toISOString()));
    const weeks = [];
    for (let w = first; w <= last; w += 7 * DAY) weeks.push({ w, n: counts.get(w) || 0 });

    const best = weeks.reduce((a, b) => (b.n > a.n ? b : a));
    $("time-sub").textContent = `Busiest week: ${best.n} PRs, week of ${dShort.format(new Date(best.w))}`;

    const W = 560, H = 260, m = { t: 22, r: 6, b: 26, l: 30 };
    const iw = W - m.l - m.r, ih = H - m.t - m.b;
    const max = Math.max(...weeks.map((d) => d.n));
    const step = max > 40 ? 20 : max > 20 ? 10 : 5;
    const top = Math.ceil(max / step) * step;
    const y = (v) => m.t + ih - (v / top) * ih;
    const band = iw / weeks.length, bw = Math.max(4, Math.min(28, band * 0.62));

    const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": `Pull requests merged per week. Busiest week ${best.n}.` });
    const axis = svgEl("g", { class: "axis" });
    for (let v = 0; v <= top; v += step) {
      axis.appendChild(svgEl("line", { x1: m.l, x2: W - m.r, y1: y(v), y2: y(v), class: v === 0 ? "baseline" : "gridline" }));
      const t = svgEl("text", { x: m.l - 8, y: y(v) + 4, "text-anchor": "end" }); t.textContent = v; axis.appendChild(t);
    }
    svg.appendChild(axis);

    const every = Math.ceil(weeks.length / 8);
    weeks.forEach((d, i) => {
      const cx = m.l + band * i + band / 2;
      const g = svgEl("g", { class: "bar-group", tabindex: "0" });
      if (d.n > 0) {
        const x0 = cx - bw / 2, y0 = y(d.n), r = Math.min(4, bw / 2, y(0) - y0);
        // rounded data-end, square on the baseline
        g.appendChild(svgEl("path", {
          class: "bar",
          d: `M${x0} ${y(0)}V${y0 + r}Q${x0} ${y0} ${x0 + r} ${y0}H${x0 + bw - r}Q${x0 + bw} ${y0} ${x0 + bw} ${y0 + r}V${y(0)}Z`,
        }));
      }
      g.appendChild(svgEl("rect", { class: "bar-hit", x: m.l + band * i, y: m.t, width: band, height: ih }));
      if (d === best || i === weeks.length - 1) {
        const t = svgEl("text", { x: cx, y: y(d.n) - 6, "text-anchor": "middle", class: "bar-label" });
        t.textContent = d.n; g.appendChild(t);
      }
      if (i % every === 0) {
        const t = svgEl("text", { x: cx, y: H - 6, "text-anchor": "middle" });
        t.textContent = dShort.format(new Date(d.w)); axis.appendChild(t);
      }
      bindTip(g, `Week of ${dShort.format(new Date(d.w))}<br><b>${d.n}</b> merged`);
      svg.appendChild(g);
    });
    $("chart-time").appendChild(svg);

    $("table-time").tBodies[0].innerHTML = weeks
      .map((d) => `<tr><td>${dLong.format(new Date(d.w))}</td><td class="num">${d.n}</td></tr>`).join("");
  }

  /* ---------- by organization ---------- */
  function renderOrgs() {
    const orgs = new Map();
    DATA.pullRequests.forEach((p) => {
      const r = REPOS.get(p.repo);
      const o = orgs.get(r.owner) || { owner: r.owner, name: r.ownerName, avatar: r.avatar, merged: 0, open: 0 };
      o[p.state === "merged" ? "merged" : "open"]++;
      orgs.set(r.owner, o);
    });
    const list = [...orgs.values()].filter((o) => o.merged > 0).sort((a, b) => b.merged - a.merged || a.name.localeCompare(b.name));
    const top = list.slice(0, 9), rest = list.slice(9);
    const max = Math.max(...list.map((o) => o.merged));
    const box = $("chart-orgs");
    box.innerHTML = "";
    top.forEach((o) => {
      const b = document.createElement("button");
      b.type = "button"; b.className = "hbar"; b.setAttribute("aria-pressed", "false"); b.dataset.owner = o.owner;
      b.innerHTML = `<span class="hbar-name"><img src="${o.avatar}&s=40" alt="" loading="lazy"><span>${esc(o.name)}</span></span>
        <span class="hbar-track"><span class="hbar-fill" style="width:0"></span></span><span class="hbar-val">${o.merged}</span>`;
      b.addEventListener("click", () => {
        const v = "owner:" + o.owner;
        state.project = state.project === v ? "" : v;
        $("f-project").value = state.project;
        state.limit = 40; renderPRs(); syncOrgButtons();
        if (state.project) $("prs").scrollIntoView({ behavior: "smooth", block: "start" });
      });
      bindTip(b, `<b>${esc(o.name)}</b><br>${o.merged} merged${o.open ? ` · ${o.open} in review` : ""}`);
      box.appendChild(b);
      requestAnimationFrame(() => { b.querySelector(".hbar-fill").style.width = (o.merged / max) * 100 + "%"; });
    });
    if (rest.length) {
      const n = rest.reduce((s, o) => s + o.merged, 0);
      const d = document.createElement("div");
      d.className = "hbar other";
      d.innerHTML = `<span class="hbar-name"><span>Other (${rest.length} orgs)</span></span><span class="hbar-track"><span class="hbar-fill" style="width:${(n / max) * 100}%"></span></span><span class="hbar-val">${n}</span>`;
      bindTip(d, rest.map((o) => `${esc(o.name)}: ${o.merged}`).join("<br>"));
      box.appendChild(d);
    }
    $("table-orgs").tBodies[0].innerHTML = list
      .map((o) => `<tr><td>${esc(o.name)}</td><td class="num">${o.merged}</td><td class="num">${o.open}</td></tr>`).join("");
  }
  function syncOrgButtons() {
    document.querySelectorAll(".hbar[data-owner]").forEach((b) => b.setAttribute("aria-pressed", String(state.project === "owner:" + b.dataset.owner)));
  }

  /* ---------- calendar ---------- */
  function renderCalendar() {
    const counts = new Map();
    MERGED.forEach((p) => { const d = utcDay(p.mergedAt); counts.set(d, (counts.get(d) || 0) + 1); });
    const today = utcDay(new Date().toISOString());
    const start = weekStart(Math.min(...counts.keys()));
    const max = Math.max(...counts.values());
    const level = (n) => (n === 0 ? 0 : Math.min(5, Math.ceil((n / max) * 5)));
    const active = counts.size;
    const total = Math.round((today - Math.min(...counts.keys())) / DAY) + 1;
    $("cal-sub").textContent = `Merged on ${active} of ${total} days · best day: ${max} PRs`;

    const wrap = document.createElement("div"); wrap.className = "cal-wrap";
    const labels = document.createElement("div"); labels.className = "cal-labels";
    labels.innerHTML = "<span></span>" + ["Mon", "", "Wed", "", "Fri", "", "Sun"].map((l) => `<span>${l}</span>`).join("");
    const grid = document.createElement("div"); grid.className = "cal-grid";
    let lastMonth = -1;
    for (let w = start; w <= today; w += 7 * DAY) {
      const m = new Date(w + 6 * DAY).getUTCMonth();
      const head = document.createElement("span"); head.className = "cal-month";
      if (m !== lastMonth) { head.textContent = dMonth.format(new Date(w + 6 * DAY)); lastMonth = m; }
      grid.appendChild(head);
      for (let i = 0; i < 7; i++) {
        const t = w + i * DAY;
        const cell = document.createElement("span");
        if (t > today) { cell.className = "cal-day empty"; grid.appendChild(cell); continue; }
        const n = counts.get(t) || 0;
        cell.className = "cal-day c" + level(n);
        cell.tabIndex = n ? 0 : -1;
        bindTip(cell, `${dLong.format(new Date(t))}<br><b>${n}</b> merged`);
        grid.appendChild(cell);
      }
    }
    wrap.append(labels, grid);
    $("calendar").appendChild(wrap);
    const weeks = Math.round((today - start) / (7 * DAY)) + 1;
    const fit = () => {
      const box = $("calendar");
      const avail = box.clientWidth - 40; // day labels
      const gap = avail / weeks > 30 ? 6 : 4;
      const cell = Math.max(12, Math.min(44, Math.floor(avail / weeks - gap)));
      box.style.setProperty("--cell", cell + "px");
      box.style.setProperty("--gap", gap + "px");
    };
    fit();
    addEventListener("resize", fit);

    // facts
    let streak = 0, best = 0;
    for (let t = Math.min(...counts.keys()); t <= today; t += DAY) {
      streak = counts.has(t) ? streak + 1 : 0;
      best = Math.max(best, streak);
    }
    let current = 0;
    for (let t = counts.has(today) ? today : today - DAY; counts.has(t); t -= DAY) current++;
    const byDow = [0, 0, 0, 0, 0, 0, 0];
    counts.forEach((n, t) => { byDow[(new Date(t).getUTCDay() + 6) % 7] += n; });
    const names = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
    const topDow = byDow.indexOf(Math.max(...byDow));
    const avg = MERGED.length / active;
    $("cal-facts").innerHTML = [
      ["Longest streak", `${best} <small>days in a row</small>`],
      ["Current streak", `${current} <small>day${current === 1 ? "" : "s"}</small>`],
      ["Busiest weekday", `${names[topDow]} <small>${byDow[topDow]} merged</small>`],
      ["Per active day", `${avg.toFixed(1)} <small>merged on average</small>`],
    ].map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("");
    $("calendar").setAttribute("aria-label", `Calendar of merged pull requests per day. ${active} active days, best day ${max}.`);
  }

  /* ---------- projects ---------- */
  function projectStats() {
    const m = new Map();
    DATA.pullRequests.forEach((p) => {
      const s = m.get(p.repo) || { merged: 0, open: 0 };
      s[p.state === "merged" ? "merged" : "open"]++;
      m.set(p.repo, s);
    });
    return m;
  }
  function renderProjects() {
    const stats = projectStats();
    const list = [...stats.entries()].filter(([, s]) => s.merged > 0)
      .sort((a, b) => b[1].merged - a[1].merged || REPOS.get(b[0]).stars - REPOS.get(a[0]).stars);
    const shown = state.showAllProjects ? list : list.slice(0, 9);
    $("project-grid").innerHTML = shown.map(([name, s]) => {
      const r = REPOS.get(name), [owner, repo] = name.split("/");
      const lang = r.language ? `<span><i class="lang-dot" style="background:${esc(r.languageColor || "#888")}"></i>${esc(r.language)}</span>` : "";
      const q = encodeURIComponent(`is:pr author:${DATA.author} repo:${name}`);
      return `<article class="card proj">
        <div class="proj-head"><img src="${r.avatar}&s=56" alt="" loading="lazy"><a class="proj-name" href="${r.url}">${esc(owner)}/<b>${esc(repo)}</b></a></div>
        <p class="proj-desc">${esc(r.description || "No description")}</p>
        <div class="proj-meta"><span>★ ${compact.format(r.stars)}</span>${lang}</div>
        <div class="chips"><a class="chip" href="https://github.com/pulls?q=${q}">${s.merged} merged${s.open ? ` · ${s.open} in review` : ""}</a></div>
      </article>`;
    }).join("");
    const more = $("projects-more");
    more.hidden = list.length <= 9;
    more.textContent = state.showAllProjects ? "Show fewer projects" : `Show all ${list.length} projects`;
    more.onclick = () => { state.showAllProjects = !state.showAllProjects; renderProjects(); };
  }

  /* ---------- pull requests ---------- */
  function fillProjectFilter() {
    const byOwner = new Map();
    DATA.repos.forEach((r) => { (byOwner.get(r.owner) || byOwner.set(r.owner, []).get(r.owner)).push(r); });
    const sel = $("f-project");
    [...byOwner.entries()].sort((a, b) => a[1][0].ownerName.localeCompare(b[1][0].ownerName)).forEach(([owner, repos]) => {
      const g = document.createElement("optgroup"); g.label = repos[0].ownerName;
      if (repos.length > 1) g.appendChild(new Option(`All of ${repos[0].ownerName}`, "owner:" + owner));
      repos.forEach((r) => g.appendChild(new Option(r.name, "repo:" + r.name)));
      if (repos.length === 1) g.appendChild(new Option(`All of ${repos[0].ownerName}`, "owner:" + owner));
      sel.appendChild(g);
    });
  }
  function bindFilters() {
    let t;
    $("f-search").addEventListener("input", (e) => { clearTimeout(t); t = setTimeout(() => { state.q = e.target.value.trim().toLowerCase(); state.limit = 40; renderPRs(); }, 120); });
    $("f-project").addEventListener("change", (e) => { state.project = e.target.value; state.limit = 40; renderPRs(); syncOrgButtons(); });
    $("f-state").addEventListener("change", (e) => { state.status = e.target.value; state.limit = 40; renderPRs(); });
    $("prs-more").addEventListener("click", () => { state.limit += 40; renderPRs(); });
  }
  function renderPRs() {
    const items = DATA.pullRequests.filter((p) => {
      if (state.status && p.state !== state.status) return false;
      if (state.project.startsWith("repo:") && p.repo !== state.project.slice(5)) return false;
      if (state.project.startsWith("owner:") && REPOS.get(p.repo).owner !== state.project.slice(6)) return false;
      if (state.q && !(p.title.toLowerCase().includes(state.q) || p.repo.toLowerCase().includes(state.q))) return false;
      return true;
    }).sort((a, b) => Date.parse(b.mergedAt || b.createdAt) - Date.parse(a.mergedAt || a.createdAt));
    const shown = items.slice(0, state.limit);
    $("pr-count").textContent = `Showing ${shown.length} of ${items.length} pull requests`;
    $("pr-list").innerHTML = shown.map((p) => {
      const r = REPOS.get(p.repo), merged = p.state === "merged";
      const when = merged ? `Merged ${dLong.format(new Date(p.mergedAt))}` : `Opened ${dLong.format(new Date(p.createdAt))}`;
      return `<li class="pr">
        <img src="${r.avatar}&s=44" alt="" loading="lazy">
        <div><a class="pr-title" href="${p.url}">${esc(p.title)}</a>
          <div class="pr-meta"><span>${esc(p.repo)} #${p.number}</span><span>${when}</span><span class="mono"><span class="add">+${fmt.format(p.additions)}</span> <span class="del">−${fmt.format(p.deletions)}</span></span></div></div>
        <span class="pill ${merged ? "merged" : "open"}">${merged ? MERGE_ICON + "Merged" : OPEN_ICON + "In review"}</span>
      </li>`;
    }).join("");
    $("prs-more").hidden = items.length <= state.limit;
  }
})();
