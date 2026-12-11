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
const sheets = [];

let opened = false;
let spread = 0;
let requestedSpread = 0;
let activeTurn = null;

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
  if (entry.image) {
    const image = document.createElement("img");
    image.src = entry.image;
    image.alt = entry.alt || "Sketch of " + entry.name;
    image.decoding = "async";
    image.draggable = false;
    page.append(image);
  }
  if (entry.games) page.append(makeWantedList(entry));
  for (const item of [entry, entry.extra].filter(item => item?.url)) {
    const link = document.createElement("a");
    link.href = item.url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = item.name;
    page.append(link);
  }
  const number = document.createElement("span");
  number.className = "number";
  number.setAttribute("aria-hidden", "true");
  number.textContent = index + 1;
  page.append(number);
  return page;
}

// The two end pages lie on the boards. Every other page belongs to one leaf.
function loadBook() {
  entries = book.entries;
  spreadCount = Math.max(book === books[1] ? 7 : 1, Math.ceil(entries.length / 2));
  spread = requestedSpread = book.position;
  paper.replaceChildren();
  pages.length = sheets.length = 0;
  if (touchLayout) {
    for (let index = 0; index < spreadCount * 2; index++) paper.append(makePage(index));
    return;
  }
  paper.append(makePage(0));
  for (let i = 0; i < spreadCount - 1; i++) {
    const sheet = document.createElement("div");
    sheet.className = "sheet";
    const front = makePage(2 * i + 1);
    const back = makePage(2 * i + 2);
    front.classList.add("front");
    back.classList.add("back");
    sheet.append(front, back);
    paper.append(sheet);
    sheets.push(sheet);
  }
  paper.append(makePage(2 * spreadCount - 1));
}
loadBook();

function updateControls() {
  const settled = !activeTurn && spread === requestedSpread;
  for (const [button, isCover, action, coverAction] of [
    [previousButton, settled && spread === 0, "Previous pages", "Close front cover"],
    [nextButton, settled && spread === spreadCount - 1, "Next pages", "Close back cover"]
  ]) {
    const label = isCover ? coverAction : action;
    button.classList.toggle("cover-corner", isCover);
    button.setAttribute("aria-label", label);
    button.title = label;
  }
}

function updatePageAccess() {
  const destination = activeTurn ? activeTurn.destination : spread;
  for (const [index, page] of pages.entries()) {
    const pageSpread = Math.floor(index / 2);
    page.hidden = pageSpread !== spread && pageSpread !== destination;
    const visible = opened && !activeTurn && pageSpread === spread && !!entries[index];
    page.inert = !visible;
    page.setAttribute("aria-hidden", String(!visible));
  }
}

function settleSpread() {
  journal.classList.toggle("back-cover", spreadCount > 1 && spread === spreadCount - 1);
  sheets.forEach((sheet, index) => {
    const onLeft = index < spread;
    sheet.classList.toggle("turned", onLeft);
    sheet.style.zIndex = onLeft ? index + 1 : sheets.length - index;
  });
  updatePageAccess();
  updateControls();
  if (opened && spread === requestedSpread) {
    const titles = entries.slice(2 * spread, 2 * spread + 2).map(entry => entry.name);
    readingPosition.textContent = (titles.join(" and ") || "Blank pages") + ". Spread " + (spread + 1) + " of " + spreadCount + ".";
  }
}

function finishTurn() {
  if (!activeTurn) return;
  const { sheet, destination, animation } = activeTurn;
  clearTimeout(activeTurn.timeout);
  activeTurn = null;
  if (animation) {
    animation.onfinish = null;
    animation.oncancel = null;
    animation.cancel();
  }
  sheet.classList.remove("moving");
  bookBlock.classList.remove("turning");
  spread = destination;
  settleSpread();
  playNextTurn();
}

function playNextTurn() {
  if (!opened || activeTurn || requestedSpread === spread) return;
  const forward = requestedSpread > spread;
  const destination = spread + (forward ? 1 : -1);
  if (touchLayout) {
    spread = requestedSpread;
    settleSpread();
    const side = forward ? 1 : 0;
    const page = pages[spread * 2 + side];
    if (!reducedMotion.matches && page.animate) {
      page.animate([{ opacity: .82 }, { opacity: 1 }], { duration: 180 });
    }
    return;
  }

  const sheet = sheets[Math.min(spread, destination)];
  if (reducedMotion.matches || typeof sheet.animate !== "function") {
    // No animation is pending, so a queued jump can settle in one paint.
    spread = requestedSpread;
    settleSpread();
    return;
  }

  sheet.style.zIndex = sheets.length + 1;
  sheet.classList.add("moving");
  sheet.classList.toggle("turned", forward);
  bookBlock.classList.add("turning");
  const turnDuration = parseFloat(getComputedStyle(journal).getPropertyValue("--turn-time")) || 420;
  const animation = sheet.animate(
    [{ transform: forward ? "rotateY(0deg)" : "rotateY(-180deg)" },
     { transform: forward ? "rotateY(-180deg)" : "rotateY(0deg)" }],
    { duration: turnDuration, easing: "cubic-bezier(.43,.04,.29,1)" }
  );
  activeTurn = { sheet, destination, animation };
  updatePageAccess();
  updateControls();
  const complete = () => {
    if (activeTurn?.animation === animation) finishTurn();
  };
  animation.onfinish = complete;
  animation.oncancel = complete;
  // Recover if the browser drops the animation event during initial paint.
  activeTurn.timeout = setTimeout(complete, turnDuration + 250);
}

function requestTurn(direction, allowClose = true) {
  if (!opened) return;
  const target = requestedSpread + direction;
  if (target < 0 || target >= spreadCount) {
    if (allowClose && !activeTurn && requestedSpread === spread) setOpen(false);
    return;
  }
  requestedSpread = target;
  playNextTurn();
}

function setOpen(value) {
  if (value === opened) return;
  opened = value;
  if (!opened) {
    // Close immediately at the sheet in hand and discard any further queued turns.
    requestedSpread = activeTurn ? activeTurn.destination : spread;
    finishTurn();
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
  if (reducedMotion.matches && activeTurn) finishTurn();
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
