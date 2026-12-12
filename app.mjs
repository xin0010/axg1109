import { connect, readMonth, saveEntry, removeEntry, sendBugReport } from "./database.mjs";
import { localDay, validMonth, monthInfo, shiftMonth, money, summarize, sampleRecords } from "./ledger.mjs";

const $ = id => document.getElementById(id);
const field = name => $("entry-form").elements.namedItem(name);
const thisMonth = () => localDay().slice(0, 7);
let client, user = null, preview = false, previewMonth, month = thisMonth(), tab = "work";
let records = null, revision = 0, target = null;
let mode = "login", authBusy = false, setupMessage = "正在啟動登入服務…";

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const use = document.createElementNS(svg.namespaceURI, "use");
  svg.setAttribute("class", "icon");
  svg.setAttribute("aria-hidden", "true");
  use.setAttribute("href", `#i-${name}`);
  svg.append(use);
  return svg;
}

function message(id, text, error = false) {
  const node = $(id);
  node.textContent = text;
  node.classList.toggle("error", error);
  node.hidden = !text;
}

function playLaunch() {
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  if (motion.matches || document.hidden || document.body.matches(":focus-within")) return;
  const video = $("launch-video");
  const screen = video.parentElement;
  const events = new AbortController();
  const options = { signal: events.signal };
  let deadline;

  function watchProgress() {
    clearTimeout(deadline);
    deadline = setTimeout(finish, 2400);
  }
  function finish() {
    events.abort();
    clearTimeout(deadline);
    screen.hidden = true;
    video.pause();
    video.removeAttribute("src");
    video.load();
  }
  video.addEventListener("playing", () => {
    screen.hidden = false;
    watchProgress();
  }, options);
  video.addEventListener("timeupdate", watchProgress, options);
  video.addEventListener("ended", () => screen.classList.add("ending"), options);
  screen.addEventListener("animationend", finish, options);
  video.addEventListener("error", () => {
    console.warn("無法播放開場影片，已略過。", video.error?.code);
    finish();
  }, options);
  motion.addEventListener("change", finish, options);
  for (const event of ["pointerdown", "keydown", "focusin", "visibilitychange"]) {
    document.addEventListener(event, finish, { ...options, capture: true });
  }
  window.addEventListener("pagehide", finish, options);
  watchProgress();
  video.muted = true;
  video.src = video.dataset.src;
  video.play().catch(error => {
    if (events.signal.aborted) return;
    if (error.name !== "NotAllowedError") console.warn("開場影片播放失敗。", error);
    finish();
  });
}

function loadConfig() {
  return import("./config.js").catch(cause => {
    throw new Error("無法載入網站設定檔 config.js。請管理員確認部署內容並重新部署；目前可先看範例月報。", { cause });
  });
}

function setupBugReports() {
  const dialog = $("report-dialog"), form = $("report-form"), send = $("send-report");
  function reset() {
    form.reset();
    form.hidden = false;
    $("report-success").hidden = true;
    $("report-receipt").textContent = "";
    message("report-error", "");
  }
  $("open-report").onclick = () => {
    reset();
    dialog.showModal();
  };
  $("open-report").hidden = false;
  dialog.oncancel = event => { if (send.disabled) event.preventDefault(); };
  dialog.onclose = () => { if (!dialog.open) reset(); };
  form.onsubmit = async event => {
    event.preventDefault();
    if (send.disabled) return;
    for (const name of ["title", "details", "email"]) {
      const input = form.elements.namedItem(name);
      input.value = input.value.trim();
    }
    if (!form.reportValidity()) return;
    const values = Object.fromEntries(new FormData(form));
    send.disabled = form.inert = true;
    send.textContent = "傳送中…";
    message("report-error", "");
    try {
      const receipt = await sendBugReport(await loadConfig(), values);
      form.reset();
      form.hidden = true;
      $("report-receipt").textContent = receipt;
      $("report-success").hidden = false;
      $("report-done").focus();
    } catch (error) {
      message("report-error", explain(error), true);
    } finally {
      send.disabled = form.inert = false;
      send.textContent = "送出回報";
    }
  };
}

