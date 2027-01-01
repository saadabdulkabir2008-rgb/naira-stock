// A focused emulation of the PostgREST API that supabase-js talks to, executed
// against the real migrations in PGlite. It supports the subset of PostgREST the
// application uses: filtering, ordering, ranges, exact counts, embedding with
// foreign-key hints and inner joins, upserts, and RPC calls.
//
// Each request runs inside one transaction with the caller's JWT claims and
// database role set, so the real row-level policies decide everything.
import { withClaims } from "./db.mjs";

export class RestError extends Error {
  constructor(status, code, message, details = null, hint = null) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
    this.hint = hint;
  }
}

const RESERVED = new Set(["select", "order", "limit", "offset", "on_conflict", "columns"]);
const IDENT = /^[a-z_][a-z0-9_]*$/;
const OPERATORS = ["eq", "neq", "gt", "gte", "lt", "lte", "like", "ilike", "is", "in", "cs", "cd"];
const COMPARISONS = { gt: ">", gte: ">=", lt: "<", lte: "<=", like: "like", ilike: "ilike" };
const OBJECT_ACCEPT = "application/vnd.pgrst.object+json";

const quote = (name) => {
  if (!IDENT.test(name)) throw new RestError(400, "42703", `Invalid identifier: "${name}"`);
  return `"${name}"`;
};

function pgErrorToRest(error) {
  if (error instanceof RestError) return error;
  const code = error.code || "X";
  const statusByCode = {
    "42501": 403, "42000": 403,
    "28000": 401, "28P01": 401,
    P0002: 404, "42P01": 404,
    "23505": 409, "23503": 409, "23P01": 409, // unique / foreign-key / exclusion violations
    // Raised business-rule violations (P0001/P0004) and bad input are 400, as in PostgREST.
  };
  return new RestError(statusByCode[code] || 400, code, error.message || "Database error", error.detail || null, error.hint || null);
}

// ---------------------------------------------------------------------------
// Select-list grammar:  *,  col, col2,  table(*),  alias:table!fk!inner(col)
// ---------------------------------------------------------------------------
export function parseSelect(select) {
  const text = select ?? "*";
  const items = [];
  let index = 0;
  while (index < text.length) {
    while (index < text.length && (text[index] === "," || text[index] === " ")) index += 1;
    if (index >= text.length) break;
    let end = index;
    let depth = 0;
    while (end < text.length && !(depth === 0 && text[end] === ",")) {
      if (text[end] === "(") depth += 1;
      if (text[end] === ")") depth -= 1;
      end += 1;
    }
    const item = text.slice(index, end).trim();
    index = end;
    const open = item.indexOf("(");
    if (open === -1) {
      if (item) items.push({ column: item });
      continue;
    }
    const head = item.slice(0, open).trim();
    const inner = item.slice(open + 1, item.lastIndexOf(")")).trim();
    const colon = head.indexOf(":");
    const alias = colon === -1 ? null : head.slice(0, colon).trim();
    const path = (colon === -1 ? head : head.slice(colon + 1)).trim();
    const [table, ...hints] = path.split("!");
    items.push({
      alias,
      table,
      fk: hints.find((hint) => hint !== "inner") || null,
      inner: hints.includes("inner"),
      fields: inner === "count" ? "count" : parseSelect(inner),
    });
  }
  return items;
}

