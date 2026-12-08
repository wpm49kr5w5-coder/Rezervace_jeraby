/**
 * TESTOVACÍ NÁHRADA Supabase API (PostgREST + Auth) pro lokální E2E testy.
 * POUZE PRO TESTY – nikdy nepoužívat v produkci (tokeny nejsou podepsané).
 *
 * Překládá podmnožinu PostgREST požadavků, které aplikace používá, na SQL
 * nad skutečnou databází se skutečnými migracemi. Každý požadavek běží pod
 * stejnou rolí jako v Supabase (anon / authenticated / service_role) se
 * stejnými JWT claims, takže se testují skutečné RLS politiky a RPC funkce.
 */
import http from "node:http";
import pg from "pg";

pg.types.setTypeParser(1082, (v) => v); // date jako "YYYY-MM-DD" (jako PostgREST)
const PORT = Number(process.env.FAKE_SUPABASE_PORT ?? 54321);
const PASSWORD = process.env.FAKE_ADMIN_PASSWORD ?? "test-heslo-123";
const pool = new pg.Pool({
  connectionString: process.env.TEST_DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/crane_test",
});
const KEYS = { "anon-test-key": "anon", "service-test-key": "service_role" };

const ident = (s) => {
  if (!/^[a-z_][a-z0-9_]*$/i.test(s)) throw new Error(`bad identifier ${s}`);
  return `"${s}"`;
};
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const makeJwt = (claims) => `${b64({ alg: "HS256", typ: "JWT" })}.${b64(claims)}.dGVzdA`;
const readJwt = (t) => {
  try {
    const p = JSON.parse(Buffer.from(t.split(".")[1], "base64url").toString());
    return p.exp * 1000 > Date.now() ? p : null;
  } catch {
    return null;
  }
};

function identity(req) {
  const bearer = (req.headers.authorization ?? "").replace(/^Bearer /, "");
  if (bearer.split(".").length === 3) {
    const c = readJwt(bearer);
    if (c) return { role: "authenticated", claims: c };
  }
  const key = req.headers.apikey ?? bearer;
  const role = KEYS[key] ?? "anon";
  return { role, claims: { role } };
}