function setupInstall() {
  const button = $("install-app");
  const guide = $("install-dialog");
  const standalone = window.matchMedia("(display-mode: standalone)");
  let promptEvent = null, installed = false;

  function sync() {
    button.hidden = installed || standalone.matches || navigator.standalone === true;
    if (button.hidden && guide.open) guide.close();
  }
  window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    promptEvent = event;
  });
  window.addEventListener("appinstalled", () => {
    installed = true;
    promptEvent = null;
    sync();
  });
  standalone.addEventListener?.("change", sync);
  button.onclick = async () => {
    message("install-error", "");
    if (!promptEvent) {
      guide.showModal();
      return;
    }
    const request = promptEvent;
    promptEvent = null;
    button.disabled = true;
    try {
      await request.prompt();
      await request.userChoice;
      return;
    } catch (error) {
      console.warn("無法顯示系統安裝視窗：", error);
      message("install-error", "系統安裝視窗未能開啟，請改用下列步驟。", true);
    } finally {
      button.disabled = false;
    }
    if (!button.hidden) {
      button.focus();
      guide.showModal();
    }
  };
  sync();
}

function explain(error) {
  const known = {
    invalid_credentials: "電子郵件或密碼不正確。",
    email_not_confirmed: "信箱尚未驗證，請先點選驗證郵件中的連結。",
    weak_password: "密碼太弱，請使用較長且不易猜測的密碼。",
    signup_disabled: "這個專案尚未開放註冊，請聯絡管理者。",
    over_email_send_rate_limit: "驗證信寄送次數過多，請稍後再試。",
    over_request_rate_limit: "嘗試次數過多，請稍後再試。",
    PGRST205: "找不到月誌資料表，請先在 Supabase 執行 supabase.sql。",
    "42501": "沒有存取權限，請確認登入狀態與資料表權限設定。",
    PGRST116: "找不到可操作的紀錄，可能已被刪除或沒有權限。請重新載入。",
    "23514": "資料不符合格式，請檢查日期、金額與工時。",
  };
  if (known[error.code]) return known[error.code];
  if (/failed to fetch|networkerror|load failed/i.test(error.message)) return "無法連線，請檢查網路與 Supabase 網址後再試。";
  return error.message || "服務未能完成要求，請稍後再試。";
}

function authControls() {
  const login = mode === "login";
  $("mode-login").setAttribute("aria-pressed", String(login));
  $("mode-register").setAttribute("aria-pressed", String(!login));
  $("auth-title").textContent = login ? "登入你的月誌" : "建立你的月誌";
  $("auth-subtitle").textContent = login ? "用電子郵件登入，查看自己的出工與收支。" : "建立個人帳戶，每筆出工和收支都只屬於你。";
  $("password").autocomplete = login ? "current-password" : "new-password";
  $("password").minLength = login ? 1 : 8;
  $("password").placeholder = login ? "輸入密碼" : "至少 8 個字元";
  $("auth-submit").querySelector("span").textContent = authBusy ? "處理中…" : login ? "登入" : "建立帳戶";
  $("auth-submit").disabled = !client || authBusy;
  for (const id of ["mode-login", "mode-register", "preview", "email", "password"]) $(id).disabled = authBusy;
}

function switchMode(next) {
  mode = next;
  $("password").value = "";
  authControls();
  message("auth-message", setupMessage);
}

$("mode-login").onclick = () => switchMode("login");
$("mode-register").onclick = () => switchMode("register");
$("auth-form").onsubmit = async event => {
  event.preventDefault();
  if (!client || authBusy) return;
  const credentials = { email: $("email").value.trim(), password: $("password").value };
  authBusy = true;
  authControls();
  message("auth-message", "");
  try {
    const result = mode === "login"
      ? await client.auth.signInWithPassword(credentials)
      : await client.auth.signUp({ ...credentials, options: { emailRedirectTo: location.origin + location.pathname } });
    if (result.error) throw result.error;
    $("password").value = "";
    if (!result.data.session && mode === "register") {
      switchMode("login");
      message("auth-message", "請到信箱查看驗證信，完成驗證後再登入。");
    }
  } catch (error) {
    message("auth-message", explain(error), true);
  } finally {
    authBusy = false;
    authControls();
  }
};