// ---------------------------------------------------------------------------
// Schema metadata
// ---------------------------------------------------------------------------
export async function loadSchema(db) {
  const tables = {};
  for (const column of (await db.query(`
    select table_name, column_name, data_type, udt_name from information_schema.columns
    where table_schema = 'public' order by table_name, ordinal_position`)).rows) {
    (tables[column.table_name] ||= { columns: {}, pk: [] }).columns[column.column_name] = column.data_type;
  }
  for (const key of (await db.query(`
    select tc.table_name, kcu.column_name
    from information_schema.table_constraints tc
    join information_schema.key_column_usage kcu
      on kcu.constraint_name = tc.constraint_name and kcu.table_schema = tc.table_schema
    where tc.constraint_type = 'PRIMARY KEY' and tc.table_schema = 'public'
    order by tc.table_name, kcu.ordinal_position`)).rows) {
    if (tables[key.table_name]) tables[key.table_name].pk.push(key.column_name);
  }
  const byChild = {};
  const byParent = {};
  for (const relation of (await db.query(`
    select child.relname as child_table, parent.relname as parent_table,
           (select array_agg(a.attname order by k.ord) from unnest(c.conkey) with ordinality as k(attnum, ord)
              join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.attnum) as child_cols,
           (select array_agg(a.attname order by k.ord) from unnest(c.confkey) with ordinality as k(attnum, ord)
              join pg_attribute a on a.attrelid = c.confrelid and a.attnum = k.attnum) as parent_cols
    from pg_constraint c
    join pg_class child on child.oid = c.conrelid
    join pg_class parent on parent.oid = c.confrelid
    join pg_namespace n on n.oid = c.connamespace
    where c.contype = 'f' and n.nspname = 'public'`)).rows) {
    (byChild[relation.child_table] ||= []).push({ ...relation, direction: "many-to-one" });
    (byParent[relation.parent_table] ||= []).push({ ...relation, direction: "one-to-many" });
  }
  return { tables, byChild, byParent };
}

// ---------------------------------------------------------------------------
// Values and filters
// ---------------------------------------------------------------------------
function unquote(value) {
  const text = String(value);
  if (text.length >= 2 && text.startsWith('"') && text.endsWith('"')) {
    return text.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, "\\");
  }
  return text;
}

function parseScalar(raw) {
  const text = unquote(raw);
  return text === "null" ? null : text;
}

function parseIn(raw) {
  const inner = String(raw).trim().replace(/^\(/, "").replace(/\)$/, "");
  if (!inner) return [];
  const values = [];
  let current = "";
  let quoted = false;
  for (const char of inner) {
    if (char === '"') quoted = !quoted;
    else if (char === "," && !quoted) { values.push(unquote(current.trim())); current = ""; }
    else current += char;
  }
  values.push(unquote(current.trim()));
  return values;
}

function parseJson(raw) {
  const text = unquote(raw);
  try { return JSON.parse(text); } catch { return text; }
}

// PostgREST puts the operator in the value:  ?path.column=op.value
function parseFilterKey(key, rawValue) {
  const parts = key.split(".");
  const column = parts.pop();
  const path = parts.join(".");
  const text = String(rawValue);
  const match = text.match(/^(not\.[a-z]+|[a-z]+)\./);
  const operator = match && (OPERATORS.includes(match[1]) || (match[1].startsWith("not.") && OPERATORS.includes(match[1].slice(4))))
    ? match[1]
    : "eq";
  const value = operator === match?.[1] ? text.slice(operator.length + 1) : text;
  return { path, column, operator, rawValue: value };
}

function filterToSql(column, operator, rawValue, params) {
  const not = operator.startsWith("not.");
  const op = not ? operator.slice(4) : operator;
  const expr = quote(column);
  const add = (value) => { params.push(value); return `$${params.length}`; };
  let sql;
  if (op === "is") {
    const what = String(rawValue);
    const negated = what.startsWith("not.");
    const target = negated ? what.slice(4) : what;
    if (!["null", "true", "false", "unknown"].includes(target)) {
      throw new RestError(400, "22P02", `Invalid "is" filter value "${what}"`);
    }
    sql = `${expr} is ${negated ? "not " : ""}${target}`;
  } else if (op === "in") {
    const values = parseIn(rawValue);
    sql = values.length ? `${expr} in (${values.map(add).join(", ")})` : "false";
  } else if (op === "cs") {
    sql = `${expr} @> ${add(JSON.stringify(parseJson(rawValue)))}::jsonb`;
  } else if (op === "eq") {
    const value = parseScalar(rawValue);
    sql = value === null ? `${expr} is null` : `${expr} = ${add(value)}`;
  } else if (op === "neq") {
    const value = parseScalar(rawValue);
    sql = value === null ? `${expr} is not null` : `${expr} <> ${add(value)}`;
  } else if (COMPARISONS[op]) {
    sql = `${expr} ${COMPARISONS[op]} ${add(parseScalar(rawValue))}`;
  } else {
    throw new RestError(400, "22P02", `Unsupported filter operator "${operator}"`);
  }
  return not ? `not (${sql})` : sql;
}

