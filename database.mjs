const tables = {
  work: { name: "worklog_shifts", columns: "id,entry_date,label,hours,wage,note" },
  cash: { name: "worklog_transactions", columns: "id,entry_date,label,kind,amount,note" },
};

function isPublicKey(key) {
  if (/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) return true;
  const parts = key.split(".");
  if (parts.length !== 3) return false;
  try {
    return JSON.parse(atob(parts[1].replace(/-/g, "+").replace(/_/g, "/"))).role === "anon";
  } catch (error) {
    if (error instanceof SyntaxError || error.name === "InvalidCharacterError" || error instanceof TypeError) return false;
    throw error;
  }
}

export function publicSettings(url, key) {
  if (typeof key !== "string" || !key.trim()) throw new Error("尚未連接資料庫：請在 config.js 填入 Supabase 公開金鑰，或先看範例月報。");
  if (!isPublicKey(key.trim())) throw new Error("金鑰格式不符。請使用 Supabase 的 Publishable key 或 anon key。");
  let endpoint;
  try {
    endpoint = new URL(url);
  } catch (error) {
    if (error instanceof TypeError) throw new Error("Supabase Project URL 格式不正確。");
    throw error;
  }
  if (endpoint.username || endpoint.password || endpoint.search || endpoint.hash) {
    throw new Error("請使用不含帳密、查詢參數或片段的 Supabase Project URL。");
  }
  if (endpoint.protocol !== "https:" && !(endpoint.protocol === "http:" && ["localhost", "127.0.0.1"].includes(endpoint.hostname))) {
    throw new Error("Supabase 網址必須使用 HTTPS，本機開發除外。");
  }
  return { supabaseUrl: endpoint.href, supabasePublishableKey: key.trim() };
}

export async function connect(url, key) {
  const { supabaseUrl, supabasePublishableKey } = publicSettings(url, key);
  await new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/dist/umd/supabase.js";
    script.integrity = "sha384-52qrr4g2otI6DO3GY9aVkrMvpcIQmZsUFXzMF3SqV/x7cWDxfdXmNBaNj1lio1MV";
    script.crossOrigin = "anonymous";
    script.referrerPolicy = "no-referrer";
    script.onload = resolve;
    script.onerror = () => reject(new Error("無法載入 Supabase 登入元件。請檢查網路連線後重新整理。"));
    document.head.append(script);
  });
  return globalThis.supabase.createClient(supabaseUrl, supabasePublishableKey);
}

async function readTable(client, type, userId, { first, last }) {
  const { name, columns } = tables[type];
  const rows = [];
  // A project's Data API row limit may be smaller than the requested page.
  for (;;) {
    const { data, count, error } = await client.from(name).select(columns, { count: "exact" })
      .eq("user_id", userId).gte("entry_date", first).lte("entry_date", last)
      .order("entry_date", { ascending: false }).order("id", { ascending: true })
      .range(rows.length, rows.length + 499);
    if (error) throw error;
    if (!Number.isInteger(count)) throw new Error("資料庫未回傳總筆數，無法確認月報是否完整。");
    rows.push(...data);
    if (rows.length >= count) return rows;
    if (data.length === 0) throw new Error("資料筆數已變動，請重新載入月報。");
  }
}

export async function readMonth(client, userId, bounds) {
  const [work, cash] = await Promise.all([
    readTable(client, "work", userId, bounds),
    readTable(client, "cash", userId, bounds),
  ]);
  return { work, cash };
}

export async function saveEntry(client, type, userId, id, values) {
  const table = client.from(tables[type].name);
  const query = id
    ? table.update(values).eq("user_id", userId).eq("id", id)
    : table.insert({ ...values, user_id: userId });
  const { error } = await query.select("id").single();
  if (error) throw error;
}

export async function removeEntry(client, type, userId, id) {
  const { error } = await client.from(tables[type].name).delete()
    .eq("user_id", userId).eq("id", id).select("id").single();
  if (error) throw error;
}

export async function sendBugReport(config, { category, title, details, email }) {
  const { supabaseUrl, supabasePublishableKey } = publicSettings(config.supabaseUrl, config.supabasePublishableKey);
  const endpoint = `${supabaseUrl.replace(/\/$/, "")}/rest/v1/rpc/worklog_submit_bug_report`;
  const unconfirmed = "未取得有效的回報編號，無法確認是否送達。";
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    // Login failures can be reported without loading the Auth SDK or sending a user session.
    const response = await fetch(endpoint, {
      method: "POST", credentials: "omit", redirect: "error", signal: controller.signal,
      headers: { apikey: supabasePublishableKey, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ p_category: category, p_title: title, p_details: details, p_contact_email: email || null }),
    });
    if (!response.ok) {
      const errors = {
        400: "回報資料格式不符，請檢查欄位與字數。",
        401: "回報服務的公開金鑰無效，請通知網站管理者。",
        403: "回報服務尚未開放送件，請通知網站管理者。",
        404: "回報服務尚未設定完成，請管理者在 Supabase 執行 bug-reports.sql。",
        429: "目前回報量較大，請一分鐘後再試。",
      };
      throw new Error(errors[response.status] || `回報服務未完成要求（HTTP ${response.status}）。`);
    }
    const receipt = await response.json();
    if (typeof receipt !== "string" || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(receipt)) throw new Error(unconfirmed);
    return receipt;
  } catch (error) {
    if (controller.signal.aborted) throw new Error("回報連線逾時，無法確認是否送達。請稍後再試。", { cause: error });
    if (error instanceof SyntaxError) throw new Error(unconfirmed, { cause: error });
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
