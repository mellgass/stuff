"use strict";

const books = ["entries", "second-entries"].map(id => ({
  entries: JSON.parse(document.getElementById(id).textContent),
  position: 0,
  open: false
}));
let book = books[0];
let entries;
const journal = document.getElementById("journal");
const bookBlock = document.getElementById("book-block");
const paper = document.getElementById("paper");
const cover = document.getElementById("cover");
const binding = document.getElementById("binding");
const previousButton = document.getElementById("prev");
const nextButton = document.getElementById("next");
const readingPosition = document.getElementById("reading-position");
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const touchLayout = window.matchMedia("(any-pointer: coarse)").matches || navigator.maxTouchPoints > 0;
journal.classList.toggle("touch-layout", touchLayout);
let spreadCount;
const pages = [];

let opened = false;
let spread = 0;
let turnLayer = null;

const posterDialog = document.getElementById("wanted-dialog");
const posterTitle = document.getElementById("poster-title");
const posterDetail = document.getElementById("poster-detail");
const posterArt = document.getElementById("poster-art");
posterDialog.querySelector(".dismiss").addEventListener("click", () => posterDialog.close());
posterDialog.addEventListener("click", event => {
  if (event.target === posterDialog) posterDialog.close();
});

function makeWantedList(entry) {
  const frame = document.createElement("div");
  frame.className = "wanted-index";
  const heading = document.createElement("h2");
  heading.textContent = entry.name;
  const list = document.createElement("ol");
  for (const game of entry.games) {
    const row = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.setAttribute("aria-haspopup", "dialog");
    if (game.owned) {
      const title = document.createElement("s");
      title.textContent = game.name;
      button.append(title);
      button.setAttribute("aria-label", game.name + " (owned)");
    } else {
      button.textContent = game.name;
    }
    if (game.detail) {
      const detail = document.createElement("small");
      detail.textContent = game.detail;
      button.append(detail);
    }
    button.addEventListener("click", () => {
      posterTitle.textContent = game.name;
      posterDetail.textContent = game.detail || "";
      posterDetail.hidden = !game.detail;
      posterArt.alt = game.alt;
      posterArt.src = game.image;
      posterDialog.showModal();
    });
    row.append(button);
    list.append(row);
  }
  frame.append(heading, list);
  return frame;
}

function makePage(index) {
  const page = document.createElement("section");
  page.className = "page " + (index % 2 ? "right" : "left");
  const entry = entries[index];
  pages[index] = page;
  if (!entry) return page;

  page.setAttribute("aria-label", "Page " + (index + 1));
  const image = entry.image ? document.createElement("img") : null;
  if (image) {
    image.src = entry.image;
    image.alt = entry.alt || "Sketch of " + entry.name;
    image.decoding = "async";
    image.draggable = false;
    if (!entry.linkSketch) page.append(image);
  }
  if (entry.games) page.append(makeWantedList(entry));
  for (const item of [entry, entry.extra].filter(item => item?.url)) {
    const link = document.createElement("a");
    link.href = item.url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = item.name;
    if (item === entry && entry.linkSketch && image) {
      link.classList.add("sketch-link");
      link.prepend(image);
    }
    page.append(link);
  }
  const number = document.createElement("span");
  number.className = "number";
  number.setAttribute("aria-hidden", "true");
  number.textContent = index + 1;
  page.append(number);
  return page;
}

function loadBook() {
  entries = book.entries;
  spreadCount = Math.max(book === books[1] ? 7 : 1, Math.ceil(entries.length / 2));
  spread = book.position;
  paper.replaceChildren();
  pages.length = 0;
  for (let index = 0; index < spreadCount * 2; index++) paper.append(makePage(index));
}
loadBook();

function updateControls() {
  for (const [button, isCover, action, coverAction] of [
    [previousButton, spread === 0, "Previous pages", "Close front cover"],
    [nextButton, spread === spreadCount - 1, "Next pages", "Close back cover"]
  ]) {
    const label = isCover ? coverAction : action;
    button.classList.toggle("cover-corner", isCover);
    button.setAttribute("aria-label", label);
    button.title = label;
  }
}

function settleSpread() {
  journal.classList.toggle("back-cover", spreadCount > 1 && spread === spreadCount - 1);
  for (const [index, page] of pages.entries()) {
    page.hidden = Math.floor(index / 2) !== spread;
    const visible = opened && !page.hidden && !!entries[index];
    page.inert = !visible;
    page.setAttribute("aria-hidden", String(!visible));
  }
  updateControls();
  if (opened) {
    const titles = entries.slice(2 * spread, 2 * spread + 2).map(entry => entry.name);
    readingPosition.textContent = (titles.join(" and ") || "Blank pages") + ". Spread " + (spread + 1) + " of " + spreadCount + ".";
  }
}

function clearTurn() {
  turnLayer?.remove();
  turnLayer = null;
  journal.classList.remove("closing-cover");
}

function copyFace(index, role) {
  const face = pages[index].cloneNode(true);
  face.hidden = false;
  face.classList.add(role);
  return face;
}

// The actual destination stays interactive beneath these decorative faces.
function showTurn(host, ...faces) {
  const layer = document.createElement("div");
  layer.className = "turn-layer";
  layer.inert = true;
  layer.setAttribute("aria-hidden", "true");
  layer.append(...faces);
  layer.addEventListener("animationend", event => {
    if (event.target === layer && turnLayer === layer) clearTurn();
  });
  turnLayer = layer;
  host.append(layer);
}