function setAccount(nextUser, isPreview = false) {
  revision++;
  user = nextUser;
  preview = isPreview;
  records = target = null;
  for (const id of ["entry-dialog", "delete-dialog"]) if ($(id).open) $(id).close();
  $("entry-form").reset();
  $("delete-description").textContent = "";
  $("auth-form").reset();
  month = thisMonth();
  if (preview) previewMonth = month;
  tab = "work";
  $("auth-view").hidden = Boolean(user || preview);
  $("dashboard").hidden = !user && !preview;
  $("account-name").textContent = preview ? "範例月報" : user?.email || "個人工作手帳";
  $("sign-out").hidden = !user && !preview;
  $("sign-out").textContent = preview ? "結束預覽" : "登出";
  $("preview-note").hidden = !preview;
  if (user || preview) {
    loadMonth();
  } else {
    render();
    loadStatus("");
    switchMode("login");
  }
}

$("preview").onclick = () => setAccount(null, true);
$("sign-out").onclick = async () => {
  if (preview) return setAccount(null);
  $("sign-out").disabled = true;
  try {
    const { error } = await client.auth.signOut({ scope: "local" });
    if (error) throw error;
    if (user) setAccount(null);
  } catch (error) {
    loadStatus(`登出失敗：${explain(error)}`, false, true);
  } finally {
    $("sign-out").disabled = false;
  }
};

function loadStatus(text, retry = false, error = false) {
  const box = $("load-status");
  box.querySelector("span").textContent = text;
  box.classList.toggle("error", error);
  box.hidden = !text;
  $("retry").hidden = !retry;
}

async function loadMonth() {
  const request = ++revision;
  records = null;
  render();
  loadStatus("正在讀取月報…");
  try {
    const next = preview ? sampleRecords(month, previewMonth) : await readMonth(client, user.id, monthInfo(month));
    // Ignore an older response after a month or account switch.
    if (request !== revision) return;
    records = next;
    render();
    loadStatus("");
  } catch (error) {
    if (request === revision) loadStatus(explain(error), true, true);
  }
}

function changeMonth(next) {
  if (next !== month && validMonth(next)) {
    month = next;
    loadMonth();
  }
}
$("prev-month").onclick = () => changeMonth(shiftMonth(month, -1));
$("next-month").onclick = () => changeMonth(shiftMonth(month, 1));
$("this-month").onclick = () => changeMonth(thisMonth());
$("month").onchange = event => {
  if (validMonth(event.target.value)) changeMonth(event.target.value);
  else {
    event.target.reportValidity();
    event.target.value = month;
  }
};
$("retry").onclick = loadMonth;
for (const type of ["work", "cash"]) $(`tab-${type}`).onclick = () => { tab = type; render(); };

function renderCalendar(totals) {
  const grid = $("calendar");
  grid.replaceChildren();
  const { offset, days } = monthInfo(month);
  const today = localDay();
  for (let i = 0; i < offset; i++) grid.append(element("span"));
  for (let i = 1; i <= days; i++) {
    const date = `${month}-${String(i).padStart(2, "0")}`;
    const hours = totals.days.get(date);
    const box = element("span", String(i), "day");
    if (date === today) {
      box.classList.add("today");
      box.setAttribute("aria-current", "date");
    }
    if (hours) {
      box.classList.add("worked");
      box.append(element("small", `${hours}h`));
    }
    box.title = `${date}：${hours ? `出工 ${hours} 小時` : "無出工紀錄"}`;
    grid.append(box);
  }
}