// ---------------------------------------------------------------------------
// Embedding
// ---------------------------------------------------------------------------
function findRelation(schema, table, target, fkHint) {
  const candidates = [
    ...(schema.byChild[table] || []).filter((relation) => relation.parent_table === target),
    ...(schema.byParent[table] || []).filter((relation) => relation.child_table === target),
  ];
  if (fkHint) {
    const match = candidates.find((relation) => relation.child_cols.includes(fkHint));
    if (match) return match;
  }
  if (candidates.length > 1) {
    throw new RestError(300, "PGRST203", `Could not embed "${target}" because more than one foreign key joins it to "${table}". Name the foreign-key column.`);
  }
  return candidates[0] || null;
}

const keyValue = (row, columns) => JSON.stringify(columns.map((column) => normaliseValue(row[column] ?? null)));

function normaliseValue(value) {
  return value instanceof Date ? value.toISOString() : value;
}


async function loadRelated(tx, schema, table, keyColumns, keySets, filters, fields) {
  const params = [];
  const keyConditions = [];
  for (const values of keySets) {
    const placeholders = keyColumns.map((column, index) => {
      params.push(normaliseValue(values[index]));
      return `$${params.length}`;
    });
    keyConditions.push(`(${keyColumns.map(quote).join(", ")}) = (${placeholders.join(", ")})`);
  }
  const filterConditions = filters.map((filter) => filterToSql(filter.column, filter.operator, filter.rawValue, params));
  const where = [`(${keyConditions.join(" or ")})`, ...filterConditions].join(" and ");
  // Always load every column: the key columns needed by embedding may not be in
  // the caller's select list. The requested columns are applied when shaping.
  return (await tx.query(`select * from public.${quote(table)} where ${where}`, params)).rows;
}

async function attachEmbeds(tx, schema, table, rows, embeds, embedFilters, depth = 0) {
  for (const embed of embeds) {
    if (depth > 4) throw new RestError(400, "PGRST100", "Embedding is nested too deeply");
    const relation = findRelation(schema, table, embed.table, embed.fk);
    if (!relation) {
      throw new RestError(400, "PGRST200", `Could not find a relationship between "${table}" and "${embed.table}"`);
    }
    const key = embed.alias || embed.table;
    const filters = embedFilters[key] || [];
    let loaded = [];
    if (rows.length) {
      const unique = new Map();
      if (relation.direction === "many-to-one") {
        for (const row of rows) {
          const values = relation.child_cols.map((column) => row[column] ?? null);
          if (values.every((value) => value === null)) continue;
          unique.set(keyValue(row, relation.child_cols), values);
        }
        loaded = unique.size
          ? await loadRelated(tx, schema, relation.parent_table, relation.parent_cols, [...unique.values()], filters, embed.fields)
          : [];
      } else {
        for (const row of rows) unique.set(keyValue(row, relation.parent_cols), relation.parent_cols.map((column) => row[column] ?? null));
        loaded = unique.size
          ? await loadRelated(tx, schema, relation.child_table, relation.child_cols, [...unique.values()], filters, embed.fields)
          : [];
      }
    }
    for (const row of rows) {
      const own = relation.direction === "many-to-one" ? relation.child_cols : relation.parent_cols;
      const theirs = relation.direction === "many-to-one" ? relation.parent_cols : relation.child_cols;
      const matches = loaded.filter((candidate) => keyValue(candidate, theirs) === keyValue(row, own));
      row[key] = relation.direction === "many-to-one" ? (matches[0] ?? null) : matches;
    }
    if (embed.inner) {
      const keep = relation.direction === "many-to-one" ? (row) => row[key] : (row) => row[key].length > 0;
      for (let index = rows.length - 1; index >= 0; index -= 1) if (!keep(rows[index])) rows.splice(index, 1);
    }
    if (embed.fields === "count") {
      for (const row of rows) row[key] = [{ count: Array.isArray(row[key]) ? row[key].length : row[key] ? 1 : 0 }];
      continue;
    }
    const children = rows.flatMap((row) => (Array.isArray(row[key]) ? row[key] : row[key] ? [row[key]] : []));
    const childEmbeds = embed.fields.filter((item) => item.table);
    if (childEmbeds.length && children.length) {
      const childFilters = {};
      for (const [path, list] of Object.entries(embedFilters)) {
        if (path.startsWith(`${key}.`)) (childFilters[path.slice(key.length + 1)] ||= []).push(...list);
      }
      const childTable = relation.direction === "many-to-one" ? relation.parent_table : relation.child_table;
      await attachEmbeds(tx, schema, childTable, children, childEmbeds, childFilters, depth + 1);
    }
  }
  return rows;
}

