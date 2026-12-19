import { createWorld } from "./world.js?v=aec06f23";

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => document.querySelectorAll(selector);
const API = document.querySelector('meta[name="tree-api"]').content.replace(/\/$/, ""); // empty = this same site
const stage = $("#stage");
const view = $("#view");
const studio = $("#studio");
const giftForm = $("#gift-form");
const DAY = 86_400_000;

const isNepali = () => document.documentElement.lang === "ne";
const t = (text, values = {}) => ((isNepali() && window.NEPALI?.[text]) || text).replace(/\{(\w+)\}/g, (_, key) => values[key] ?? "");
const dateText = (time) => new Intl.DateTimeFormat(isNepali() ? "ne-NP" : "en-GB", { day: "numeric", month: "long", year: "numeric" }).format(time);

/* ---------- Talking to the server ---------- */

async function api(method, path, { key, body, blob } = {}) {
  const headers = {};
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
  return "That did not work. Check your internet and try again.";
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
function remember(id, key, name) {
  myTrees = [...myTrees.filter((tree) => tree.id !== id), { id, key, name }];
  saveTrees();
}

const params = new URLSearchParams(window.location.search);
const treeId = /^\w{10}$/.test(params.get("t") || "") ? params.get("t") : null;
// An owner link carries the key after "#", which browsers never send to a server.
const linkKey = window.location.hash.match(/^#key=(\w{24})$/)?.[1];
if (linkKey) window.history.replaceState(null, "", window.location.pathname + window.location.search);
let key = linkKey || myTrees.find((tree) => tree.id === treeId)?.key || null;
const friendLink = () => new URL(`?t=${treeId}`, window.location.href.split(/[?#]/)[0]).href;

/* ---------- What is on screen ---------- */

const DEFAULT_LOOK = { scene: "winter", tree: "pine", color: "green", lights: "warm", topper: "star", friend: "dog" };
const SAMPLE = [["box", "blue"], ["heart", "red"], ["box", "red"], ["star", "gold"], ["flower", "pink"], ["box", "gold"], ["paw", "blue"], ["kite", "pink"]].map(([kind, wrap]) => ({ kind, wrap }));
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
    home: [t("Let your friends fill your tree."), t("Make a tree, send the link, and get messages and photos from people you love."), ""],
    make: ["", "", ""],
    loading: [t("Finding the tree…"), "", ""],
    missing: [t("This tree is not here."), t("The link may be wrong, or its owner removed it."), ""],
    offline: [t("We can’t reach the trees."), t("Check your internet and try again in a moment."), ""],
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
  renderShelf();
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

const iconFor = { box: "gift", heart: "heart", star: "star", flower: "flower", paw: "paw", kite: "kite" };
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
    hint.textContent = canOpen(gift) ? t(gift.shared && tree.owner ? "Shared with everyone" : "Tap to open") : t("Still closed");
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
    else if (key) { key = null; }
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
  try { await work(); status.textContent = ""; } catch (error) { status.textContent = t(error.say || problem(error)); }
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
    remember(made.id, made.key, body.name.trim());
    // If this browser refuses to store anything, carry the key in the address so the owner can save it.
    window.location.href = `./?t=${made.id}&new${storageBlocked ? `#key=${made.key}` : ""}`;
  });
});

/* ---------- Leaving a gift ---------- */

const chosenGift = () => ({ kind: giftForm.elements.kind.value, wrap: giftForm.elements.wrap.value });
let photo = null;
giftForm.addEventListener("change", (event) => { if (["kind", "wrap"].includes(event.target.name)) world?.drop(chosenGift()); });
$$("[data-give]").forEach((button) => button.addEventListener("click", () => {
  world?.setGifts(tree.gifts);
  go("give");
  world?.drop(chosenGift());
}));
$("#gift-back").addEventListener("click", () => { world?.setGifts(tree.gifts); go("guest"); });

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
  whileBusy(giftForm, $("#gift-status"), async () => {
    const message = $("#gift-message").value.trim();
    if (!message && !photo) throw Object.assign(new Error("Empty gift"), { say: "Write a message or add a photo first." });
    const body = new FormData();
    body.set("from", $("#gift-from").value);
    body.set("message", message);
    Object.entries(chosenGift()).forEach(([name, value]) => body.set(name, value));
    if (photo) body.set("photo", photo, "photo.jpg");
    await api("POST", `/trees/${treeId}/gifts`, { body });
    tree.gifts.push(chosenGift());
    $("#gift-message").value = "";
    photo = null;
    showPhoto();
    go("sent");
    world?.celebrate(tree.gifts.length - 1);
  });
});