function animateTurn(previous) {
  const forward = spread > previous;
  const oldLeft = previous * 2;
  const newLeft = spread * 2;
  showTurn(
    paper,
    copyFace(forward ? oldLeft : oldLeft + 1, "stationary"),
    copyFace(forward ? oldLeft + 1 : oldLeft, "lifting"),
    copyFace(forward ? newLeft : newLeft + 1, "landing")
  );
}

function animateClose() {
  const back = journal.classList.contains("back-cover");
  const left = spread * 2;
  const jacket = document.createElement("div");
  jacket.className = "jacket landing " + (back ? "left" : "right");
  jacket.append(cover.querySelector(".cover-front").cloneNode(true));
  journal.classList.add("closing-cover");
  showTurn(
    journal,
    copyFace(back ? left : left + 1, "stationary"),
    copyFace(back ? left + 1 : left, "lifting"),
    jacket
  );
}

function requestTurn(direction, allowClose = true) {
  if (!opened) return;
  const target = spread + direction;
  if (target < 0 || target >= spreadCount) {
    if (allowClose) setOpen(false);
    return;
  }
  clearTurn();
  const previous = spread;
  spread = target;
  settleSpread();
  if (!reducedMotion.matches) animateTurn(previous);
}

function setOpen(value) {
  if (value === opened) return;
  clearTurn();
  opened = value;
  if (!opened) {
    if (!reducedMotion.matches) animateClose();
    readingPosition.textContent = "";
  }
  journal.classList.toggle("open", opened);
  bookBlock.inert = !opened;
  bookBlock.setAttribute("aria-hidden", String(!opened));
  cover.setAttribute("aria-expanded", String(opened));
  cover.inert = opened;
  settleSpread();
  const focusTarget = opened ? pages[2 * spread].querySelector("a, button") || binding : cover;
  focusTarget.focus({ preventScroll: true });
}

cover.addEventListener("click", () => setOpen(true));
binding.addEventListener("click", () => setOpen(false));
previousButton.addEventListener("click", () => requestTurn(-1));
nextButton.addEventListener("click", () => requestTurn(1));
reducedMotion.addEventListener?.("change", () => {
  if (reducedMotion.matches) clearTurn();
});
document.addEventListener("keydown", event => {
  if (posterDialog.open || !opened || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
  switch (event.key) {
    case "Escape": setOpen(false); break;
    case "ArrowLeft": requestTurn(-1, !event.repeat); break;
    case "ArrowRight": requestTurn(1, !event.repeat); break;
    default: return;
  }
  event.preventDefault();
});

let swipe = null;
let suppressSwipeClick = false;
paper.addEventListener("pointerdown", event => {
  suppressSwipeClick = false;
  if (!event.isPrimary) { swipe = null; return; }
  if (!opened || event.pointerType === "mouse") return;
  swipe = { id: event.pointerId, x: event.clientX, y: event.clientY };
});
paper.addEventListener("pointercancel", () => { swipe = null; });
paper.addEventListener("pointerup", event => {
  if (!swipe || swipe.id !== event.pointerId) return;
  const dx = event.clientX - swipe.x;
  const dy = event.clientY - swipe.y;
  swipe = null;
  if (Math.abs(dx) < 42 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
  suppressSwipeClick = true;
  requestTurn(dx < 0 ? 1 : -1);
});
paper.addEventListener("click", event => {
  if (suppressSwipeClick && event.detail) {
    event.preventDefault();
    event.stopPropagation();
    suppressSwipeClick = false;
  }
}, true);

settleSpread();

const spare = document.getElementById("spare");

async function waitForCover() {
  await Promise.allSettled(cover.getAnimations().map(animation => animation.finished));
}

spare.addEventListener("click", async () => {
  spare.disabled = true;
  book.open = opened;
  setOpen(false);
  journal.inert = true;
  book.position = spread;
  await waitForCover();

  if (!reducedMotion.matches) {
    const center = cover.getBoundingClientRect();
    const corner = spare.getBoundingClientRect();
    const dx = corner.x + corner.width / 2 - center.x - center.width / 2;
    const dy = corner.y + corner.height / 2 - center.y - center.height / 2;
    const ratio = spare.offsetWidth / center.width;
    const timing = {duration: 540, easing: "cubic-bezier(.42,0,.22,1)"};
    const outgoing = cover.animate([
      {transformOrigin: "center", transform: "none"},
      {transformOrigin: "center", transform: `translate(${dx}px,${dy}px) rotate(-86deg) scale(${ratio})`}
    ], timing);
    const incoming = spare.animate([
      {transform: "translate(-50%,-50%) rotate(-86deg)"},
      {transform: `translate(-50%,-50%) translate(${-dx}px,${-dy}px) rotate(0deg) scale(${1/ratio})`}
    ], timing);
    await Promise.allSettled([outgoing.finished, incoming.finished]);
  }

  spare.classList.toggle("reverse", journal.classList.contains("back-cover"));
  book = book === books[0] ? books[1] : books[0];
  const green = book === books[1];
  journal.classList.toggle("green", green);
  spare.classList.toggle("green", !green);
  spare.setAttribute("aria-label", green ? "Switch to brown journal" : "Switch to green journal");
  journal.style.transition = "none";
  loadBook();
  settleSpread();
  journal.getBoundingClientRect();
  journal.style.transition = "";
  journal.inert = false;
  spare.disabled = false;
  if (book.open) setOpen(true);
  else cover.focus({preventScroll: true});
});
