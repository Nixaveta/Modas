import {
  createIcons,
  Inbox,
  X,
  Plus,
  SlidersHorizontal,
  FlaskConical,
  PanelLeft,
  RefreshCw,
  Search,
  ListFilter,
  ArrowLeft,
  Mail,
  Trash2,
  AtSign,
  MailOpen,
  Paperclip,
} from "lucide";
import { initTrial } from "./trial.js";

const $ = (query) => document.querySelector(query);
const icons = {
  Inbox,
  X,
  Plus,
  SlidersHorizontal,
  FlaskConical,
  PanelLeft,
  RefreshCw,
  Search,
  ListFilter,
  ArrowLeft,
  Mail,
  Trash2,
  AtSign,
  MailOpen,
  Paperclip,
};
function drawIcons() {
  createIcons({ icons });
}
function el(tag, text = "", cls = "") {
  const node = document.createElement(tag);
  node.className = cls;
  node.textContent = text;
  return node;
}
function icon(name) {
  const node = el("i");
  node.dataset.lucide = name;
  return node;
}

async function request(path, method = "GET", data) {
  const res = await fetch("/api/" + path, {
    method,
    headers: { "X-Modas": "1", "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!res.headers.get("content-type")?.includes("application/json"))
    throw Error("Session expired. Reload to sign in.");
  const result = await res.json();
  if (!res.ok) throw Error(result.error);
  return result;
}

function report(error) {
  const area = $("dialog[open] [role=alert]") || $("#notice");
  area.hidden = false;
  area.textContent = error.message;
}
function action(fn) {
  return async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      await fn();
    } catch (error) {
      report(error);
    } finally {
      button.disabled = false;
    }
  };
}

let rules = [],
  counts = [],
  messages = [],
  address = "",
  selected = null;
let offset = 0,
  onlyUnread = false,
  revision = 0;
const reader = $("#reader");
function navigation() {
  const nav = $("nav");
  const items = new Map(rules.map((rule) => [rule.address, rule]));
  let total = 0;
  for (const row of counts) {
    total += row.unread;
    items.set(row.recipient, {
      ...items.get(row.recipient),
      unread: row.unread,
    });
  }
  $("#all b").textContent = total || "";
  $("#all").classList.toggle("active", !address);
  nav.replaceChildren();
  for (const [email, rule] of [...items].sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    const button = el("button", "", email === address ? "active" : "");
    const status = !rule.id ? "History" : rule.enabled ? "" : "Disabled";
    button.title = email;
    button.append(icon("at-sign"), el("span", email.split("@")[0], "cut"));
    if (status) button.append(el("small", status, "secondary"));
    if (rule.unread) button.append(el("b", rule.unread));
    button.onclick = () => filter(email);
    nav.append(button);
  }
  if (!items.size)
    nav.append(el("p", "Add an address to get started.", "empty"));
  drawIcons();
}

function rows() {
  const list = $("#messages");
  list.replaceChildren();
  for (const message of messages) {
    const row = el("button", "", "row");
    row.classList.toggle("selected", selected?.id === message.id);
    row.classList.toggle("unread", !!message.unread);
    const line = el("div", "", "line");
    const date = new Date(message.received);
    const today = date.toDateString() === new Date().toDateString();
    const format = today
      ? { hour: "numeric", minute: "2-digit" }
      : { month: "short", day: "numeric" };
    line.append(
      el("strong", message.sender || message.email || "Unknown sender"),
      el("time", date.toLocaleString("en-US", format)),
    );
    const meta = el("div", "", "line");
    meta.append(el("span", message.recipient, "recipient cut"));
    if (message.attachments) meta.append(icon("paperclip"));
    row.append(
      line,
      el("span", message.subject, "subject"),
      el("span", message.preview, "preview"),
      meta,
    );
    row.onclick = () => openMessage(message).catch(report);
    list.append(row);
  }
  if (!messages.length) list.append(el("p", "No messages here.", "empty"));
  drawIcons();
}
function toolbar() {
  $("#destination").textContent = selected ? "To  " + selected.recipient : "";
  $("#mark").hidden = $("#remove").hidden = !selected;
  const label = selected?.unread ? "Mark as read" : "Mark as unread";
  $("#mark").title = label;
  $("#mark").setAttribute("aria-label", label);
  $("#mark").replaceChildren(icon(selected?.unread ? "mail-open" : "mail"));
  drawIcons();
}
function resetReader() {
  selected = null;
  document.body.classList.remove("reading");
  reader.replaceChildren(el("p", "Select a message to read it here.", "empty"));
  toolbar();
}
async function refresh() {
  const ticket = ++revision;
  const params = new URLSearchParams({
    address,
    offset,
    q: $(".search input").value,
    unread: onlyUnread ? "1" : "0",
  });
  const result = await request("messages?" + params);
  if (revision !== ticket) return;
  if (!result.messages.length && offset) return page(0);
  ({ messages, counts } = result);
  $("#pages").hidden = !offset && !result.more;
  $("#prev").disabled = !offset;
  $("#next").disabled = !result.more;
  navigation();
  rows();
}
function page(start) {
  offset = start;
  resetReader();
  $("#messages").scrollTop = 0;
  return refresh().catch(report);
}
function filter(email) {
  address = email;
  $("h1").textContent = email.split("@")[0] || "All Mail";
  document.body.classList.remove("nav");
  $(".search input").value = "";
  page(0);
}
async function mark(message, unread) {
  await request("messages/" + message.id, "PATCH", { unread });
  if (selected?.id === message.id) {
    selected.unread = unread;
    toolbar();
  }
  await refresh();
}
async function openMessage(message) {
  selected = message;
  document.body.classList.add("reading");
  reader.replaceChildren(el("p", "Loading…", "empty"));
  toolbar();
  rows();
  const data = await request("messages/" + message.id);
  if (selected !== message) return;
  const info = el("div", "", "byline");
  const sender = el("div");
  sender.append(
    el("strong", message.sender || "Unknown sender"),
    el("div", message.email, "secondary"),
  );
  const initial = (message.sender || message.email || "?").at(0).toUpperCase();
  info.append(
    el("span", initial, "avatar"),
    sender,
    el("time", new Date(message.received).toLocaleString()),
  );
  reader.replaceChildren(
    el("h2", message.subject),
    info,
    el("div", data.text || "(No text)", "letter"),
  );
  data.files.forEach((file, index) => {
    const link = el("a", "Download · " + file, "file");
    link.href = "/api/messages/" + message.id + "/files/" + index;
    link.download = "";
    reader.append(link);
  });
  reader.scrollTop = 0;
  if (message.unread) await mark(message, false);
}

async function addresses() {
  const data = await request("addresses");
  rules = data.addresses;
  $("#domain").textContent = (LOCAL_DEMO ? "Local demo · " : "") + data.domain;
  $("#create span").textContent = "@" + data.domain;
  const list = $("#addresses section");
  list.replaceChildren();
  for (const rule of rules) {
    const row = el("div", "", "line");
    const toggle = el("button", rule.enabled ? "Disable" : "Enable");
    const path = "addresses/" + rule.id;
    toggle.onclick = action(async () => {
      await request(path, "PATCH", { enabled: !rule.enabled });
      await addresses();
    });
    const remove = el("button", "", "icon");
    remove.append(icon("trash-2"));
    remove.setAttribute("aria-label", "Delete " + rule.address);
    remove.onclick = action(async () => {
      if (
        !confirm("Delete " + rule.address + "? Existing messages will be kept.")
      )
        return;
      await request(path, "DELETE");
      if (address === rule.address) filter("");
      await addresses();
    });
    row.append(el("span", rule.address), toggle, remove);
    list.append(row);
  }
  $("#addresses [role=alert]").textContent = "";
  navigation();
}

$("#create").onsubmit = async (event) => {
  event.preventDefault();
  const form = event.target;
  const button = form.querySelector("button");
  if (button.disabled) return;
  button.disabled = true;
  try {
    await request("addresses", "POST", {
      name: form.elements.name.value.trim().toLowerCase(),
    });
    form.reset();
    await addresses();
  } catch (error) {
    report(error);
  } finally {
    button.disabled = false;
  }
};
$("#manage").onclick = $("#add").onclick = () => {
  $("#addresses").showModal();
  addresses().catch(report);
};
document
  .querySelectorAll(".close")
  .forEach(
    (button) => (button.onclick = () => button.closest("dialog").close()),
  );
$("#menu").onclick = () => document.body.classList.add("nav");
$("#closeNav").onclick = () => document.body.classList.remove("nav");
$("#back").onclick = () => {
  resetReader();
  rows();
};
$("#all").onclick = () => filter("");
$("#prev").onclick = () => page(offset - 50);
$("#next").onclick = () => page(offset + 50);
$("#notice").onclick = () => ($("#notice").hidden = true);
$("#refresh").onclick = action(async () => {
  $("#notice").hidden = true;
  await Promise.all([refresh(), addresses()]);
});
$("#unread").onclick = () => {
  onlyUnread = !onlyUnread;
  $("#unread").setAttribute("aria-pressed", onlyUnread);
  page(0);
};
$("#mark").onclick = action(() => mark(selected, !selected.unread));
$("#remove").onclick = action(async () => {
  if (!confirm("Permanently delete this message and its attachments?")) return;
  const target = selected;
  await request("messages/" + target.id, "DELETE");
  if (target === selected) resetReader();
  await refresh();
});
let timer;
$(".search input").oninput = () => {
  clearTimeout(timer);
  timer = setTimeout(() => page(0), 220);
};
resetReader();
addresses().catch(report);
refresh()
  .then(() => {
    if (LOCAL_DEMO && messages.length && !selected && innerWidth > 730)
      return openMessage(messages[0]);
  })
  .catch(report);
setInterval(() => {
  if (!document.hidden && !offset && !$("dialog[open]"))
    refresh().catch(report);
}, 30000);
if (LOCAL_DEMO) initTrial({ $, el, action });
