import { createWorld } from "./world.js?v=f7ddf408";

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => document.querySelectorAll(selector);
// The real website is only files, so it talks to the tree server at this address. Anywhere else the server is on the same site.
const REAL_SITE = "rabinpande.com.np";
const API = window.location.hostname === REAL_SITE ? document.querySelector('meta[name="tree-api"]').content.replace(/\/$/, "") : "";
const stage = $("#stage");
const view = $("#view");
const studio = $("#studio");
const giftForm = $("#gift-form");
const DAY = 86_400_000;

const isNepali = () => document.documentElement.lang === "ne";
const t = (text, values = {}) => ((isNepali() && window.NEPALI?.[text]) || text).replace(/\{(\w+)\}/g, (_, key) => values[key] ?? "");
const dateText = (time) => new Intl.DateTimeFormat(isNepali() ? "ne-NP" : "en-GB", { day: "numeric", month: "long", year: "numeric" }).format(time);

/* ---------- Talking to the server ---------- */

async function api(method, path, { key, undo, body, blob } = {}) {
  const headers = {};
  if (undo) headers.Authorization = `Undo ${undo}`;
  if (key) headers.Authorization = `Bearer ${key}`;
  if (body && !(body instanceof FormData)) { headers["Content-Type"] = "application/json"; body = JSON.stringify(body); }
  const response = await fetch(`${API}/api${path}`, { method, headers, body });
  if (response.ok) return blob ? response.blob() : response.json();
  const error = new Error("Request failed");
  error.status = response.status;
  throw error;
}
function problem(error) {
  if (error.status === 429) return "Too many at once. Please try again in an hour.";
  if (error.status === 409) return "This tree is full. It already has 300 gifts.";
  if (error.status === 413) return "This photo is too large. Please try a smaller one.";
  if (!error.status || error.status >= 500) return "The tree server is resting right now. Nothing is lost here: please try again later.";
  return "That did not work. Please try again.";
}

/* ---------- Trees made on this device: their secret keys stay in this browser ---------- */

function readTrees() {
  try {
    const list = JSON.parse(localStorage.getItem("trees") || "[]");
    return Array.isArray(list) ? list.filter((tree) => /^\w{10}$/.test(tree?.id) && /^\w{24}$/.test(tree?.key)) : [];
  } catch { return []; }
}
let myTrees = readTrees();
let storageBlocked = false;
function saveTrees() {
  try { localStorage.setItem("trees", JSON.stringify(myTrees)); } catch { storageBlocked = true; }
}
function remember(id, key, name, code) {
  const before = myTrees.find((tree) => tree.id === id);
  myTrees = [...myTrees.filter((tree) => tree.id !== id), { id, key, name, code: code || before?.code }];
  saveTrees();
}
const myCode = () => myTrees.find((item) => item.id === treeId)?.code;

// Small lists kept on this device: gifts already unwrapped, and gifts sent that can still be taken back
const keep = {
  read(name) { try { const list = JSON.parse(localStorage.getItem(name) || "[]"); return Array.isArray(list) ? list : []; } catch { return []; } },
  write(name, list) { try { localStorage.setItem(name, JSON.stringify(list.slice(-500))); } catch { /* storage blocked */ } },
};
let unwrapped = new Set(keep.read("unwrapped"));
let sentGifts = keep.read("sent-gifts").filter((gift) => /^\w{16}$/.test(gift?.id) && /^\w{24}$/.test(gift?.undo) && gift.at > Date.now() - DAY);

