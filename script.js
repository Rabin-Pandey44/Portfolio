"use strict";

const menuToggle = document.querySelector(".menu-toggle");
const siteNav = document.querySelector("#site-nav");

if (menuToggle && siteNav) {
  const setMenuState = (isOpen) => {
    menuToggle.setAttribute("aria-expanded", String(isOpen));
    menuToggle.setAttribute("aria-label", isOpen ? "Close navigation" : "Open navigation");
    siteNav.classList.toggle("is-open", isOpen);
  };

  menuToggle.addEventListener("click", () => {
    setMenuState(menuToggle.getAttribute("aria-expanded") !== "true");
  });

  siteNav.addEventListener("click", (event) => {
    const link = event.target.closest("a");
    if (link) {
      setMenuState(false);
    }
  });
}

const slider = document.querySelector("#cigarette-slider");
const sliderValue = document.querySelector("#slider-value");
const nprOutput = document.querySelector("#npr-output");
const impactOutput = document.querySelector("#impact-output");
const yearOutput = document.querySelector("#year-output");

const PRICE_NPR = 18;

function updateImpactEstimate() {
  if (!slider || !sliderValue || !nprOutput || !impactOutput || !yearOutput) return;

  const perDay = Number.parseInt(slider.value, 10) || 0;
  const rupees = (days) => `Rs. ${(perDay * PRICE_NPR * days).toLocaleString("en")}`;

  sliderValue.textContent = String(perDay);
  slider.setAttribute("aria-valuetext", `${perDay} ${perDay === 1 ? "cigarette" : "cigarettes"} per day`);
  nprOutput.textContent = rupees(30);
  impactOutput.textContent = (perDay * 30).toLocaleString("en");
  yearOutput.textContent = rupees(365);
  document.querySelectorAll("#swap-cells span").forEach((cell, index) => {
    cell.classList.toggle("on", index < perDay);
  });
}

if (slider) {
  slider.addEventListener("input", updateImpactEstimate);
}

updateImpactEstimate();

// Language: swaps the visible text using the Nepali dictionary in i18n.js.
const store = {
  get(key) { try { return localStorage.getItem(key); } catch { return null; } },
  set(key, value) { try { localStorage.setItem(key, value); } catch { /* storage blocked */ } },
};
const dictionary = window.NEPALI || {};
const languageButtons = document.querySelectorAll("[data-language]");
const clean = (text) => text.replace(/\s+/g, " ").trim();
const translate = (text) => (document.documentElement.lang === "ne" && dictionary[text]) || text;

const translatable = [];
const walker = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_TEXT);
while (walker.nextNode()) {
  const node = walker.currentNode;
  const key = clean(node.data);
  if (dictionary[key]) translatable.push({ node, key, original: node.data });
}

function setLanguage(language) {
  document.documentElement.lang = language;
  translatable.forEach(({ node, key, original }) => {
    // Keep the spaces around the text so it does not stick to its neighbours.
    node.data = language === "ne" ? original.replace(/\S[\s\S]*\S|\S/, () => dictionary[key]) : original;
  });
  languageButtons.forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.language === language));
  });
}

languageButtons.forEach((button) => {
  button.addEventListener("click", () => {
    setLanguage(button.dataset.language);
    if (formFeedback?.dataset.message) showFeedback(formFeedback.dataset.message);
    store.set("language", button.dataset.language);
  });
});
if (store.get("language") === "ne") setLanguage("ne");

// Dark mode: the first value is set in the page head to avoid a flash.
const themeSwitch = document.querySelector(".theme-switch");
function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  themeSwitch?.setAttribute("aria-checked", String(theme === "dark"));
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#0a302e" : "#0c4a47");
}
setTheme(document.documentElement.dataset.theme || "light");
themeSwitch?.addEventListener("click", () => {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  setTheme(next);
  store.set("theme", next);
});

// Footer scene: night, dawn, day or dusk, from the real sunrise and sunset in Gorkha (28.0° N, 84.63° E).
function skyInGorkha() {
  const local = new Date(Date.now() + 5.75 * 3600000); // Nepal is UTC+5:45 all year
  const hour = local.getUTCHours() + local.getUTCMinutes() / 60;
  const day = (Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - Date.UTC(local.getUTCFullYear(), 0, 1)) / 86400000;
  const turn = (2 * Math.PI * (day - 80)) / 365;
  const tilt = 0.4093 * Math.sin(turn); // how far north the sun is
  const drift = (9.87 * Math.sin(2 * turn) - 7.53 * Math.cos(turn) - 1.5 * Math.sin(turn)) / 60; // sundial against clock
  const noon = 12 + (86.25 - 84.63) / 15 - drift;
  const latitude = (28 * Math.PI) / 180;
  const half = (Math.acos((Math.sin(-0.0145) - Math.sin(latitude) * Math.sin(tilt)) / (Math.cos(latitude) * Math.cos(tilt))) * 12) / Math.PI;
  if (Math.abs(hour - (noon - half)) < 0.6) return "dawn";
  if (Math.abs(hour - (noon + half)) < 0.6) return "dusk";
  return Math.abs(hour - noon) < half ? "day" : "night";
}
const footer = document.querySelector(".site-footer");
if (footer) {
  const paintSky = () => { footer.dataset.time = skyInGorkha(); };
  paintSky();
  setInterval(paintSky, 30000);
}

// Footer: current year and the time in Gorkha.
document.querySelectorAll(".year").forEach((year) => { year.textContent = String(new Date().getFullYear()); });
const clock = document.querySelector(".clock");
if (clock) {
  const format = new Intl.DateTimeFormat("en", { timeZone: "Asia/Kathmandu", hour: "numeric", minute: "2-digit" });
  const tick = () => { clock.querySelector("strong").textContent = format.format(new Date()); };
  tick();
  clock.hidden = false;
  setInterval(tick, 10000);
}