// ---------------------------------------------------------------------------
// Row shaping
// ---------------------------------------------------------------------------
function convert(value, type) {
  if (value === null || value === undefined) return null;
  if (type === "date" && value instanceof Date) return value.toISOString().slice(0, 10);
  if (type === "numeric" || type === "bigint") return Number(value);
  if ((type === "json" || type === "jsonb") && typeof value === "string") {
    try { return JSON.parse(value); } catch { return value; }
  }
  return normaliseValue(value);
}

function finaliseRow(schema, table, row) {
  const types = schema.tables[table]?.columns || {};
  const output = {};
  for (const [column, value] of Object.entries(row)) {
    if (value && typeof value === "object" && !(value instanceof Date) && !(column in types)) {
      // An embedded resource, shaped below by its own table types.
      output[column] = value;
    } else {
      output[column] = convert(value, types[column]);
    }
  }
  return output;
}

// Like PostgREST, refuse a select list that names columns which do not exist.
function validateFields(schema, table, fields, trail = "") {
  const known = schema.tables[table]?.columns || {};
  for (const field of fields) {
    const path = `${trail}${trail ? "." : ""}${field.alias || field.table || field.column}`;
    if (field.table) {
      const child = childTableFor(schema, table, field);
      if (field.fields !== "count") validateFields(schema, child, field.fields, path);
      continue;
    }
    if (field.column !== "*" && !(field.column in known)) {
      throw new RestError(400, "42703", `column "${field.column}" of relation "${table}" does not exist (${path})`);
    }
  }
}

function childTableFor(schema, table, field) {
  const relation = findRelation(schema, table, field.table, field.fk);
  return relation.direction === "many-to-one" ? relation.parent_table : relation.child_table;
}

// Applies the select list to loaded rows, recursing into embedded resources so
// each level is converted with its own table's column types.
function finalise(schema, table, rows, fields) {
  const types = schema.tables[table]?.columns || {};
  const columnFields = fields.filter((field) => !field.table);
  const embedFields = fields.filter((field) => field.table);
  const wantAll = columnFields.some((field) => field.column === "*");
  return rows.map((row) => {
    const output = {};
    if (wantAll) {
      for (const [column, value] of Object.entries(row)) {
        if (!(column in types)) continue;
        output[column] = convert(value, types[column]);
      }
    } else {
      for (const field of columnFields) {
        if (field.column in row) output[field.column] = convert(row[field.column], types[field.column]);
      }
    }
    for (const field of embedFields) {
      const key = field.alias || field.table;
      if (field.fields === "count") { output[key] = row[key]; continue; }
      const childTable = childTableFor(schema, table, field);
      const value = row[key];
      output[key] = Array.isArray(value)
        ? finalise(schema, childTable, value, field.fields)
        : value ? finalise(schema, childTable, [value], field.fields)[0] : value;
    }
    return output;
  });
}

