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