const params = new URLSearchParams(window.location.search);
const treeId = /^\w{10}$/.test(params.get("t") || "") ? params.get("t") : null;
// An owner link carries the key after "#", which browsers never send to a server.
const linkKey = window.location.hash.match(/^#key=(\w{24})$/)?.[1];
if (linkKey) window.history.replaceState(null, "", window.location.pathname + window.location.search);
let key = linkKey || myTrees.find((tree) => tree.id === treeId)?.key || null;
// Temporary tunnel addresses change, so links always use the real website when the page is opened through one.
const friendLink = () => new URL(`?t=${treeId}`, window.location.hostname.endsWith(".trycloudflare.com") ? `https://${REAL_SITE}/fundraise/` : window.location.href.split(/[?#]/)[0]).href;

/* ---------- What is on screen ---------- */

const DEFAULT_LOOK = { scene: "winter", tree: "pine", color: "green", lights: "warm", topper: "star", friend: "dog", baubles: "glass" };
const SAMPLE = [["box", "blue", "gold", "dots"], ["heart", "red", "white", "plain"], ["tall", "pink", "white", "plain"], ["star", "gold", "red", "shiny"], ["flower", "pink", "gold", "plain"], ["round", "plum", "gold", "stripes"], ["paw", "blue", "gold", "plain"], ["kite", "pink", "blue", "plain"], ["box", "red", "white", "stripes"]].map(([kind, wrap, ribbon, paper]) => ({ kind, wrap, ribbon, paper }));
let mode = "home"; // home, make, loading, missing, offline, guest, owner, give, sent
let tree = null;
let clockGap = 0; // server time minus this device's time
let world = null;

const readLook = () => Object.fromEntries(Object.keys(DEFAULT_LOOK).map((name) => [name, studio.elements[name].value]));
function setMood() {
  const look = mode === "make" ? readLook() : tree?.look || DEFAULT_LOOK;
  stage.dataset.scene = look.scene;
  view.dataset.night = String(look.scene === "midnight" || document.documentElement.dataset.theme === "dark");
  world?.setLook(look);
}

function titles() {
  const name = tree?.name || "";
  const count = tree?.gifts.length || 0;
  const gifts = count === 0 ? t("No gifts yet") : count === 1 ? t("1 gift so far") : t("{n} gifts so far", { n: count });
  const left = tree ? tree.openAt - Date.now() - clockGap : 0;
  const when = !tree ? "" : tree.opened ? t("The tree is open!") : `${t("Opens on {date}", { date: dateText(tree.openAt) })} · ${left > DAY ? t("{n} days to go", { n: Math.ceil(left / DAY) }) : t("less than a day to go")}`;
  const own = [t("{name}’s tree", { name }), tree?.greeting || "", `${gifts} · ${when}`];
  return {
    home: [t("Fill a tree with love."), t("Make it yours, send the link, and unwrap messages and photos from your friends."), ""],
    make: ["", "", ""],
    loading: [t("Finding the tree…"), "", ""],
    missing: [t("This tree is not here."), t("The link may be wrong, or its owner removed it."), ""],
    offline: [t("The trees are resting."), t("We can’t reach them right now. Your gifts are safe. Please try again later."), ""],
    guest: own, owner: own,
    give: own,
    sent: [t("Your gift is on the tree!"), tree?.opened ? t("{name} can open it now.", { name }) : t("{name} can open it on {date}.", { name, date: tree ? dateText(tree.openAt) : "" }), ""],
  }[mode];
}

function render() {
  const [title, text, info] = titles();
  $("#stage-title").textContent = title;
  $("#stage-text").textContent = text;
  $("#stage-info").textContent = info;
  $("#stage-info").hidden = !info;
  stage.dataset.mode = mode;
  studio.hidden = mode !== "make";
  giftForm.hidden = mode !== "give";
  $$("[data-for]").forEach((item) => { item.hidden = !item.dataset.for.split(" ").includes(mode); });
  $$(".tree-name").forEach((item) => { item.textContent = tree?.name || ""; });
  const editing = Boolean(tree);
  $("#studio-title").textContent = t(editing ? "Change your tree" : "Make your tree");
  $("#studio-submit").textContent = t(editing ? "Save my tree" : "Create my tree");
  $("#opening").hidden = editing;
  $("#opening").disabled = editing;
  $("#promise").textContent = tree?.opened
    ? t("{name} can read this right away, and may choose to share it with others.", { name: tree.name })
    : t("Your gift stays closed until the tree opens. Then {name} can read it, and may choose to share it with others.", { name: tree?.name || "" });
  const left = waitingGifts().length;
  $("#open-all").hidden = !(mode === "owner" && left);
  $("#open-all span").textContent = left === 1 ? t("Open 1 gift") : t("Open {n} gifts", { n: left });
  if (mode === "sent") {
    $("#tell-owner span").textContent = t("Tell {name}", { name: tree.name });
    $("#tell-owner").href = `https://wa.me/?text=${encodeURIComponent(`${t("I left a gift on your tree!")} ${friendLink()}`)}`;
  }
  renderShelf();
  renderSent();
  renderMine();
  setMood();
}

function renderMine() {
  const box = $("#mine");
  box.hidden = mode !== "home" || !myTrees.length;
  $("#mine-list").replaceChildren(...myTrees.map((item) => {
    const link = document.createElement("a");
    link.className = "button button-outline";
    link.href = `?t=${item.id}`;
    link.textContent = t("{name}’s tree", { name: item.name });
    return link;
  }));
}

// Gifts you left on this tree from this device
function renderSent() {
  const list = tree && !tree.opened && ["guest", "sent"].includes(mode) ? sentGifts.filter((gift) => gift.tree === treeId && gift.at > Date.now() - DAY) : [];
  $("#sent-gifts").hidden = !list.length;
  $("#sent-list").replaceChildren(...list.map((gift) => {
    const item = document.createElement("li");
    item.append(icon(iconFor[gift.kind]), t("From {name}", { name: gift.from }));
    const button = document.createElement("button");
    button.type = "button";
    button.className = "plain danger";
    button.textContent = t("Take it back");
    button.addEventListener("click", async () => {
      if (!window.confirm(t("Take this gift back? Its message and photo will be deleted."))) return;
      button.disabled = true;
      try { await api("DELETE", `/gifts/${gift.id}`, { undo: gift.undo }); } catch (error) {
        if (error.status !== 404) {
          button.disabled = false;
          $("#sent-status").textContent = t(error.status === 410 ? "It is too late to take this gift back." : problem(error));
          return;
        }
      }
      sentGifts = sentGifts.filter((other) => other.id !== gift.id);
      keep.write("sent-gifts", sentGifts);
      await load();
    });
    item.append(button);
    return item;
  }));
}

const iconFor = { tall: "tall", round: "round", box: "gift", heart: "heart", star: "star", flower: "flower", paw: "paw", kite: "kite" };
function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "icon");
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
  use.setAttribute("href", `#i-${name}`);
  svg.append(use);
  return svg;
}
const canOpen = (gift) => gift?.message !== undefined;
const waitingGifts = () => (tree?.owner ? tree.gifts.filter((gift) => canOpen(gift) && !unwrapped.has(gift.id)) : []);

function renderShelf() {
  const shelf = $("#shelf");
  const list = !tree ? [] : tree.owner ? tree.gifts : tree.gifts.filter(canOpen);
  shelf.hidden = !(mode === "owner" || (mode === "guest" && list.length));
  if (shelf.hidden) return;
  $("#shelf-title").textContent = tree.owner ? t("Your gifts") : t("Gifts {name} shared", { name: tree.name });
  $("#shelf-text").textContent = !tree.owner ? "" : !list.length ? t("Nothing here yet. Share your link and the first gift will land on the tree.") : tree.opened ? t("Open them one by one. Only you can see them, until you share one.") : t("You can see who they are from. The messages and photos open on {date}.", { date: dateText(tree.openAt) });
  $("#shelf-list").replaceChildren(...list.map((gift) => {
    const item = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.className = "present";
    button.dataset.wrap = gift.wrap;
    const from = document.createElement("b");
    from.textContent = t("From {name}", { name: gift.from });
    const hint = document.createElement("small");
    hint.textContent = canOpen(gift) ? t(gift.shared && tree.owner ? "Shared with everyone" : tree.owner && unwrapped.has(gift.id) ? "Look again" : "Tap to open") : t("Still closed");
    button.append(icon(iconFor[gift.kind]), from, hint);
    button.disabled = !canOpen(gift);
    button.addEventListener("click", () => openGift(tree.gifts.indexOf(gift)));
    item.append(button);
    if (tree.owner) {
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "remove";
      remove.textContent = t("Remove");
      remove.setAttribute("aria-label", t("Remove the gift from {name}", { name: gift.from }));
      remove.addEventListener("click", () => removeGift(gift));
      item.append(remove);
    }
    return item;
  }));
}

function go(next) {
  mode = next;
  render();
  window.scrollTo({ top: 0 });
  const heading = { make: "#studio-title", give: "#gift-title", sent: "#stage-title", owner: "#stage-title", guest: "#stage-title", home: "#stage-title" }[next];
  if (heading) $(heading).focus({ preventScroll: true });
}

/* ---------- Loading a tree ---------- */

async function load({ quiet = false } = {}) {
  try {
    const next = await api("GET", `/trees/${treeId}`, { key });
    clockGap = next.now - Date.now();
    // Nothing new: keep the old objects, because the buttons on the page point at them.
    if (quiet && tree && JSON.stringify({ ...tree, now: 0 }) === JSON.stringify({ ...next, now: 0 })) return;
    const justOpened = tree && !tree.opened && next.opened;
    tree = next;
    if (tree.owner) remember(tree.id, key, tree.name);
    else key = null;
    if (!quiet) mode = tree.owner ? "owner" : "guest";
    if (mode !== "give" && mode !== "make") world?.setGifts(tree.gifts);
    render();
    if (justOpened) world?.celebrate();
  } catch (error) {
    if (quiet) return;
    mode = error.status === 404 ? "missing" : "offline";
    render();
  }
}
// Keeps an open page up to date: new gifts arrive and the tree opens by itself.
let nextCheck = 0;
setInterval(() => {
  if (!tree || document.hidden || !["owner", "guest"].includes(mode) || document.querySelector("dialog[open]")) return;
  const now = Date.now();
  const due = !tree.opened && tree.openAt <= now + clockGap;
  if (now < nextCheck && !due) return;
  nextCheck = now + 30_000;
  load({ quiet: true });
}, 2000);

/* ---------- Making a tree ---------- */

studio.addEventListener("change", (event) => {
  if (event.target.name in DEFAULT_LOOK) setMood();
  if (event.target.name === "opens") showDay();
});
function showDay() {
  const custom = studio.elements.opens.value === "day";
  $("#day-row").hidden = !custom;
  $("#open-day").required = custom;
}
const localDay = (time) => { const d = new Date(time); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
$("#open-day").min = localDay(Date.now() + DAY);
$("#open-day").max = localDay(Date.now() + 365 * DAY);

// Next time this day comes round, at midnight where the owner is
function nextDay(month, day) {
  const now = new Date();
  const date = new Date(now.getFullYear(), month - 1, day);
  if (date <= now) date.setFullYear(date.getFullYear() + 1);
  return date.getTime();
}
function openingTime() {
  const choice = studio.elements.opens.value;
  if (choice === "christmas") return nextDay(12, 25);
  if (choice === "newyear") return nextDay(1, 1);
  if (choice === "day") { const [y, m, d] = $("#open-day").value.split("-").map(Number); return new Date(y, m - 1, d).getTime(); }
  return Date.now();
}
function fillStudio() {
  Object.entries(tree?.look || DEFAULT_LOOK).forEach(([name, value]) => { studio.elements[name].value = value; });
  $("#tree-name").value = tree?.name || "";
  $("#tree-greeting").value = tree?.greeting || "";
  $("#studio-status").textContent = "";
}
$("#surprise").addEventListener("click", () => {
  Object.keys(DEFAULT_LOOK).filter((name) => name !== "friend").forEach((name) => {
    const options = [...studio.elements[name]].filter((option) => !["off", "none"].includes(option.value) && !option.checked);
    options[Math.floor(Math.random() * options.length)].checked = true;
  });
  setMood();
  world?.celebrate();
});
$$("[data-make]").forEach((button) => button.addEventListener("click", () => {
  if (tree && !tree.owner) { window.location.href = "./?make"; return; }
  if (!tree && treeId) { window.location.href = "./?make"; return; }
  fillStudio();
  go("make");
}));
$("#studio-back").addEventListener("click", () => { go(tree ? "owner" : "home"); });

async function whileBusy(form, status, work) {
  const button = form.querySelector("[type=submit]");
  if (button.disabled) return;
  button.disabled = true;
  status.textContent = t("One moment…");
  try { await work(); status.textContent = ""; } catch (error) {
    status.textContent = t(error.say || problem(error));
    if (error.words) window.offerWhatsApp(status, error.words);
  }
  button.disabled = false;
}
studio.addEventListener("submit", (event) => {
  event.preventDefault();
  whileBusy(studio, $("#studio-status"), async () => {
    const body = { name: $("#tree-name").value, greeting: $("#tree-greeting").value, look: readLook() };
    if (tree) {
      await api("PATCH", `/trees/${treeId}`, { key, body });
      await load();
      go("owner");
      return;
    }
    const made = await api("POST", "/trees", { body: { ...body, openAt: openingTime() } });
    remember(made.id, made.key, body.name.trim(), made.code);
    // If this browser refuses to store anything, carry the key in the address so the owner can save it.
    window.location.href = `./?t=${made.id}&new${storageBlocked ? `#key=${made.key}` : ""}`;
  });
});

/* ---------- Leaving a gift ---------- */

const chosenGift = () => Object.fromEntries(["kind", "wrap", "ribbon", "paper"].map((name) => [name, giftForm.elements[name].value]));
let photo = null;
function wrapStep() {
  $("#wrap-step").hidden = false;
  $("#message-step").hidden = true;
  $("#patterns").hidden = !["box", "tall", "round"].includes(chosenGift().kind);
  world?.wrap(chosenGift());
}
function messageStep() {
  $("#wrap-step").hidden = true;
  $("#message-step").hidden = false;
  world?.wrap(null);
  world?.setGifts(tree.gifts);
  world?.drop(chosenGift());
  window.scrollTo({ top: 0 });
  $("#message-title").focus({ preventScroll: true });
}
giftForm.addEventListener("change", (event) => { if (["kind", "wrap", "ribbon", "paper"].includes(event.target.name)) wrapStep(); });
$$("[data-give]").forEach((button) => button.addEventListener("click", () => { go("give"); wrapStep(); }));
$("#to-message").addEventListener("click", messageStep);
$("#to-wrapping").addEventListener("click", () => { wrapStep(); window.scrollTo({ top: 0 }); $("#gift-title").focus({ preventScroll: true }); });
$("[data-gift-back]").addEventListener("click", () => { world?.wrap(null); world?.setGifts(tree.gifts); go("guest"); });

// Makes the photo small enough to send. Redrawing it also drops hidden details such as where it was taken.
async function shrink(file) {
  let picture;
  try { picture = await createImageBitmap(file, { imageOrientation: "from-image" }); } catch {
    throw Object.assign(new Error("Unreadable photo"), { say: "This photo can’t be read. Please try a JPG or PNG." });
  }
  const paper = document.createElement("canvas");
  for (const [size, quality] of [[1280, 0.82], [1280, 0.65], [960, 0.65], [720, 0.55]]) {
    const scale = Math.min(1, size / Math.max(picture.width, picture.height));
    paper.width = Math.max(1, Math.round(picture.width * scale));
    paper.height = Math.max(1, Math.round(picture.height * scale));
    const ink = paper.getContext("2d");
    ink.fillStyle = "#fff";
    ink.fillRect(0, 0, paper.width, paper.height);
    ink.drawImage(picture, 0, 0, paper.width, paper.height);
    const blob = await new Promise((done) => { paper.toBlob(done, "image/jpeg", quality); });
    if (blob && blob.size < 430_000) return blob;
  }
  throw Object.assign(new Error("Photo too large"), { status: 413 });
}
function showPhoto() {
  const preview = $("#photo-preview");
  if (preview.src) URL.revokeObjectURL(preview.src);
  if (photo) preview.src = URL.createObjectURL(photo); else preview.removeAttribute("src");
  $("#photo-box").hidden = !photo;
}
let photoTurn = 0;
$("#gift-photo").addEventListener("change", async (event) => {
  const [file] = event.target.files;
  const turn = photoTurn += 1;
  $("#gift-status").textContent = "";
  if (!file) return;
  try {
    const small = await shrink(file);
    if (turn !== photoTurn) return; // another photo was picked meanwhile
    photo = small;
  } catch (error) {
    if (turn !== photoTurn) return;
    photo = null;
    $("#gift-status").textContent = t(error.say || problem(error));
  }
  event.target.value = "";
  showPhoto();
});
$("#photo-remove").addEventListener("click", () => { photoTurn += 1; photo = null; showPhoto(); $("#gift-photo").focus(); });

giftForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if ($("#message-step").hidden) { messageStep(); return; }
  if (!giftForm.reportValidity()) return;
  whileBusy(giftForm, $("#gift-status"), async () => {
    const message = $("#gift-message").value.trim();
    if (!message && !photo) throw Object.assign(new Error("Empty gift"), { say: "Write a message or add a photo first." });
    const body = new FormData();
    body.set("from", $("#gift-from").value);
    body.set("message", message);
    Object.entries(chosenGift()).forEach(([name, value]) => body.set(name, value));
    if (photo) body.set("photo", photo, "photo.jpg");
    const { id, undo } = await api("POST", `/trees/${treeId}/gifts`, { body });
    sentGifts.push({ tree: treeId, id, undo, at: Date.now(), kind: chosenGift().kind, from: $("#gift-from").value.trim() });
    keep.write("sent-gifts", sentGifts);
    tree.gifts.push(chosenGift());
    $("#gift-message").value = "";
    photo = null;
    showPhoto();
    go("sent");
    world?.celebrate(tree.gifts.length - 1);
    chime();
  });
});

/* ---------- Opening and sharing gifts ---------- */

const giftBox = $("#gift-box");
let opened = null;
function openGift(index) {
  const gift = tree?.gifts[index];
  if (!canOpen(gift) || !["owner", "guest"].includes(mode)) return;
  if (opened?.url) URL.revokeObjectURL(opened.url);
  opened = { gift, index, photo: null };
  giftBox.dataset.wrap = gift.wrap;
  giftBox.dataset.ribbon = gift.ribbon;
  giftBox.dataset.paper = gift.paper;
  $("#gift-sender").textContent = t("From {name}", { name: gift.from });
  $("#gift-picture").hidden = true;
  $("#gift-picture").removeAttribute("src");
  $("#box-status").textContent = "";
  $("#owner-share").hidden = !tree.owner;
  $("#show-everyone").checked = gift.shared;
  const wrapped = tree.owner && !unwrapped.has(gift.id);
  $("#wrapped").hidden = !wrapped;
  $("#unwrap").classList.remove("is-open");
  $("#unwrapped").hidden = wrapped;
  $(".gift-end").hidden = true;
  if (!giftBox.open) giftBox.showModal();
  if (wrapped) $("#unwrap").focus(); else showInside();
}
async function showInside() {
  const mine = opened;
  const { gift, index } = mine;
  $("#wrapped").hidden = true;
  $("#unwrapped").hidden = false;
  $("#gift-text").textContent = gift.message;
  $("#gift-text").hidden = !gift.message;
  const left = waitingGifts().length;
  $(".gift-end").hidden = !left;
  $("#gift-count").textContent = left === 1 ? t("1 more to open") : t("{n} more to open", { n: left });
  world?.celebrate(index);
  if (!gift.photo) return;
  $("#box-status").textContent = t("Opening the photo…");
  try {
    const blob = await api("GET", `/gifts/${gift.id}/photo`, { key, blob: true });
    if (opened !== mine) return;
    mine.photo = blob;
    mine.url = URL.createObjectURL(blob);
    $("#gift-picture").src = mine.url;
    $("#gift-picture").alt = t("Photo from {name}", { name: gift.from });
    $("#gift-picture").hidden = false;
    $("#box-status").textContent = "";
  } catch (error) { if (opened === mine) $("#box-status").textContent = t(problem(error)); }
}
$("#unwrap").addEventListener("click", () => {
  const mine = opened;
  if (!mine || $("#unwrap").classList.contains("is-open")) return;
  $("#unwrap").classList.add("is-open");
  unwrapped.add(mine.gift.id);
  keep.write("unwrapped", [...unwrapped]);
  chime();
  setTimeout(() => { if (opened === mine) { showInside(); $("#save-card").focus(); } }, calm ? 0 : 750);
});
const openNext = () => { const [next] = waitingGifts(); if (next) openGift(tree.gifts.indexOf(next)); };
$("#next-gift").addEventListener("click", openNext);
$("#open-all").addEventListener("click", openNext);
giftBox.addEventListener("close", () => {
  if (opened?.url) URL.revokeObjectURL(opened.url);
  $("#gift-picture").removeAttribute("src");
  opened = null;
  render();
});
$("#show-everyone").addEventListener("change", async (event) => {
  const { gift } = opened;
  const shared = event.target.checked;
  try {
    await api("PATCH", `/gifts/${gift.id}`, { key, body: { shared } });
    gift.shared = shared;
    if (opened?.gift === gift) $("#box-status").textContent = t(shared ? "Everyone with your tree link can now see this gift." : "Only you can see this gift now.");
  } catch (error) {
    event.target.checked = !shared;
    $("#box-status").textContent = t(problem(error));
  }
});
async function removeGift(gift) {
  if (!window.confirm(t("Remove the gift from {name}? This can’t be undone.", { name: gift.from }))) return;
  try { await api("DELETE", `/gifts/${gift.id}`, { key }); await load(); } catch (error) { $("#shelf-text").textContent = t(problem(error)); }
}

// Splits text into lines that fit, breaking very long words
function wrapText(ink, text, width) {
  const lines = [];
  text.split("\n").forEach((paragraph) => {
    let line = "";
    paragraph.split(" ").forEach((word) => {
      const longer = line ? `${line} ${word}` : word;
      if (ink.measureText(longer).width <= width) { line = longer; return; }
      if (line) lines.push(line);
      line = "";
      for (const letter of new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(word)) {
        if (ink.measureText(line + letter.segment).width > width) { lines.push(line); line = ""; }
        line += letter.segment;
      }
    });
    lines.push(line);
  });
  return lines;
}
// A 1080 × 1350 card that fits Instagram and WhatsApp
async function makeCard({ gift, photo: blob }) {
  const paper = document.createElement("canvas");
  paper.width = 1080; paper.height = 1350;
  const ink = paper.getContext("2d");
  const family = 'Arial, "Anek Devanagari", sans-serif';
  const color = { blue: "#2848df", red: "#b5301a", gold: "#ffcb44", green: "#1f6549", pink: "#f2a3bd", white: "#e9e2cf", plum: "#6d3a7c" }[gift.wrap];
  const text = ["gold", "pink", "white"].includes(gift.wrap) ? "#191917" : "#fff";
  ink.fillStyle = color;
  ink.fillRect(0, 0, 1080, 1350);
  ink.fillStyle = "#faf7ed";
  ink.beginPath(); ink.roundRect(60, 170, 960, 1050, 44); ink.fill();
  ink.fillStyle = text;
  ink.textBaseline = "middle";
  ink.textAlign = "center";
  const heading = t("A gift for {name}", { name: tree.name });
  let size = 62;
  do { ink.font = `700 ${size}px ${family}`; size -= 2; } while (ink.measureText(heading).width > 940 && size > 24);
  ink.fillText(heading, 540, 92);

  let y = 220;
  const short = gift.message.length < 160;
  const pictureHeight = blob ? (gift.message ? (short ? 620 : 420) : 840) : short ? 520 : 0;
  ink.save();
  ink.beginPath(); ink.roundRect(110, y, 860, pictureHeight, 28); ink.clip();
  if (blob) {
    const picture = await createImageBitmap(blob);
    ink.fillStyle = "#e6e1d3"; ink.fillRect(110, y, 860, pictureHeight);
    const scale = Math.min(860 / picture.width, pictureHeight / picture.height); // whole photo, nothing cut off
    ink.drawImage(picture, 110 + (860 - picture.width * scale) / 2, y + (pictureHeight - picture.height * scale) / 2, picture.width * scale, picture.height * scale);
  } else if (pictureHeight && world) {
    ink.fillStyle = view.dataset.night === "true" ? "#1e2347" : "#e9edff"; ink.fillRect(110, y, 860, pictureHeight);
    world.paintInto(ink, 110, y, 860, pictureHeight);
  }
  ink.restore();
  if (pictureHeight) y += pictureHeight + 36;

  const room = 1100 - y;
  ink.fillStyle = "#191917";
  let lines = [];
  size = 54;
  do { size -= 2; ink.font = `500 ${size}px ${family}`; lines = wrapText(ink, gift.message, 840); } while (lines.length * size * 1.35 > room && size > 16);
  const start = y + (room - (lines.length - 1) * size * 1.35) / 2;
  if (gift.message) lines.forEach((line, i) => ink.fillText(line, 540, start + i * size * 1.35));
  ink.font = `700 42px ${family}`;
  ink.fillText(t("From {name}", { name: gift.from }), 540, 1158, 840);
  ink.fillStyle = text;
  ink.font = `600 32px ${family}`;
  ink.fillText("rabinpande.com.np/fundraise", 540, 1285);
  return new Promise((done) => { paper.toBlob(done, "image/png"); });
}
// Phones open their share menu; computers download the picture
async function givePicture(button, status, name, make, words) {
  if (button.disabled) return;
  button.disabled = true;
  try {
    const blob = await make();
    const file = new File([blob], name, { type: "image/png" });
    if (navigator.canShare?.({ files: [file] }) && window.matchMedia("(pointer: coarse)").matches) {
      await navigator.share({ files: [file], ...(words && { text: words }) });
    } else {
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = file.name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
      status.textContent = t("Picture saved. You can post it anywhere.");
    }
  } catch (error) {
    if (error.name !== "AbortError") status.textContent = t("The picture could not be made. Please try again.");
  }
  button.disabled = false;
}
$("#save-card").addEventListener("click", (event) => { if (opened) givePicture(event.currentTarget, $("#box-status"), "my-gift.png", () => makeCard(opened)); });

// A 1080 × 1920 picture of the tree with its link, for stories and statuses
async function makeStory() {
  const paper = document.createElement("canvas");
  paper.width = 1080; paper.height = 1920;
  const ink = paper.getContext("2d");
  const family = 'Arial, "Anek Devanagari", sans-serif';
  const night = view.dataset.night === "true";
  const sky = { winter: ["#e4e9fb", "#ffffff"], midnight: ["#151720", "#3a4483"], gorkha: ["#bfe0f5", "#f7d9a8"], candy: ["#fbbdd3", "#fff8fb"] }[tree.look.scene];
  const fade = ink.createLinearGradient(0, 0, 0, 1920);
  (night ? { gorkha: ["#141a35", "#6a4058"], candy: ["#241230", "#7c3862"] }[tree.look.scene] || ["#151720", "#3a4483"] : sky).forEach((color, i) => fade.addColorStop(i, color));
  ink.fillStyle = fade;
  ink.fillRect(0, 0, 1080, 1920);
  world?.paintInto(ink, 0, 470, 1080, 1030);
  ink.textAlign = "center";
  ink.textBaseline = "middle";
  ink.fillStyle = night ? "#fff" : "#191917";
  const title = t("{name}’s tree", { name: tree.name });
  let size = 112;
  do { size -= 4; ink.font = `700 ${size}px ${family}`; } while (ink.measureText(title).width > 940 && size > 30);
  ink.fillText(title, 540, 260);
  ink.font = `500 44px ${family}`;
  wrapText(ink, t("Leave me a gift with a message or a photo inside."), 860).forEach((line, i) => ink.fillText(line, 540, 365 + i * 58));
  ink.fillStyle = "#2848df";
  ink.beginPath(); ink.roundRect(90, 1560, 900, 130, 65); ink.fill();
  ink.fillStyle = "#fff";
  ink.font = `700 38px ${family}`;
  ink.fillText(friendLink().replace("https://", ""), 540, 1627, 840);
  return new Promise((done) => { paper.toBlob(done, "image/png"); });
}
$("#share-story").addEventListener("click", (event) => {
  navigator.clipboard?.writeText(friendLink()).catch(() => {});
  givePicture(event.currentTarget, $("#share-status"), "my-tree.png", makeStory, friendLink());
});

/* ---------- Sharing the tree ---------- */

const shareBox = $("#share-box");
function openShare() {
  $("#share-link").value = friendLink();
  const words = tree.owner ? t("I made a tree! Leave me a gift, a message or a photo:") : t("Leave {name} a gift, a message or a photo:", { name: tree.name });
  $("#share-whatsapp").href = `https://wa.me/?text=${encodeURIComponent(`${words} ${friendLink()}`)}`;
  $("#share-more").hidden = !navigator.share;
  $("#owner-box").hidden = !tree.owner;
  showCode();
  shareBox.showModal();
}
$$("[data-share]").forEach((button) => button.addEventListener("click", openShare));
async function copy(button, text, field) {
  const label = button.querySelector("span");
  try { await navigator.clipboard.writeText(text); } catch { field?.select(); return; }
  const before = label.dataset.idle || label.textContent;
  label.dataset.idle = before;
  label.textContent = t("Copied");
  $("#share-status").textContent = t("Copied");
  setTimeout(() => { label.textContent = before; delete label.dataset.idle; $("#share-status").textContent = ""; }, 2000);
}
$("#copy-link").addEventListener("click", (event) => copy(event.currentTarget, friendLink(), $("#share-link")));
const pretty = (code) => `${code.slice(0, 4)}-${code.slice(4)}`;
function showCode() {
  const code = tree.owner && myCode();
  $("#secret-code").textContent = code ? pretty(code) : t("The code is only shown on the phone where the tree was made. You can make a new one here.");
  $("#secret-code").classList.toggle("is-code", Boolean(code));
  $("#copy-code").hidden = !code;
}
$("#copy-code").addEventListener("click", (event) => copy(event.currentTarget, pretty(myCode())));
$("#new-code").addEventListener("click", async () => {
  if (myCode() && !window.confirm(t("Make a new code? The old code will stop working."))) return;
  try {
    const { code } = await api("POST", `/trees/${treeId}/code`, { key });
    remember(treeId, key, tree.name, code);
    showCode();
    $("#share-status").textContent = t("This is your new code. Keep it safe.");
  } catch (error) { $("#share-status").textContent = t(problem(error)); }
});

// Getting back to a tree with its link and code
const codeBox = $("#code-box");
$$("[data-code]").forEach((button) => button.addEventListener("click", () => { $("#code-status").textContent = ""; $("#code-tree").value = treeId ? friendLink() : $("#code-tree").value; codeBox.showModal(); }));
$("#code-form").addEventListener("submit", (event) => {
  event.preventDefault();
  whileBusy(event.currentTarget, $("#code-status"), async () => {
    const typed = $("#code-tree").value.trim();
    const id = typed.match(/[?&]t=(\w{10})(?!\w)/)?.[1] || typed.match(/^\w{10}$/)?.[0];
    if (!id) throw Object.assign(new Error("No tree"), { say: "That doesn’t look like a tree link. It ends with ?t= and 10 letters." });
    const code = $("#code-secret").value.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
    let found;
    try { found = await api("POST", `/trees/${id}/open`, { body: { code } }); } catch (error) {
      if (error.status === 403) error.say = "The link and the code don’t match. Check both and try again.";
      throw error;
    }
    remember(id, found.key, "", code);
    window.location.href = `./?t=${id}${storageBlocked ? `#key=${found.key}` : ""}`;
    if (id === treeId) window.location.reload();
  });
});

$("#share-more").addEventListener("click", async () => {
  try { await navigator.share({ title: t("{name}’s tree", { name: tree.name }), url: friendLink() }); } catch { /* cancelled */ }
});
$("#delete-tree").addEventListener("click", async () => {
  if (!window.confirm(t("Delete this tree and all its gifts? This can’t be undone."))) return;
  try {
    await api("DELETE", `/trees/${treeId}`, { key });
    myTrees = myTrees.filter((item) => item.id !== treeId);
    saveTrees();
    window.location.href = "./";
  } catch (error) { $("#share-status").textContent = t(problem(error)); }
});

/* ---------- Music and questions ---------- */

$("#open-help").addEventListener("click", () => $("#help-box").showModal());
// A little music box playing "Jingle Bells" (1857, free to use), made by the browser itself
const TUNE = [[76, 1], [76, 1], [76, 2], [76, 1], [76, 1], [76, 2], [76, 1], [79, 1], [72, 1.5], [74, 0.5], [76, 4], [77, 1], [77, 1], [77, 1.5], [77, 0.5], [77, 1], [76, 1], [76, 1], [76, 0.5], [76, 0.5], [76, 1], [74, 1], [74, 1], [76, 1], [74, 2], [79, 2], [76, 1], [76, 1], [76, 2], [76, 1], [76, 1], [76, 2], [76, 1], [79, 1], [72, 1.5], [74, 0.5], [76, 4], [77, 1], [77, 1], [77, 1.5], [77, 0.5], [77, 1], [76, 1], [76, 1], [76, 0.5], [76, 0.5], [79, 1], [79, 1], [77, 1], [74, 1], [72, 4]];
const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
let audio = null;
let playing = false;
let nextNote = 0;
let note = 0;
function ring(pitch, when, loud = 0.12) {
  [[1, 1], [3, 0.25]].forEach(([times, part]) => {
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    tone.frequency.value = 440 * 2 ** ((pitch - 69) / 12) * times;
    volume.gain.setValueAtTime(loud * part, when);
    volume.gain.exponentialRampToValueAtTime(0.0001, when + 1.1 / times);
    tone.connect(volume).connect(audio.destination);
    tone.start(when);
    tone.stop(when + 1.2);
  });
}
function chime() { if (playing) [84, 88, 91, 96].forEach((pitch, i) => ring(pitch, audio.currentTime + i * 0.09)); }
setInterval(() => {
  if (!playing || document.hidden) return;
  if (nextNote < audio.currentTime) nextNote = audio.currentTime + 0.1;
  while (nextNote < audio.currentTime + 1.2) {
    const [pitch, beats] = TUNE[note];
    ring(pitch, nextNote, 0.06);
    nextNote += beats * 0.34;
    note = (note + 1) % TUNE.length;
    if (!note) nextNote += 1.5;
  }
}, 400);
$("#sound").addEventListener("click", () => {
  audio ||= new AudioContext();
  playing = !playing;
  if (playing) audio.resume(); else audio.suspend();
  $("#sound").setAttribute("aria-pressed", String(playing));
});

/* ---------- Helping the dogs ---------- */

const helpBox = $("#give");
const helpForm = $("#give-form");
const amount = $("#give-amount");
const money = (value) => `Rs. ${Number(value).toLocaleString("en")}`;
function showAmount() {
  const value = Math.floor(Number(amount.value));
  $$(".pay-amount").forEach((item) => { item.textContent = money(value > 0 ? value : 100); });
}
amount.addEventListener("input", showAmount);
showAmount();
$("#open-give").addEventListener("click", () => { helpBox.classList.remove("is-done"); $("#give-status").textContent = ""; helpBox.showModal(); });
helpForm.addEventListener("submit", (event) => {
  event.preventDefault();
  whileBusy(helpForm, $("#give-status"), async () => {
    const data = new FormData();
    data.set("_subject", "New support for the dogs from your website");
    data.set("_honey", helpForm.elements._honey.value);
    data.set("name", $("#giver").value.trim() || "Someone kind");
    data.set("message", helpForm.elements.message.value.trim() || "(no message)");
    data.set("amount", money(amount.value));
    data.set("wallet", helpForm.querySelector('[name="wallet"]:checked').value);
    data.set("note", "The visitor says they sent this. Please check your wallet.");
    const words = [`${t("I sent support for the dogs:")} ${money(amount.value)}`, helpForm.elements.message.value.trim(), $("#giver").value.trim()].filter(Boolean).join("\n");
    const result = await window.sendMail(helpForm.action, data, () => {
      $("#give-status").textContent = t("The email service is slow right now. Keep this page open, or use WhatsApp.");
      window.offerWhatsApp($("#give-status"), words);
    });
    if (result !== "sent") throw Object.assign(new Error("Not sent"), { words, say: result === "local" ? "Email only works on rabinpande.com.np. Please use WhatsApp. Your text is ready." : result === "inactive" ? "Email is not switched on yet, so your message did not arrive. Please use WhatsApp. Your text is ready." : "The email service did not answer, so your message may not have arrived. Please use WhatsApp. Your text is ready." });
    helpForm.reset();
    showAmount();
    helpBox.classList.add("is-done");
    $("#done-title").focus();
  });
});

/* ---------- Start ---------- */

$$("dialog").forEach((dialog) => dialog.addEventListener("click", (event) => {
  if (event.target === dialog || event.target.closest("[data-close]")) dialog.close();
}));
try {
  world = createWorld({ canvas: $("#scene"), view, title: $(".stage-title"), tray: $(".tray"), tag: $("#tag"), onGift: openGift });
  stage.classList.add("has-scene");
} catch (error) {
  // No 3D on this device: a still picture stays and everything else works as normal.
  console.warn("3D scene unavailable", error);
}
new MutationObserver(render).observe(document.documentElement, { attributeFilter: ["lang"] });
new MutationObserver(setMood).observe(document.documentElement, { attributeFilter: ["data-theme"] });
showDay();

if (treeId) {
  const isNew = params.has("new");
  if (isNew) window.history.replaceState(null, "", `?t=${treeId}`);
  mode = "loading";
  render();
  await load();
  if (isNew && tree?.owner) { world?.celebrate(); openShare(); }
} else {
  world?.setGifts(SAMPLE);
  fillStudio();
  mode = params.has("make") ? "make" : "home";
  render();
}
stage.dataset.ready = "true";