// ---------------------------------------------------------------------------
// Mutations
// ---------------------------------------------------------------------------
async function runMutation(tx, schema, table, req, params, filters) {
  const conditions = filters.map((filter) => filterToSql(filter.column, filter.operator, filter.rawValue, params));
  const where = conditions.length ? `where ${conditions.join(" and ")}` : "";
  const columns = schema.tables[table]?.columns || {};
  const prefer = (req.headers.prefer || "").toLowerCase();
  const representation = prefer.includes("return=representation");
  let rows = [];

  if (req.method === "POST") {
    const input = Array.isArray(req.body) ? req.body : [req.body];
    if (!input.length || input.some((row) => !row || typeof row !== "object")) {
      throw new RestError(400, "PGRST102", "Provide a row or an array of rows to insert");
    }
    const names = [...new Set(input.flatMap((row) => Object.keys(row)))].filter((name) => name in columns);
    if (!names.length) throw new RestError(400, "PGRST102", "None of the submitted columns exist on this table");
    const tuples = input.map((row) => `(${names.map((name) => { params.push(row[name] ?? null); return `$${params.length}`; }).join(", ")})`);
    let conflict = "";
    const merge = prefer.includes("resolution=merge-duplicates");
    const ignore = prefer.includes("resolution=ignore-duplicates");
    if (merge || ignore) {
      const target = (req.params.get("on_conflict") || schema.tables[table].pk.join(",")).split(",").filter(Boolean);
      const assignments = merge
        ? `do update set ${names.filter((name) => !target.includes(name)).map((name) => `${quote(name)} = excluded.${quote(name)}`).join(", ")}`
        : "do nothing";
      conflict = target.length ? `on conflict (${target.map(quote).join(", ")}) ${assignments}` : `on conflict ${assignments}`;
    }
    ({ rows } = await tx.query(
      `insert into public.${quote(table)} (${names.map(quote).join(", ")}) values ${tuples.join(", ")} ${conflict} ${representation ? "returning *" : ""}`,
      params,
    ));
  } else if (req.method === "PATCH") {
    const names = Object.keys(req.body || {}).filter((name) => name in columns);
    if (!names.length) throw new RestError(400, "PGRST102", "None of the submitted columns exist on this table");
    const setters = names.map((name) => { params.push(req.body[name] ?? null); return `${quote(name)} = $${params.length}`; });
    ({ rows } = await tx.query(
      `update public.${quote(table)} set ${setters.join(", ")} ${where} ${representation ? "returning *" : ""}`, params));
  } else if (req.method === "DELETE") {
    ({ rows } = await tx.query(`delete from public.${quote(table)} ${where} ${representation ? "returning *" : ""}`, params));
  }
  return rows;
}

