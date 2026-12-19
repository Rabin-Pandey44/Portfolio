// API for the gift trees. Runs on Cloudflare Workers with a D1 database.
//
// Who can see what:
// - Anyone with the link: the tree, and how many gifts are on it.
// - The owner (has the secret key): also who each gift is from.
// - A sender can take their own gift back for 24 hours, until the tree opens.
// - Messages and photos: nobody before the opening time. After it, the owner,
//   and the public only for gifts the owner chose to share.

const LIMITS = { name: 40, greeting: 140, sender: 40, message: 600, photo: 450_000, body: 600_000, gifts: 300, treesPerHour: 30, giftsPerHour: 120, allGiftsPerHour: 1500, codesPerHour: 10 };
const LOOK = {
  scene: ["winter", "midnight", "gorkha", "candy"],
  tree: ["pine", "peepal"],
  color: ["green", "sage", "teal", "blue", "lavender", "plum", "rose", "red", "gold", "ice", "white", "black"],
  lights: ["warm", "party", "blue", "off"],
  topper: ["star", "heart", "moon", "flower", "paw", "none"],
  baubles: ["glass", "gold", "candy", "none"],
  friend: ["dog", "none"],
};
const KINDS = ["box", "tall", "round", "heart", "star", "flower", "paw", "kite"];
const WRAPS = ["blue", "red", "gold", "green", "pink", "white", "plum"];
const RIBBONS = ["gold", "white", "red", "blue", "green", "pink"];
const PAPERS = ["plain", "dots", "stripes", "shiny"];
const DAY = 24 * 60 * 60 * 1000;
const YEAR = 366 * 24 * 60 * 60 * 1000;

class Problem extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const HEADERS = {
  "Access-Control-Allow-Origin": "*", // safe: no cookies, the owner key is sent in a header
  "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "default-src 'none'; sandbox",
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
};
const json = (data, status = 200) => Response.json(data, { status, headers: HEADERS });

