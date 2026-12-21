// 重庆旅行地图 V4.9 云同步 Worker
// Cloudflare 绑定 KV namespace：变量名 TRIPS
// Cloudflare Worker Secret：SYNC_PASSWORD（建议至少 24 位随机字符）
const ALLOWED_ORIGIN = "https://danielsjakan.github.io";
const KEY = "chongqing-travel-main";

function cors(origin) {
  const allowed = origin === ALLOWED_ORIGIN ? origin : ALLOWED_ORIGIN;
  return {
    "Access-Control-Allow-Origin": allowed,
    "Access-Control-Allow-Methods": "GET, PUT, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };
}
function reply(data, status, origin) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...cors(origin) }
  });
}
function validTrip(s) {
  return s && Number.isInteger(s.days) && s.days >= 1 && s.days <= 365 &&
    Array.isArray(s.items) && s.items.length <= 2000 &&
    new Set(s.items.map(p => p.id)).size === s.items.length &&
    s.items.every(p => typeof p.id === "string" && typeof p.name === "string" &&
      p.name.trim() && ["景点","美食","酒店","交通","其他"].includes(p.kind) &&
      Number.isInteger(p.day) && p.day >= 0 && p.day <= s.days &&
      (p.pos === null || (Array.isArray(p.pos) && p.pos.length === 2 &&
        p.pos.every(Number.isFinite) && Math.abs(p.pos[0]) <= 180 &&
        Math.abs(p.pos[1]) <= 90)));
}
export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    if (request.method === "OPTIONS")
      return new Response(null, { status: 204, headers: cors(origin) });
    if (origin && origin !== ALLOWED_ORIGIN)
      return reply({ error: "Origin not allowed" }, 403, origin);
    if (!env.TRIPS || !env.SYNC_PASSWORD)
      return reply({ error: "Worker 未配置 TRIPS KV 或 SYNC_PASSWORD" }, 500, origin);
    const auth = request.headers.get("Authorization") || "";
    const supplied = auth.startsWith("Bearer ") ? auth.slice(7) : "";
    if (!supplied || supplied !== env.SYNC_PASSWORD)
      return reply({ error: "同步密码错误" }, 401, origin);
    const url = new URL(request.url);
    if (url.pathname !== "/trip")
      return reply({ error: "Not found" }, 404, origin);
    if (request.method === "GET") {
      const saved = await env.TRIPS.get(KEY, "json");
      if (!saved) return reply({ error: "云端还没有行程，请先在一台设备点击上传云端" }, 404, origin);
      return reply(saved, 200, origin);
    }
    if (request.method === "PUT") {
      const raw = await request.text();
      if (raw.length > 1_000_000)
        return reply({ error: "行程文件超过 1 MB 限制" }, 413, origin);
      let data;
      try { data = JSON.parse(raw); } catch {
        return reply({ error: "JSON 格式错误" }, 400, origin);
      }
      if (!validTrip(data))
        return reply({ error: "行程数据未通过格式校验" }, 400, origin);
      const record = { data, updatedAt: new Date().toISOString(), count: data.items.length };
      await env.TRIPS.put(KEY, JSON.stringify(record));
      return reply({ ok: true, count: record.count, updatedAt: record.updatedAt }, 200, origin);
    }
    return reply({ error: "Method not allowed" }, 405, origin);
  }
};