async function runRpc(tx, req, params) {
  const info = (await tx.query(`
    select p.proargnames, p.proargdefaults, p.proretset, t.typcategory, t.typname, t.typrelid
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    join pg_type t on t.oid = p.prorettype
    where n.nspname = 'public' and p.proname = $1`, [req.fn])).rows[0];
  if (!info || info.typname === "trigger") {
    throw new RestError(404, "PGRST202", `Could not find the function public.${req.fn} in the schema cache`);
  }
  const names = info.proargnames || [];
  const defaults = info.proargdefaults || 0;
  const args = [];
  for (const [index, name] of names.entries()) {
    const supplied = Object.prototype.hasOwnProperty.call(req.body || {}, name);
    if (!supplied && index < names.length - defaults) {
      throw new RestError(404, "PGRST204", `Could not find the function public.${req.fn}(${names.join(", ")}) in the schema cache`);
    }
    if (supplied) {
      params.push(req.body[name] ?? null);
      args.push(`${quote(name)} => $${params.length}`);
    }
  }
  for (const key of Object.keys(req.body || {})) {
    if (!names.includes(key)) throw new RestError(404, "PGRST203", `Unknown argument "${key}" for public.${req.fn}`);
  }
  const isJson = ["json", "jsonb", "jsonpath"].includes(info.typname);
  const isComposite = !isJson && (info.typcategory === "C" || info.typcategory === "P");
  // Row-returning functions are expanded with `select *` so their columns arrive
  // as an object rather than the Postgres text form of a composite.
  const sql = isComposite
    ? `select * from public.${quote(req.fn)}(${args.join(", ")})`
    : `select public.${quote(req.fn)}(${args.join(", ")}) as value`;
  const { rows } = await tx.query(sql, params);
  if (info.typname === "void") return null;
  if (isComposite) {
    const rowTypes = {};
    for (const attribute of (await tx.query(`
      select a.attname, format_type(a.atttypid, a.atttypmod) as type
      from pg_attribute a where a.attrelid = $1 and a.attnum > 0 and not a.attisdropped`, [info.typrelid])).rows) {
      const type = attribute.type;
      rowTypes[attribute.attname] = type.startsWith("numeric") ? "numeric"
        : type.startsWith("json") ? "jsonb"
        : type === "date" ? "date"
        : type.startsWith("timestamp") ? "timestamptz" : "text";
    }
    const shape = (source) => Object.fromEntries(
      Object.entries(source ?? {}).map(([key, value]) => [key, convert(value, rowTypes[key])]));
    // A set-returning function yields many rows; otherwise exactly one row (or none).
    if (info.proretset) return rows.map((row) => shape(row));
    return rows.length ? shape(rows[0]) : null;
  }
  const scalar = (value) => convert(value, isJson ? "jsonb" : info.typcategory === "N" ? "numeric" : undefined);
  // A set-returning scalar function yields many values; otherwise exactly one.
  return info.proretset ? rows.map((row) => scalar(row.value)) : rows.length ? scalar(rows[0].value) : null;
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------
export async function executeRest(db, schema, req) {
  const role = req.auth?.role === "service_role" ? "service"
    : req.auth?.sub ? "authenticated" : "anon";
  return withClaims(db, { sub: req.auth?.sub || null, role }, async (tx) => {
    try {
      const params = [];
      if (req.fn) {
        const result = await runRpc(tx, req, params);
        return { status: 200, body: result };
      }
      const table = req.table;
      if (!schema.tables[table]) {
        throw new RestError(404, "42P01", `relation "${table}" in schema "public" does not exist`);
      }
      const fields = parseSelect(req.params.get("select") || "*");
      validateFields(schema, table, fields);
      const embeds = fields.filter((item) => item.table);
      const baseFilters = [];
      const embedFilters = {};
      for (const [key, rawValue] of req.params.entries()) {
        if (RESERVED.has(key)) continue;
        const parsed = parseFilterKey(key, rawValue);
        if (parsed.path) (embedFilters[parsed.path] ||= []).push(parsed);
        else baseFilters.push(parsed);
      }

      const prefer = (req.headers.prefer || "").toLowerCase();
      const representation = prefer.includes("return=representation");
      const wantsObject = (req.headers.accept || "").includes(OBJECT_ACCEPT);

      let rows;
      let total = null;
      if (req.method === "GET" || req.method === "HEAD") {
        const where = baseFilters.map((filter) => filterToSql(filter.column, filter.operator, filter.rawValue, params));
        const whereSql = where.length ? `where ${where.join(" and ")}` : "";
        if (prefer.includes("count=exact") || req.method === "HEAD") {
          total = (await tx.query(`select count(*)::int as count from public.${quote(table)} ${whereSql}`, params)).rows[0].count;
        }
        const order = (req.params.get("order") || "").split(",").filter(Boolean).map((entry) => {
          const [column, direction, nulls] = entry.trim().split(".");
          return `${quote(column)} ${direction === "desc" ? "desc" : "asc"} ${nulls === "nullsfirst" ? "nulls first" : nulls === "nullslast" ? "nulls last" : ""}`.trim();
        });
        const range = (req.headers.range || "").match(/^(\d+)-(\d*)$/);
        const limit = req.params.has("limit") ? Number(req.params.get("limit"))
          : range ? (range[2] === "" ? null : Number(range[2]) - Number(range[1]) + 1) : null;
        const offset = req.params.has("offset") ? Number(req.params.get("offset")) : range ? Number(range[1]) : null;
        const paging = [
          Number.isFinite(limit) && limit !== null ? `limit ${limit}` : "",
          offset !== null ? `offset ${offset}` : "",
        ].filter(Boolean).join(" ");
        ({ rows } = await tx.query(
          `select * from public.${quote(table)} ${whereSql} ${order.length ? `order by ${order.join(", ")}` : ""} ${paging}`,
          params,
        ));
        await attachEmbeds(tx, schema, table, rows, embeds, embedFilters);
      } else {
        rows = await runMutation(tx, schema, table, req, params, baseFilters);
        await attachEmbeds(tx, schema, table, rows, embeds, embedFilters);
      }

      const shaped = finalise(schema, table, rows, fields);
      if (req.method === "HEAD") return { status: 200, body: null, total };
      if (wantsObject) {
        if (shaped.length !== 1) {
          throw new RestError(406, "406", "JSON object requested, multiple (or no) rows returned");
        }
        return { status: 200, body: shaped[0], total };
      }
      if (!representation && req.method !== "GET") {
        return { status: req.method === "POST" ? 201 : 204, body: null, total: null };
      }
      return { status: req.method === "POST" ? 201 : 200, body: shaped, total };
    } catch (error) {
      throw pgErrorToRest(error);
    }
  });
}
