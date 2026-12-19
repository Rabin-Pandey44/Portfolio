// Run with the dev server up: node test.mjs http://127.0.0.1:8787
import assert from "node:assert/strict";
const base = process.argv[2];
const look = { scene: "winter", tree: "pine", color: "green", lights: "warm", topper: "star", friend: "dog" };
const call = async (method, path, { key, body } = {}) => {
  const headers = key ? { Authorization: `Bearer ${key}` } : {};
  if (body && !(body instanceof FormData)) { headers["Content-Type"] = "application/json"; body = JSON.stringify(body); }
  const response = await fetch(base + path, { method, headers, body });
  const type = response.headers.get("content-type") || "";
  return { status: response.status, type, data: type.includes("json") ? await response.json() : new Uint8Array(await response.arrayBuffer()) };
};
const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const gift = (fields = {}, photo) => {
  const form = new FormData();
  Object.entries({ from: "Asha", message: "Hi <b>there</b>\nline two", kind: "box", wrap: "blue", ...fields }).forEach(([k, v]) => form.set(k, v));
  if (photo) form.set("photo", new Blob([photo]), "p.jpg");
  return form;
};

const openAt = Date.now() + 4000;
let r = await call("POST", "/api/trees", { body: { name: "Rabin", greeting: "Hello", look, openAt } });
assert.equal(r.status, 201);
const { id, key } = r.data;
assert.match(id, /^\w{10}$/); assert.match(key, /^\w{24}$/);

// Bad input
for (const bad of [{ name: "" }, { name: "x".repeat(41) }, { look: { ...look, scene: "nope" } }, { look: null }, { openAt: "soon" }, { openAt: Date.now() + 9e11 }, { name: { a: 1 } }]) {
  assert.equal((await call("POST", "/api/trees", { body: { name: "A", greeting: "", look, openAt, ...bad } })).status, 400, JSON.stringify(bad));
}
assert.equal((await call("POST", `/api/trees/${id}/gifts`, { body: gift({ message: "" }) })).status, 400);
assert.equal((await call("POST", `/api/trees/${id}/gifts`, { body: gift({ from: " " }) })).status, 400);
assert.equal((await call("POST", `/api/trees/${id}/gifts`, { body: gift({ kind: "bomb" }) })).status, 400);
assert.equal((await call("POST", `/api/trees/${id}/gifts`, { body: gift({}, new TextEncoder().encode("<svg onload=alert(1)>")) })).status, 400);
assert.equal((await call("POST", `/api/trees/${id}/gifts`, { body: gift({}, new Uint8Array(460_000)) })).status, 413);
assert.equal((await call("POST", `/api/trees/${id}/gifts`, { body: gift({}, new Uint8Array(900_000)) })).status, 413);
assert.equal((await call("POST", "/api/trees/aaaaaaaaaa/gifts", { body: gift() })).status, 404);

// Sealed
assert.equal((await call("POST", `/api/trees/${id}/gifts`, { body: gift({}, jpeg) })).status, 201);
assert.equal((await call("POST", `/api/trees/${id}/gifts`, { body: gift({ from: "Bina", kind: "paw" }) })).status, 201);
r = await call("GET", `/api/trees/${id}`);
assert.equal(r.data.owner, false);
assert.deepEqual(r.data.gifts, [{ kind: "box", wrap: "blue" }, { kind: "paw", wrap: "blue" }]);
assert.ok(!JSON.stringify(r.data).includes("key"));
r = await call("GET", `/api/trees/${id}`, { key });
assert.equal(r.data.owner, true); assert.equal(r.data.opened, false);
assert.equal(r.data.gifts[0].from, "Asha"); assert.equal(r.data.gifts[0].message, undefined); assert.equal(r.data.gifts[0].photo, undefined);
const [first, second] = r.data.gifts.map((g) => g.id);
assert.equal((await call("GET", `/api/gifts/${first}/photo`, { key })).status, 403);
assert.equal((await call("PATCH", `/api/gifts/${first}`, { key, body: { shared: true } })).status, 403);
const wrong = key.split("").reverse().join("");
for (const k of [undefined, wrong]) {
  assert.equal((await call("PATCH", `/api/trees/${id}`, { key: k, body: { name: "Hacked", greeting: "", look } })).status, 403);
  assert.equal((await call("DELETE", `/api/trees/${id}`, { key: k })).status, 403);
  assert.equal((await call("DELETE", `/api/gifts/${first}`, { key: k })).status, 403);
}
// The opening day cannot be moved
assert.equal((await call("PATCH", `/api/trees/${id}`, { key, body: { name: "Rabin P", greeting: "New", look: { ...look, scene: "candy" }, openAt: 1 } })).status, 200);
r = await call("GET", `/api/trees/${id}`, { key });
assert.equal(r.data.openAt, openAt); assert.equal(r.data.name, "Rabin P"); assert.equal(r.data.look.scene, "candy"); assert.equal(r.data.opened, false);

// Opened
while (Date.now() < openAt + 50) await new Promise((done) => setTimeout(done, 100));
r = await call("GET", `/api/trees/${id}`);
assert.equal(r.data.opened, true); assert.deepEqual(r.data.gifts[0], { kind: "box", wrap: "blue" });
assert.equal((await call("GET", `/api/gifts/${first}/photo`)).status, 403);
r = await call("GET", `/api/trees/${id}`, { key });
assert.equal(r.data.gifts[0].message, "Hi <b>there</b>\nline two"); assert.equal(r.data.gifts[0].photo, true); assert.equal(r.data.gifts[1].photo, false);
r = await call("GET", `/api/gifts/${first}/photo`, { key });
assert.equal(r.status, 200); assert.equal(r.type, "image/jpeg"); assert.deepEqual([...r.data], [...jpeg]);
assert.equal((await call("PATCH", `/api/gifts/${first}`, { key, body: { shared: true } })).status, 200);
r = await call("GET", `/api/trees/${id}`);
assert.equal(r.data.gifts[0].from, "Asha"); assert.deepEqual(r.data.gifts[1], { kind: "paw", wrap: "blue" });
assert.equal((await call("GET", `/api/gifts/${first}/photo`)).status, 200);
assert.equal((await call("PATCH", `/api/gifts/${first}`, { key, body: { shared: false } })).status, 200);
assert.equal((await call("GET", `/api/gifts/${first}/photo`)).status, 403);

// Another owner's key does not work here
const other = (await call("POST", "/api/trees", { body: { name: "B", greeting: "", look, openAt: Date.now() } })).data;
assert.equal((await call("DELETE", `/api/gifts/${second}`, { key: other.key })).status, 403);
assert.equal((await call("DELETE", `/api/gifts/${second}`, { key })).status, 200);
assert.equal((await call("DELETE", `/api/trees/${id}`, { key })).status, 200);
assert.equal((await call("GET", `/api/trees/${id}`)).status, 404);
assert.equal((await call("GET", `/api/gifts/${first}/photo`, { key })).status, 404);
assert.equal((await call("DELETE", `/api/trees/${other.id}`, { key: other.key })).status, 200);

// Limit: 30 trees an hour from one address
let last; for (let i = 0; i < 32; i += 1) last = await call("POST", "/api/trees", { body: { name: "L", greeting: "", look, openAt: 0 } });
assert.equal(last.status, 429);
console.log("server: all checks passed");
