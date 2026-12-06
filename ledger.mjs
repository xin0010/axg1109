const pad = value => String(value).padStart(2, "0");
const number = new Intl.NumberFormat("zh-TW");
export const money = value => `${value < 0 ? "−" : ""}NT$ ${number.format(Math.abs(value))}`;

export function localDay(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function validMonth(month) {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(month) && month >= "1900-01";
}

export function monthInfo(month) {
  if (!validMonth(month)) throw new RangeError("月份不正確");
  const [year, index] = month.split("-").map(Number);
  const days = new Date(Date.UTC(year, index, 0)).getUTCDate();
  const offset = (new Date(Date.UTC(year, index - 1, 1)).getUTCDay() + 6) % 7;
  return { first: `${month}-01`, last: `${month}-${days}`, days, offset };
}

export function shiftMonth(month, delta) {
  const [year, index] = month.split("-").map(Number);
  const next = new Date(Date.UTC(year, index - 1 + delta, 1));
  const result = `${next.getUTCFullYear()}-${pad(next.getUTCMonth() + 1)}`;
  return validMonth(result) ? result : month;
}

export function summarize({ work, cash }) {
  const days = new Map();
  let hours = 0, wages = 0, income = 0, expense = 0;
  for (const row of work) {
    const duration = Number(row.hours);
    days.set(row.entry_date, (days.get(row.entry_date) || 0) + duration);
    hours += duration;
    wages += row.wage;
  }
  for (const row of cash) {
    if (row.kind === "income") income += row.amount;
    else expense += row.amount;
  }
  return { days, hours, wages, income, expense, balance: income - expense };
}

export function sampleRecords(month, sampleMonth) {
  if (month !== sampleMonth) return { work: [], cash: [] };
  return {
    work: [
      { entry_date: `${month}-12`, label: "河岸工地", hours: 8, wage: 2400, note: "模板組裝" },
      { entry_date: `${month}-06`, label: "南區住宅", hours: 3.5, wage: 1050, note: "下午收尾" },
      { entry_date: `${month}-06`, label: "河岸工地", hours: 4, wage: 1200, note: "上午班" },
      { entry_date: `${month}-03`, label: "北區整修", hours: 8, wage: 2400, note: "" },
    ],
    cash: [
      { entry_date: `${month}-12`, kind: "expense", label: "工具耗材", amount: 580, note: "手套與捲尺" },
      { entry_date: `${month}-08`, kind: "income", label: "北區工資入帳", amount: 2400, note: "" },
      { entry_date: `${month}-06`, kind: "expense", label: "交通費", amount: 120, note: "" },
    ],
  };
}