/* ---------- Opening and sharing gifts ---------- */

const giftBox = $("#gift-box");
let opened = null;
async function openGift(index) {
  const gift = tree?.gifts[index];
  if (!canOpen(gift) || !["owner", "guest"].includes(mode)) return;
  opened = { gift, photo: null };
  const mine = opened;
  giftBox.dataset.wrap = gift.wrap;
  $("#gift-sender").textContent = t("From {name}", { name: gift.from });
  $("#gift-text").textContent = gift.message;
  $("#gift-text").hidden = !gift.message;
  $("#gift-picture").hidden = true;
  $("#owner-share").hidden = !tree.owner;
  $("#show-everyone").checked = gift.shared;
  $("#box-status").textContent = gift.photo ? t("Opening the photo…") : "";
  giftBox.showModal();
  world?.celebrate(index);
  if (!gift.photo) return;
  try {
    const blob = await api("GET", `/gifts/${gift.id}/photo`, { key, blob: true });
    if (opened !== mine) return;
    mine.photo = blob;
    $("#gift-picture").src = URL.createObjectURL(blob);
    $("#gift-picture").alt = t("Photo from {name}", { name: gift.from });
    $("#gift-picture").hidden = false;
    $("#box-status").textContent = "";
  } catch (error) { if (opened === mine) $("#box-status").textContent = t(problem(error)); }
}
giftBox.addEventListener("close", () => {
  const picture = $("#gift-picture");
  if (picture.src) URL.revokeObjectURL(picture.src);
  picture.removeAttribute("src");
  opened = null;
  renderShelf();
});
$("#show-everyone").addEventListener("change", async (event) => {
  const { gift } = opened;
  const shared = event.target.checked;
  try {
    await api("PATCH", `/gifts/${gift.id}`, { key, body: { shared } });
    gift.shared = shared;
    $("#box-status").textContent = t(shared ? "Everyone with your tree link can now see this gift." : "Only you can see this gift now.");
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
  const color = { blue: "#2848df", red: "#b5301a", gold: "#ffcb44", green: "#1f6549", pink: "#f2a3bd" }[gift.wrap];
  const text = ["gold", "pink"].includes(gift.wrap) ? "#191917" : "#fff";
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
$("#save-card").addEventListener("click", async (event) => {
  const button = event.currentTarget;
  if (button.disabled || !opened) return;
  button.disabled = true;
  try {
    const blob = await makeCard(opened);
    const file = new File([blob], "my-gift.png", { type: "image/png" });
    if (navigator.canShare?.({ files: [file] }) && window.matchMedia("(pointer: coarse)").matches) {
      await navigator.share({ files: [file] });
    } else {
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = file.name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
      $("#box-status").textContent = t("Picture saved. You can post it anywhere.");
    }
  } catch (error) {
    if (error.name !== "AbortError") $("#box-status").textContent = t("The picture could not be made. Please try again.");
  }
  button.disabled = false;
});

/* ---------- Sharing the tree ---------- */

const shareBox = $("#share-box");
function openShare() {
  $("#share-link").value = friendLink();
  const words = tree.owner ? t("I made a tree! Leave me a gift, a message or a photo:") : t("Leave {name} a gift, a message or a photo:", { name: tree.name });
  $("#share-whatsapp").href = `https://wa.me/?text=${encodeURIComponent(`${words} ${friendLink()}`)}`;
  $("#share-more").hidden = !navigator.share;
  $("#owner-link-box").hidden = !tree.owner;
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
$("#copy-owner").addEventListener("click", (event) => {
  $("#owner-link").value = `${friendLink()}#key=${key}`;
  $("#owner-link").hidden = false;
  copy(event.currentTarget, $("#owner-link").value, $("#owner-link"));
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
    let told = false;
    // The email service can be slow: say so after 6 seconds and stop waiting after 40.
    const waiting = new AbortController();
    const slow = setTimeout(() => { $("#give-status").textContent = t("Still sending. This can take a little while…"); }, 6000);
    const limit = setTimeout(() => waiting.abort(), 40_000);
    try {
      const response = await fetch(helpForm.action, { method: "POST", headers: { Accept: "application/json" }, body: data, signal: waiting.signal });
      told = response.ok && String((await response.json()).success) === "true";
    } catch { told = false; }
    clearTimeout(slow);
    clearTimeout(limit);
    if (!told) throw Object.assign(new Error("Not sent"), { say: "Your message could not reach Rabin. Please try again, or write on WhatsApp." });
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