async function withRole({ role, claims }, fn) {
  const c = await pool.connect();
  try {
    await c.query("begin");
    await c.query(`set local role ${role}`);
    await c.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]);
    const r = await fn(c);
    await c.query("commit");
    return r;
  } catch (e) {
    await c.query("rollback").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

const OPS = { eq: "=", gte: ">=", lte: "<=", gt: ">", lt: "<", ilike: "ilike", like: "like", neq: "<>" };
function cond(col, op, raw, values) {
  if (op === "in") {
    values.push(
      raw
        .replace(/^\(|\)$/g, "")
        .split(",")
        .filter(Boolean)
        .map((x) => x.replace(/^"|"$/g, "")),
    );
    return `t.${ident(col)}::text = any($${values.length})`;
  }
  if (!OPS[op]) throw new Error(`unsupported op ${op}`);
  values.push(raw === "true" ? true : raw === "false" ? false : raw);
  return `t.${ident(col)} ${OPS[op]} $${values.length}`;
}

function parseFilters(params, values) {
  const where = [];
  for (const [k, v] of params) {
    if (["select", "order", "limit", "offset", "columns"].includes(k)) continue;
    if (k === "or") {
      const parts = v.replace(/^\(|\)$/g, "").split(",");
      where.push(
        `(${parts
          .map((p) => {
            const [col, op, ...rest] = p.split(".");
            return cond(col, op, rest.join("."), values);
          })
          .join(" or ")})`,
      );
      continue;
    }
    const m = /^(\w+)\.(.*)$/.exec(v);
    if (m) where.push(cond(k, m[1], m[2], values));
  }
  return where;
}

function splitSelect(sel) {
  const out = [];
  let depth = 0;
  let cur = "";
  for (const ch of sel) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) {
      out.push(cur.trim());
      cur = "";
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
const singular = (t) => (t.endsWith("ies") ? `${t.slice(0, -3)}y` : t.replace(/s$/, ""));

async function rest(req, body, url, who) {
  const single = (req.headers.accept ?? "").includes("vnd.pgrst.object");
  const prefer = req.headers.prefer ?? "";
  const wantCount = prefer.includes("count=exact");
  const rpc = /^\/rest\/v1\/rpc\/([a-z_]+)$/.exec(url.pathname);
  if (rpc) {
    const fn = rpc[1];
    const args = body ? JSON.parse(body) : {};
    const meta = await pool.query(
      "select proretset from pg_proc where proname = $1 and pronamespace = 'public'::regnamespace",
      [fn],
    );
    const names = Object.keys(args);
    const call = `public.${ident(fn)}(${names.map((n, i) => `${ident(n)} => $${i + 1}`).join(", ")})`;
    const vals = names.map((n) => args[n]);
    const data = await withRole(who, async (c) => {
      if (meta.rows[0]?.proretset) return (await c.query(`select * from ${call}`, vals)).rows;
      return (await c.query(`select ${call} as r`, vals)).rows[0].r;
    });
    return { data };
  }
  const tbl = /^\/rest\/v1\/([a-z_]+)$/.exec(url.pathname);
  if (!tbl) throw Object.assign(new Error("not found"), { status: 404 });
  const name = tbl[1];
  const table = ident(name);
  const values = [];
  const where = parseFilters(url.searchParams, values);
  const whereSql = where.length ? `where ${where.join(" and ")}` : "";
  const sel = splitSelect(url.searchParams.get("select") ?? "*");
  const cols = sel.filter((s) => !s.includes("(")).map((s) => (s === "*" ? "t.*" : `t.${ident(s)}`));
  const embedSql = sel
    .filter((s) => s.includes("("))
    .map((s) => {
      const [, emb, inner] = /^([a-z_]+)\((.*)\)$/.exec(s);
      if (inner.trim() === "count") {
        const fk = `${singular(name)}_id`;
        return `json_build_array(json_build_object('count', (select count(*) from public.${ident(emb)} e where e.${ident(fk)} = t.id))) as ${ident(emb)}`;
      }
      const fk = `${singular(emb)}_id`;
      const innerCols = inner
        .split(",")
        .map((x) => `'${x.trim()}', e.${ident(x.trim())}`)
        .join(", ");
      return `(select json_build_object(${innerCols}) from public.${ident(emb)} e where e.id = t.${ident(fk)}) as ${ident(emb)}`;
    });
  const projection = [...cols, ...embedSql].join(", ") || "t.*";

  return withRole(who, async (c) => {
    if (req.method === "GET" || req.method === "HEAD") {
      const order = (url.searchParams.get("order") ?? "")
        .split(",")
        .filter(Boolean)
        .map((o) => {
          const [col, dir] = o.split(".");
          return `t.${ident(col)} ${dir === "desc" ? "desc" : "asc"}`;
        });
      const limit = Number(url.searchParams.get("limit")) || null;
      const offset = Number(url.searchParams.get("offset")) || 0;
      let count = null;
      if (wantCount) count = Number((await c.query(`select count(*) n from public.${table} t ${whereSql}`, values)).rows[0].n);
      if (req.method === "HEAD") return { data: null, count };
      const sql = `select ${projection} from public.${table} t ${whereSql} ${order.length ? `order by ${order.join(", ")}` : ""} ${
        limit ? `limit ${limit}` : ""
      } offset ${offset}`;
      const rows = (await c.query(sql, values)).rows;
      return { data: single ? (rows[0] ?? null) : rows, count, empty: single && !rows.length };
    }
    let rows;
    if (req.method === "POST") {
      const data = JSON.parse(body);
      rows = [];
      for (const d of Array.isArray(data) ? data : [data]) {
        const ks = Object.keys(d);
        const r = await c.query(
          `insert into public.${table} (${ks.map(ident).join(", ")}) values (${ks.map((_, i) => `$${i + 1}`).join(", ")}) returning *`,
          ks.map((k) => d[k]),
        );
        rows.push(...r.rows);
      }
    } else if (req.method === "PATCH") {
      const d = JSON.parse(body);
      const ks = Object.keys(d);
      const base = values.length;
      const sets = ks.map((k, i) => `${ident(k)} = $${base + i + 1}`).join(", ");
      rows = (await c.query(`update public.${table} t set ${sets} ${whereSql} returning *`, [...values, ...ks.map((k) => d[k])]))
        .rows;
    } else if (req.method === "DELETE") {
      rows = (await c.query(`delete from public.${table} t ${whereSql} returning *`, values)).rows;
    } else throw Object.assign(new Error("method"), { status: 405 });
    return { data: single ? (rows[0] ?? null) : rows, empty: single && !rows.length };
  });
}

function authUser(u) {
  return {
    id: u.id,
    aud: "authenticated",
    role: "authenticated",
    email: u.email,
    app_metadata: { provider: "email" },
    user_metadata: {},
    created_at: new Date().toISOString(),
  };
}

async function auth(req, body, url) {
  const p = url.pathname;
  if (p === "/auth/v1/token") {
    const grant = url.searchParams.get("grant_type");
    const b = body ? JSON.parse(body) : {};
    let user;
    if (grant === "password") {
      if (b.password !== PASSWORD) throw Object.assign(new Error("Invalid login credentials"), { status: 400, auth: true });
      user = (await pool.query("select id, email from auth.users where lower(email) = lower($1)", [b.email])).rows[0];
      if (!user) throw Object.assign(new Error("Invalid login credentials"), { status: 400, auth: true });
    } else if (grant === "refresh_token") {
      const c = readJwt(b.refresh_token ?? "");
      if (!c) throw Object.assign(new Error("Invalid Refresh Token"), { status: 400, auth: true });
      user = { id: c.sub, email: c.email };
    } else throw Object.assign(new Error("unsupported grant"), { status: 400, auth: true });
    const now = Math.floor(Date.now() / 1000);
    const claims = { sub: user.id, email: user.email, role: "authenticated", aud: "authenticated", iat: now, exp: now + 3600, session_id: "s" };
    return {
      access_token: makeJwt(claims),
      token_type: "bearer",
      expires_in: 3600,
      expires_at: now + 3600,
      refresh_token: makeJwt({ ...claims, exp: now + 86400 }),
      user: authUser(user),
    };
  }
  if (p === "/auth/v1/user") {
    const c = readJwt((req.headers.authorization ?? "").replace(/^Bearer /, ""));
    if (!c) throw Object.assign(new Error("invalid JWT"), { status: 401, auth: true });
    return authUser({ id: c.sub, email: c.email });
  }
  if (p === "/auth/v1/logout") return {};
  throw Object.assign(new Error("not found"), { status: 404 });
}

http
  .createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", async () => {
      const url = new URL(req.url, "http://x");
      try {
        if (url.pathname.startsWith("/auth/")) {
          const out = await auth(req, body, url);
          res.writeHead(200, { "content-type": "application/json" });
          res.end(JSON.stringify(out));
          return;
        }
        const out = await rest(req, body, url, identity(req));
        const headers = { "content-type": "application/json" };
        if (out.count !== null && out.count !== undefined) headers["content-range"] = `0-0/${out.count}`;
        if (out.empty) {
          res.writeHead(406, headers);
          res.end(JSON.stringify({ code: "PGRST116", message: "JSON object requested, multiple (or no) rows returned", details: null, hint: null }));
          return;
        }
        res.writeHead(200, headers);
        res.end(req.method === "HEAD" ? undefined : JSON.stringify(out.data));
      } catch (e) {
        const status = e.status ?? (e.code === "42501" ? 403 : 400);
        res.writeHead(status, { "content-type": "application/json" });
        res.end(
          JSON.stringify(
            e.auth
              ? { error: "invalid_grant", error_description: e.message, msg: e.message, code: status }
              : { message: e.message, code: e.code ?? "P0001", details: e.detail ?? null, hint: null },
          ),
        );
      }
    });
  })
  .listen(PORT, () => console.log(`fake supabase on :${PORT}`));