function actionButton(action, row) {
  const editing = action === "edit";
  const button = element("button", null, `icon-btn ${editing ? "" : "remove"}`);
  button.type = "button";
  button.title = `${editing ? "編輯" : "刪除"} ${row.entry_date} ${row.label}`;
  button.setAttribute("aria-label", button.title);
  button.dataset.action = action;
  button.dataset.id = row.id;
  button.append(icon(editing ? "edit" : "trash"));
  return button;
}

function renderTable(rows) {
  const work = tab === "work";
  const table = $("entry-table");
  const headers = work ? ["日期", "工作地點或內容", "工時", "預計工資", "備註"] : ["日期", "類型", "收支項目", "金額", "備註"];
  if (!preview) headers.push("操作");
  const tr = element("tr");
  for (const name of headers) {
    const th = element("th", name);
    th.scope = "col";
    tr.append(th);
  }
  table.tHead.replaceChildren(tr);
  const fragment = document.createDocumentFragment();
  for (const row of rows) {
    const line = element("tr");
    const date = row.entry_date.slice(5).replace("-", "/");
    const values = work ? [date, row.label, `${row.hours} h`, money(row.wage), row.note || "—"]
      : [date, element("span", row.kind === "income" ? "收入" : "支出", `kind ${row.kind}`), row.label, money(row.amount), row.note || "—"];
    if (!preview) {
      const actions = element("span", null, "row-actions");
      actions.append(actionButton("edit", row), actionButton("delete", row));
      values.push(actions);
    }
    values.forEach((value, i) => {
      const td = element("td");
      td.dataset.label = headers[i];
      if (i === 0 || i === 3 || (work && i === 2)) td.className = "numeric";
      td.append(value);
      line.append(td);
    });
    fragment.append(line);
  }
  table.tBodies[0].replaceChildren(fragment);
  table.hidden = !rows.length;
  $("empty-state").hidden = Boolean(rows.length);
  $("empty-state").querySelector("h3").textContent = `本月還沒有${work ? "出工" : "收支"}紀錄`;
  $("empty-state").querySelector("p").textContent = preview ? "範例資料在預覽開始時的月份。" : "點選上方的新增按鈕，記下第一筆。";
}

function render() {
  const work = tab === "work";
  $("month").value = month;
  $("prev-month").disabled = month === "1900-01";
  $("next-month").disabled = month === "9999-12";
  $("tab-work").setAttribute("aria-pressed", String(work));
  $("tab-cash").setAttribute("aria-pressed", String(!work));
  $("add-entry").hidden = !user;
  $("add-entry").disabled = !records;
  $("add-entry").querySelector("span").textContent = work ? "新增出工" : "新增收支";
  $("records").hidden = !records;
  $("records").classList.toggle("cash", !work);
  $("calendar-panel").hidden = !work;
  $("list-kicker").textContent = work ? "WORK LOG" : "CASH BOOK";
  $("list-title").textContent = work ? "出工明細" : "收支明細";
  const totals = records && summarize(records);
  $("work-days").textContent = totals ? `${totals.days.size} 天` : "—";
  $("work-hours").textContent = totals ? `累計 ${totals.hours} 小時` : "累計工時";
  for (const id of ["income", "expense", "balance"]) $(id).textContent = totals ? money(totals[id]) : "—";
  $("entry-count").textContent = records ? `${records[tab].length} 筆` : "";
  $("list-summary").textContent = !totals ? "" : work ? `預計工資 ${money(totals.wages)}（不計入實收）` : "只記實際收到或支付的款項，金額以新臺幣計。";
  if (totals && work) renderCalendar(totals);
  else $("calendar").replaceChildren();
  if (records) renderTable(records[tab]);
  else $("entry-table").tBodies[0].replaceChildren();
}

function dialogBusy(dialog, busy) {
  dialog.querySelector("form").inert = busy;
  dialog.setAttribute("aria-busy", String(busy));
  $("save-entry").textContent = busy ? "儲存中…" : "儲存紀錄";
  $("confirm-delete").textContent = busy ? "刪除中…" : "確認刪除";
}