// Support panel: amount reminder and copy button. The payment itself happens in the wallet app.
const pay = document.querySelector("#pay");
if (pay) {
  const other = pay.querySelector("#other-amount");
  const showAmount = (value) => {
    pay.querySelectorAll(".pay-amount").forEach((item) => {
      item.textContent = `Rs. ${Number(value).toLocaleString("en")}`;
    });
  };
  pay.addEventListener("change", (event) => {
    if (event.target.name !== "amount") return;
    other.value = "";
    showAmount(event.target.value);
  });
  other?.addEventListener("input", () => {
    const value = Math.floor(Number(other.value));
    const chosen = pay.querySelector('[name="amount"]:checked');
    if (value > 0) {
      if (chosen) chosen.checked = false;
      showAmount(value);
    } else if (!chosen) {
      pay.querySelector('[name="amount"][value="100"]').checked = true;
      showAmount(100);
    }
  });
  pay.querySelectorAll("[data-copy]").forEach((button) => {
    const label = button.querySelector("span");
    let timer;
    button.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(button.dataset.copy);
      } catch {
        // Copying is blocked: select the number so it can be copied by hand.
        window.getSelection().selectAllChildren(button.previousElementSibling.querySelector("span"));
        return;
      }
      label.textContent = translate("Copied");
      pay.querySelector("#copy-status").textContent = translate("Copied");
      clearTimeout(timer);
      timer = setTimeout(() => {
        label.textContent = translate("Copy number");
        pay.querySelector("#copy-status").textContent = "";
      }, 2000);
    });
  });
}

// Email goes through formsubmit.co, which can take over a minute. Returns "sent", "inactive", "failed" or "local".
// It only runs on the real website: every test elsewhere would make FormSubmit email Rabin a setup link.
window.sendMail = async (address, data, onSlow) => {
  if (!/^(www\.)?rabinpande\.com\.np$/.test(window.location.hostname)) return "local";
  const waiting = new AbortController();
  const slow = setTimeout(onSlow, 8000);
  const limit = setTimeout(() => waiting.abort(), 120000);
  try {
    const response = await fetch(address, { method: "POST", headers: { Accept: "application/json" }, body: data, signal: waiting.signal });
    const result = await response.json();
    if (response.ok && String(result.success) === "true") return "sent";
    return /activat/i.test(result.message) ? "inactive" : "failed";
  } catch {
    return "failed";
  } finally {
    clearTimeout(slow);
    clearTimeout(limit);
  }
};
// A button that opens WhatsApp with the same message already written.
window.offerWhatsApp = (status, words) => {
  const link = document.createElement("a");
  link.className = "button";
  link.style.cssText = "margin-top: 12px; border-color: #0f7a40; background: #0f7a40; color: #fff";
  link.href = `https://wa.me/9779806565929?text=${encodeURIComponent(words)}`;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.textContent = translate("Send it on WhatsApp");
  status.append(document.createElement("br"), link);
};

// Contact form
const contactForm = document.querySelector("#contact-form");
const formFeedback = document.querySelector("#form-feedback");
function showFeedback(message) {
  formFeedback.dataset.message = message;
  formFeedback.textContent = translate(message);
  if (!message.startsWith("Thank you")) {
    const { name, email, message: text } = contactForm.elements;
    window.offerWhatsApp(formFeedback, [text.value, name.value, email.value].filter(Boolean).join("\n"));
  }
}

if (contactForm && formFeedback) {
  const submitButton = contactForm.querySelector("button[type=submit]");
  const submitLabel = submitButton.querySelector("span");

  contactForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (submitButton.disabled) return;

    submitButton.disabled = true;
    submitLabel.textContent = translate("Sending…");
    formFeedback.textContent = "";
    delete formFeedback.dataset.message;
    const address = contactForm.action.replace("formsubmit.co/", "formsubmit.co/ajax/");
    const result = await window.sendMail(address, new FormData(contactForm), () => showFeedback("The email service is slow right now. Keep this page open, or use WhatsApp."));
    showFeedback({
      sent: "Thank you! Your message has been sent.",
      local: "Email only works on rabinpande.com.np. Please use WhatsApp. Your text is ready.",
      inactive: "Email is not switched on yet, so your message did not arrive. Please use WhatsApp. Your text is ready.",
      failed: "The email service did not answer, so your message may not have arrived. Please use WhatsApp. Your text is ready.",
    }[result]);
    if (result === "sent") contactForm.reset();
    submitLabel.textContent = translate("Send message");
    submitButton.disabled = false;
  });
}

// Motion extras. Everything stays visible and still without them.
if (window.matchMedia("(prefers-reduced-motion: no-preference)").matches) {
  const revealItems = document.querySelectorAll(
    ".about h2, .about .split > div:last-child, .facts li, .projects article, .swap, .quote blockquote, .story-list a, .support .split > div, .contact .split > *"
  );
  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add("in");
      observer.unobserve(entry.target);
      // Hand transitions back to the normal hover styles.
      setTimeout(() => entry.target.classList.remove("reveal", "in"), 900);
    });
  }, { rootMargin: "0px 0px -8% 0px" });
  revealItems.forEach((item) => {
    item.classList.add("reveal");
    observer.observe(item);
  });

  const hero = document.querySelector(".hero");
  const layers = document.querySelectorAll(".sketch, .paw");
  hero?.addEventListener("pointermove", (event) => {
    if (event.pointerType !== "mouse") return;
    const shift = event.clientX / window.innerWidth - 0.5;
    layers.forEach((layer) => {
      layer.style.transform = `translateX(${-shift * (layer.matches(".paw") ? 24 : 14)}px)`;
    });
  });
}