const LETTERS = "23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz"; // 56, no look-alikes
function randomId(length) {
  let id = "";
  while (id.length < length) {
    for (const byte of crypto.getRandomValues(new Uint8Array(length))) {
      if (byte < 224 && id.length < length) id += LETTERS[byte % 56]; // 224 = 4 * 56, keeps it even
    }
  }
  return id;
}
async function hash(text) {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function text(value, max, { required = false, lines = false } = {}) {
  if (value == null) value = "";
  if (typeof value !== "string") throw new Problem(400, "Invalid text");
  value = value.normalize("NFC").replace(/\r\n?/g, "\n").replace(lines ? /[\u0000-\u0009\u000B-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g : /[\u0000-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g, " ").trim();
  if (required && !value) throw new Problem(400, "Something is missing");
  if (value.length > max) throw new Problem(400, "Too long");
  return value;
}
function pick(value, options) {
  if (!options.includes(value)) throw new Problem(400, "Unknown choice");
  return value;
}
function readLook(look) {
  if (!look || typeof look !== "object") throw new Problem(400, "Invalid look");
  return JSON.stringify(Object.fromEntries(Object.entries(LOOK).map(([key, options]) => [key, pick(look[key] ?? (key === "baubles" ? "glass" : undefined), options)])));
}
async function readJson(request) {
  const body = await readBody(request, 10_000);
  try {
    const data = JSON.parse(new TextDecoder().decode(body));
    if (data && typeof data === "object") return data;
  } catch { /* falls through */ }
  throw new Problem(400, "Invalid request");
}
// Stops reading as soon as the limit is passed, whatever Content-Length says.
async function readBody(request, max) {
  const parts = [];
  let size = 0;
  for await (const part of request.body ?? []) {
    size += part.byteLength;
    if (size > max) throw new Problem(413, "Too large");
    parts.push(part);
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}
function photoType(bytes) {
  const at = (start, ...values) => values.every((value, i) => bytes[start + i] === value);
  if (at(0, 0xff, 0xd8, 0xff)) return "image/jpeg";
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return "image/webp";
  throw new Problem(400, "Photo must be a JPEG or WebP picture");
}

async function slowDown(request, env, action, max, perVisitor = true) {
  const hour = Math.floor(Date.now() / 3_600_000);
  const address = perVisitor ? request.headers.get("CF-Connecting-IP") || "local" : "everyone";
  const who = await hash(`${action}|${hour}|${address}`); // the address itself is never stored
  const row = await env.DB.prepare("INSERT INTO hits (who, hour, count) VALUES (?, ?, 1) ON CONFLICT (who, hour) DO UPDATE SET count = count + 1 RETURNING count").bind(who, hour).first();
  if (row.count === 1) await env.DB.prepare("DELETE FROM hits WHERE hour < ?").bind(hour - 1).run();
  if (row.count > max) throw new Problem(429, "Too many at once. Please try again in an hour");
}

// A short code people can write down. 8 letters is safe because guesses are limited per hour.
const readCode = (value) => text(value, 20).replace(/[^A-Za-z0-9]/g, "").toUpperCase();
const CODE_LETTERS = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"; // 32, no look-alikes
const randomCode = () => [...crypto.getRandomValues(new Uint8Array(8))].map((byte) => CODE_LETTERS[byte % 32]).join("");

async function findTree(env, id) {
  const tree = await env.DB.prepare("SELECT * FROM trees WHERE id = ?").bind(id).first();
  if (!tree) throw new Problem(404, "Tree not found");
  return tree;
}
async function isOwner(request, env, tree) {
  const key = request.headers.get("Authorization")?.match(/^Bearer ([A-Za-z0-9]{24})$/)?.[1];
  if (!key) return false;
  const found = await hash(key);
  if (found === tree.key_hash) return true;
  return Boolean(await env.DB.prepare("SELECT 1 FROM owner_keys WHERE key_hash = ? AND tree_id = ?").bind(found, tree.tree_id ?? tree.id).first());
}
async function ownerOnly(request, env, tree) {
  if (!(await isOwner(request, env, tree))) throw new Problem(403, "Only the owner can do this");
}

async function createTree(request, env) {
  const data = await readJson(request);
  const now = Date.now();
  const openAt = Number(data.openAt);
  if (!Number.isFinite(openAt) || openAt > now + YEAR) throw new Problem(400, "Choose an opening day within a year");
  const row = [text(data.name, LIMITS.name, { required: true }), text(data.greeting, LIMITS.greeting), readLook(data.look), Math.max(now, Math.floor(openAt)), now];
  await slowDown(request, env, "tree", LIMITS.treesPerHour);
  const id = randomId(10);
  const key = randomId(24);
  const code = randomCode();
  await env.DB.prepare("INSERT INTO trees (id, key_hash, code_hash, name, greeting, look, open_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").bind(id, await hash(key), await hash(`${id}|${code}`), ...row).run();
  return json({ id, key, code }, 201);
}

// The tree's link and its short code give the owner a new key on another device.
async function openWithCode(request, env, id) {
  const { code } = await readJson(request);
  await slowDown(request, env, "code", LIMITS.codesPerHour);
  await slowDown(request, env, `code ${id}`, LIMITS.codesPerHour, false);
  const tree = await env.DB.prepare("SELECT id, code_hash FROM trees WHERE id = ?").bind(id).first();
  if (!tree?.code_hash || (await hash(`${id}|${readCode(code)}`)) !== tree.code_hash) throw new Problem(403, "Wrong code");
  const key = randomId(24);
  await env.DB.prepare("INSERT INTO owner_keys (key_hash, tree_id) VALUES (?, ?)").bind(await hash(key), id).run();
  return json({ key });
}
// For trees made before codes existed, or when the old code was seen by someone else.
async function newCode(request, env, id) {
  await ownerOnly(request, env, await findTree(env, id));
  const code = randomCode();
  await env.DB.prepare("UPDATE trees SET code_hash = ? WHERE id = ?").bind(await hash(`${id}|${code}`), id).run();
  return json({ code });
}

async function showTree(request, env, id) {
  const tree = await findTree(env, id);
  const owner = await isOwner(request, env, tree);
  const now = Date.now();
  const opened = now >= tree.open_at;
  const { results } = await env.DB.prepare("SELECT id, sender, message, kind, wrap, ribbon, paper, shared, photo_type, created_at FROM gifts WHERE tree_id = ? ORDER BY created_at, id").bind(id).all();
  const gifts = results.map((gift) => {
    const item = { kind: gift.kind, wrap: gift.wrap, ribbon: gift.ribbon, paper: gift.paper };
    if (owner) Object.assign(item, { id: gift.id, from: gift.sender });
    if (opened && (owner || gift.shared)) Object.assign(item, { id: gift.id, from: gift.sender, message: gift.message, photo: Boolean(gift.photo_type), shared: Boolean(gift.shared) });
    return item;
  });
  return json({ id, name: tree.name, greeting: tree.greeting, look: { baubles: "glass", ...JSON.parse(tree.look) }, openAt: tree.open_at, opened, now, owner, gifts });
}

async function changeTree(request, env, id) {
  const tree = await findTree(env, id);
  await ownerOnly(request, env, tree);
  const data = await readJson(request);
  // The opening day cannot be changed, so a sealed gift stays sealed.
  await env.DB.prepare("UPDATE trees SET name = ?, greeting = ?, look = ? WHERE id = ?").bind(text(data.name, LIMITS.name, { required: true }), text(data.greeting, LIMITS.greeting), readLook(data.look), id).run();
  return json({ ok: true });
}

async function removeTree(request, env, id) {
  await ownerOnly(request, env, await findTree(env, id));
  await env.DB.batch([env.DB.prepare("DELETE FROM gifts WHERE tree_id = ?").bind(id), env.DB.prepare("DELETE FROM owner_keys WHERE tree_id = ?").bind(id), env.DB.prepare("DELETE FROM trees WHERE id = ?").bind(id)]);
  return json({ ok: true });
}

async function addGift(request, env, treeId) {
  await findTree(env, treeId);
  const type = request.headers.get("Content-Type") || "";
  if (!type.startsWith("multipart/form-data")) throw new Problem(400, "Invalid request");
  const body = await readBody(request, LIMITS.body);
  let form;
  try { form = await new Response(body, { headers: { "Content-Type": type } }).formData(); } catch { throw new Problem(400, "Invalid request"); }

  const sender = text(form.get("from"), LIMITS.sender, { required: true });
  const message = text(form.get("message"), LIMITS.message, { lines: true });
  const kind = pick(form.get("kind"), KINDS);
  const wrap = pick(form.get("wrap"), WRAPS);
  const ribbon = pick(form.get("ribbon"), RIBBONS);
  const paper = pick(form.get("paper"), PAPERS);
  let photo = null;
  let type_ = null;
  const file = form.get("photo");
  if (file && typeof file !== "string" && file.size) {
    if (file.size > LIMITS.photo) throw new Problem(413, "Photo is too large");
    photo = new Uint8Array(await file.arrayBuffer());
    type_ = photoType(photo);
  }
  if (!message && !photo) throw new Problem(400, "Add a message or a photo");
  await slowDown(request, env, "gift", LIMITS.giftsPerHour);
  await slowDown(request, env, "gift", LIMITS.allGiftsPerHour, false);

  // The count is checked inside the insert, so two people at once cannot pass the limit.
  const id = randomId(16);
  const undo = randomId(24); // lets the sender take the gift back for a day
  const done = await env.DB.prepare("INSERT INTO gifts (id, tree_id, sender, message, kind, wrap, ribbon, paper, undo_hash, photo, photo_type, created_at) SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM gifts WHERE tree_id = ?) < ?")
    .bind(id, treeId, sender, message, kind, wrap, ribbon, paper, await hash(undo), photo, type_, Date.now(), treeId, LIMITS.gifts).run();
  if (!done.meta.changes) throw new Problem(409, "This tree is full");
  return json({ id, undo }, 201);
}

async function findGift(env, id) {
  const gift = await env.DB.prepare("SELECT gifts.id, gifts.tree_id, gifts.undo_hash, gifts.created_at, gifts.shared, gifts.photo_type, trees.key_hash, trees.open_at FROM gifts JOIN trees ON trees.id = gifts.tree_id WHERE gifts.id = ?").bind(id).first();
  if (!gift) throw new Problem(404, "Gift not found");
  return gift;
}
async function shareGift(request, env, id) {
  const gift = await findGift(env, id);
  await ownerOnly(request, env, gift);
  if (Date.now() < gift.open_at) throw new Problem(403, "Not open yet");
  const { shared } = await readJson(request);
  await env.DB.prepare("UPDATE gifts SET shared = ? WHERE id = ?").bind(shared === true ? 1 : 0, id).run();
  return json({ ok: true });
}
async function removeGift(request, env, id) {
  const gift = await findGift(env, id);
  const undo = request.headers.get("Authorization")?.match(/^Undo ([A-Za-z0-9]{24})$/)?.[1];
  if (undo) {
    if (!gift.undo_hash || (await hash(undo)) !== gift.undo_hash) throw new Problem(403, "This is not your gift");
    if (Date.now() > gift.created_at + DAY || Date.now() >= gift.open_at) throw new Problem(410, "Too late to take it back");
  } else await ownerOnly(request, env, gift);
  await env.DB.prepare("DELETE FROM gifts WHERE id = ?").bind(id).run();
  return json({ ok: true });
}
async function showPhoto(request, env, id) {
  const gift = await findGift(env, id);
  const allowed = Date.now() >= gift.open_at && (gift.shared || (await isOwner(request, env, gift)));
  if (!allowed) throw new Problem(403, "Not open yet");
  if (!gift.photo_type) throw new Problem(404, "No photo");
  const { photo } = await env.DB.prepare("SELECT photo FROM gifts WHERE id = ?").bind(id).first();
  return new Response(new Uint8Array(photo), { headers: { ...HEADERS, "Content-Type": gift.photo_type } });
}

const ROUTES = [
  ["POST", /^\/api\/trees$/, createTree],
  ["GET", /^\/api\/trees\/(\w{10})$/, showTree],
  ["PATCH", /^\/api\/trees\/(\w{10})$/, changeTree],
  ["DELETE", /^\/api\/trees\/(\w{10})$/, removeTree],
  ["POST", /^\/api\/trees\/(\w{10})\/gifts$/, addGift],
  ["POST", /^\/api\/trees\/(\w{10})\/open$/, openWithCode],
  ["POST", /^\/api\/trees\/(\w{10})\/code$/, newCode],
  ["PATCH", /^\/api\/gifts\/(\w{16})$/, shareGift],
  ["DELETE", /^\/api\/gifts\/(\w{16})$/, removeGift],
  ["GET", /^\/api\/gifts\/(\w{16})\/photo$/, showPhoto],
];

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: HEADERS });
    const { pathname } = new URL(request.url);
    try {
      for (const [method, pattern, run] of ROUTES) {
        const match = request.method === method && pathname.match(pattern);
        if (match) return await run(request, env, match[1]);
      }
      throw new Problem(404, "Not found");
    } catch (error) {
      if (error instanceof Problem) return json({ error: error.message }, error.status);
      console.error(error);
      return json({ error: "Something went wrong" }, 500);
    }
  },
};