function openRecord(row, removing = false) {
  if (!user || !records) return;
  target = { type: tab, id: row?.id, userId: user.id, busy: false };
  const dialog = $(removing ? "delete-dialog" : "entry-dialog");
  dialogBusy(dialog, false);
  if (removing) {
    $("delete-description").textContent = `${row.entry_date}　${row.label}`;
    message("delete-message", "");
  } else {
    const work = tab === "work";
    $("entry-form").reset();
    $("entry-title").textContent = `${row ? "編輯" : "新增"}${work ? "出工" : "收支"}`;
    $("label-title").textContent = work ? "工作地點或內容" : "收支項目";
    field("label").placeholder = work ? "例如：北區住宅整修" : "例如：工資入帳、材料費";
    field("label").setCustomValidity("");
    $("work-fields").hidden = $("work-fields").disabled = !work;
    $("cash-fields").hidden = $("cash-fields").disabled = work;
    $("wage-hint").hidden = !work;
    field("entry_date").value = row?.entry_date ?? (month === thisMonth() ? localDay() : `${month}-01`);
    field("label").value = row?.label ?? "";
    field("note").value = row?.note ?? "";
    field("hours").value = row?.hours ?? 8;
    field("wage").value = row?.wage ?? 0;
    field("kind").value = row?.kind ?? "income";
    field("amount").value = row?.amount ?? "";
    message("entry-message", "");
  }
  dialog.showModal();
}

$("add-entry").onclick = () => openRecord(null);
$("entry-table").onclick = event => {
  const button = event.target.closest("button[data-action]");
  if (!button || !records || !user) return;
  const row = records[tab].find(item => item.id === button.dataset.id);
  if (row) openRecord(row, button.dataset.action === "delete");
};
for (const button of document.querySelectorAll(".close-dialog")) button.onclick = () => button.closest("dialog").close();
for (const id of ["entry-dialog", "delete-dialog"]) $(id).oncancel = event => { if (target?.busy) event.preventDefault(); };
field("label").oninput = () => field("label").setCustomValidity("");

async function submitRecord(event) {
  event.preventDefault();
  const item = target;
  if (!user || !item || item.busy || item.userId !== user.id) return;
  const removing = event.currentTarget.id === "delete-form";
  const dialog = event.currentTarget.closest("dialog");
  const status = removing ? "delete-message" : "entry-message";
  let values;
  if (!removing) {
    const label = field("label").value.trim();
    if (!label) {
      field("label").setCustomValidity("請輸入內容，不能只有空白。");
      field("label").reportValidity();
      return;
    }
    values = { label, entry_date: field("entry_date").value, note: field("note").value.trim() };
    if (item.type === "work") Object.assign(values, { hours: field("hours").valueAsNumber, wage: field("wage").valueAsNumber });
    else Object.assign(values, { kind: field("kind").value, amount: field("amount").valueAsNumber });
  }
  item.busy = true;
  dialogBusy(dialog, true);
  message(status, "");
  try {
    if (removing) await removeEntry(client, item.type, item.userId, item.id);
    else await saveEntry(client, item.type, item.userId, item.id, values);
    if (target !== item) return;
    dialog.close();
    if (values) month = values.entry_date.slice(0, 7);
    await loadMonth();
  } catch (error) {
    if (target === item) message(status, explain(error), true);
  } finally {
    item.busy = false;
    if (target === item) dialogBusy(dialog, false);
  }
}
$("entry-form").onsubmit = $("delete-form").onsubmit = submitRecord;

async function initialize() {
  authControls();
  message("auth-message", setupMessage);
  try {
    const { supabaseUrl, supabasePublishableKey } = await loadConfig();
    client = await connect(supabaseUrl, supabasePublishableKey);
    // Supabase holds an auth lock inside this callback; start data requests outside it.
    client.auth.onAuthStateChange((_event, session) => {
      const next = session?.user ?? null;
      setTimeout(() => { if (next?.id !== user?.id) setAccount(next); }, 0);
    });
    setupMessage = "";
  } catch (error) {
    setupMessage = explain(error);
  }
  authControls();
  message("auth-message", setupMessage);
}
playLaunch();
setupInstall();
setupBugReports();
initialize();
