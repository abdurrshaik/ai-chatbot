import { auth, db } from "./firebase.js";
import {
  onAuthStateChanged,
  signOut,
} from "https://www.gstatic.com/firebasejs/12.10.0/firebase-auth.js";
import {
  collection,
  doc,
  setDoc,
  getDoc,
  deleteDoc,
  onSnapshot,
  query,
  orderBy,
  limit,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/12.10.0/firebase-firestore.js";

const WORKER_URL = "https://my-ai-chatbot-api.abdurrshaik09.workers.dev";
const VOICE_TOKEN_ENDPOINT = `${WORKER_URL}/voice-token`;
const LIVE_WS_BASE =
  "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained";
const LIVE_OUTPUT_SAMPLE_RATE = 24000;
const GUEST_HISTORY_KEY = "ai_astra_guest_chats_v1";
const GUEST_ACTIVE_KEY = "ai_astra_guest_active_id_v1";
const MAX_GUEST_CHATS = 40;
const MAX_GUEST_MESSAGES = 120;
const MAX_ATTACHED_IMAGES = 3;
const MAX_IMAGE_FILE_BYTES = 4 * 1024 * 1024;
const MAX_IMAGE_DIMENSION = 1600;
const IMAGE_OUTPUT_QUALITY = 0.85;

const sidebarEl = document.getElementById("sidebar");
const menuBtn = document.getElementById("menuBtn");
const newChatBtn = document.getElementById("newChatBtn");
const historyListEl = document.getElementById("historyList");
const chatAreaEl = document.getElementById("chatArea");
const welcomeScreenEl = document.getElementById("welcomeScreen");
const chatFormEl = document.getElementById("chatForm");
const promptInputEl = document.getElementById("promptInput");
const sendBtnEl = document.getElementById("sendBtn");
const attachBtnEl = document.getElementById("attachBtn");
const imageInputEl = document.getElementById("imageInput");
const attachmentPreviewEl = document.getElementById("attachmentPreview");

const userMenuBtn = document.getElementById("userMenuBtn");
const userDropdown = document.getElementById("userDropdown");
const userAvatarEl = document.getElementById("userAvatar");
const userNameEl = document.getElementById("userName");
const userEmailEl = document.getElementById("userEmail");
const authActionBtn = document.getElementById("authActionBtn");

const voiceBtnEl = document.getElementById("voiceBtn");
const voiceOverlayEl = document.getElementById("voiceOverlay");
const voiceCloseBtnEl = document.getElementById("voiceCloseBtn");
const voiceOrbEl = document.getElementById("voiceOrb");
const voiceStatusTextEl = document.getElementById("voiceStatusText");
const voiceSubTextEl = document.getElementById("voiceSubText");
const voiceMicToggleBtnEl = document.getElementById("voiceMicToggleBtn");
const voiceEndBtnEl = document.getElementById("voiceEndBtn");

let currentUser = null;
let currentChatId = null;
let currentMessages = [];
let pendingImages = [];
let isGenerating = false;
let unsubscribeHistory = null;

// Gemini Live voice state
let voiceSocket = null;
let voiceCaptureCtx = null;
let voiceCaptureSource = null;
let voiceCaptureProcessor = null;
let voiceCaptureStream = null;
let voicePlaybackCtx = null;
let voiceNextPlayTime = 0;
let voiceActiveSources = [];
let voiceSessionActive = false;
let voiceConnecting = false;
let voiceMicMuted = false;
let voiceSetupComplete = false;
let voiceStatusResetTimer = null;

function createChatId() {
  if (window.crypto && typeof window.crypto.randomUUID === "function") {
    return window.crypto.randomUUID();
  }
  return `chat_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sanitizeHttpUrl(url) {
  try {
    const parsed = new URL(String(url || "").trim());
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.href;
    }
  } catch {
    // Invalid URL
  }
  return null;
}

function formatMessageText(rawText) {
  const text = String(rawText || "");
  const codeBlockRegex = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g;
  let lastIndex = 0;
  let html = "";
  let match;

  while ((match = codeBlockRegex.exec(text)) !== null) {
    html += formatInlineMarkdown(text.slice(lastIndex, match.index));
    const lang = escapeHtml(match[1] || "code");
    const code = escapeHtml(match[2].replace(/\n$/, ""));
    html += `<pre class="code-block"><div class="code-lang">${lang}</div><code>${code}</code></pre>`;
    lastIndex = codeBlockRegex.lastIndex;
  }

  html += formatInlineMarkdown(text.slice(lastIndex));
  return html;
}

function formatInlineMarkdown(segment) {
  let out = escapeHtml(segment);
  out = out.replace(/`([^`\n]+)`/g, '<code class="inline-code">$1</code>');
  out = out.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/\n/g, "<br>");
  return out;
}

function normalizeImageItem(rawImage) {
  if (!rawImage || typeof rawImage !== "object") return null;
  const mimeType =
    typeof rawImage.mimeType === "string" &&
    rawImage.mimeType.startsWith("image/")
      ? rawImage.mimeType
      : "image/jpeg";
  const dataUrl =
    typeof rawImage.dataUrl === "string" &&
    rawImage.dataUrl.startsWith("data:image/")
      ? rawImage.dataUrl
      : typeof rawImage.data === "string" && rawImage.data.trim()
      ? rawImage.data.startsWith("data:image/")
        ? rawImage.data
        : `data:${mimeType};base64,${rawImage.data.trim()}`
      : "";
  if (!dataUrl) return null;
  return {
    name: typeof rawImage.name === "string" && rawImage.name ? rawImage.name : "image",
    mimeType,
    dataUrl,
  };
}

function getMessageImages(message) {
  if (!message || !Array.isArray(message.images)) return [];
  return message.images.map(normalizeImageItem).filter(Boolean);
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Could not read the selected image."));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Unsupported or corrupted image file."));
    img.src = src;
  });
}

async function prepareImageFile(file) {
  if (!file || !file.type.startsWith("image/")) {
    throw new Error("Please select a valid image file (PNG, JPG, WEBP, or GIF).");
  }
  if (file.size > MAX_IMAGE_FILE_BYTES) {
    throw new Error(`"${file.name}" is larger than 4 MB.`);
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  const img = await loadImageElement(rawDataUrl);

  const largestSide = Math.max(img.width || 0, img.height || 0);
  const scale =
    largestSide > MAX_IMAGE_DIMENSION ? MAX_IMAGE_DIMENSION / largestSide : 1;
  const targetWidth = Math.max(1, Math.round((img.width || 1) * scale));
  const targetHeight = Math.max(1, Math.round((img.height || 1) * scale));

  const outputMime =
    file.type === "image/png" || file.type === "image/webp"
      ? file.type
      : "image/jpeg";

  const canvas = document.createElement("canvas");
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Could not process image in this browser.");
  }

  if (outputMime === "image/jpeg") {
    ctx.fillStyle = "#0b0f17";
    ctx.fillRect(0, 0, targetWidth, targetHeight);
  }
  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

  const processedDataUrl =
    scale < 1 || outputMime !== file.type
      ? canvas.toDataURL(outputMime, IMAGE_OUTPUT_QUALITY)
      : rawDataUrl;

  return {
    name: file.name || "image",
    mimeType: outputMime,
    dataUrl: processedDataUrl,
  };
}

function renderAttachmentPreview() {
  if (!attachmentPreviewEl) return;

  if (pendingImages.length === 0) {
    attachmentPreviewEl.innerHTML = "";
    attachmentPreviewEl.classList.add("hidden");
    return;
  }

  attachmentPreviewEl.classList.remove("hidden");
  attachmentPreviewEl.innerHTML = "";

  pendingImages.forEach((img, index) => {
    const chip = document.createElement("div");
    chip.className = "attachment-chip";

    const thumb = document.createElement("img");
    thumb.src = img.dataUrl;
    thumb.alt = img.name;
    thumb.className = "attachment-thumb";

    const label = document.createElement("span");
    label.className = "attachment-name";
    label.textContent = img.name;

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "attachment-remove";
    removeBtn.setAttribute("aria-label", `Remove ${img.name}`);
    removeBtn.textContent = "×";
    removeBtn.addEventListener("click", () => {
      pendingImages.splice(index, 1);
      renderAttachmentPreview();
      updateSendButtonState();
    });

    chip.appendChild(thumb);
    chip.appendChild(label);
    chip.appendChild(removeBtn);
    attachmentPreviewEl.appendChild(chip);
  });
}

function clearPendingImages() {
  pendingImages = [];
  if (imageInputEl) {
    imageInputEl.value = "";
  }
  renderAttachmentPreview();
}

function updateSendButtonState() {
  if (!sendBtnEl || !promptInputEl) return;
  const hasText = promptInputEl.value.trim().length > 0;
  const hasImages = pendingImages.length > 0;
  sendBtnEl.disabled = isGenerating || (!hasText && !hasImages);
}

function autoResizeTextarea() {
  if (!promptInputEl) return;
  promptInputEl.style.height = "auto";
  promptInputEl.style.height = `${Math.min(promptInputEl.scrollHeight, 180)}px`;
}

function setWelcomeVisibility(show) {
  if (!welcomeScreenEl) return;
  welcomeScreenEl.classList.toggle("hidden", !show);
}

function clearRenderedMessages() {
  if (!chatAreaEl) return;
  Array.from(chatAreaEl.querySelectorAll(".message-row, .typing-row")).forEach(
    (el) => el.remove()
  );
}

function createMessageElement(message) {
  const isUser = message.role === "user";
  const row = document.createElement("div");
  row.className = `message-row ${isUser ? "user" : "assistant"}`;

  const avatar = document.createElement("div");
  avatar.className = `msg-avatar ${isUser ? "user" : "assistant"}`;
  avatar.textContent = isUser
    ? getUserInitials(currentUser)
    : "✦";

  const bubble = document.createElement("div");
  bubble.className = "msg-bubble";

  const images = getMessageImages(message);
  if (images.length > 0) {
    const gallery = document.createElement("div");
    gallery.className = "msg-images";
    images.forEach((img) => {
      const imgEl = document.createElement("img");
      imgEl.src = img.dataUrl;
      imgEl.alt = img.name;
      imgEl.className = "msg-image";
      imgEl.loading = "lazy";
      gallery.appendChild(imgEl);
    });
    bubble.appendChild(gallery);
  }

  if (message.text) {
    const bodyEl = document.createElement("div");
    bodyEl.className = "msg-text";
    bodyEl.innerHTML = isUser
      ? escapeHtml(message.text).replace(/\n/g, "<br>")
      : formatMessageText(message.text);
    bubble.appendChild(bodyEl);
  }

  if (!isUser && Array.isArray(message.sources) && message.sources.length > 0) {
    const sourcesWrap = document.createElement("div");
    sourcesWrap.className = "msg-sources";

    const sourcesTitle = document.createElement("div");
    sourcesTitle.className = "msg-sources-title";
    sourcesTitle.textContent = "Sources";
    sourcesWrap.appendChild(sourcesTitle);

    const sourcesList = document.createElement("div");
    sourcesList.className = "msg-sources-list";

    message.sources.forEach((src, idx) => {
      const safeUrl = sanitizeHttpUrl(src && src.url);
      if (!safeUrl) return;

      const link = document.createElement("a");
      link.href = safeUrl;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.className = "source-chip";
      link.textContent = `${idx + 1}. ${src.title || safeUrl}`;
      sourcesList.appendChild(link);
    });

    if (sourcesList.childElementCount > 0) {
      sourcesWrap.appendChild(sourcesList);
      bubble.appendChild(sourcesWrap);
    }
  }

  if (!isUser && message.metaNotice) {
    const noticeEl = document.createElement("div");
    noticeEl.className = "msg-notice";
    noticeEl.textContent = message.metaNotice;
    bubble.appendChild(noticeEl);
  }

  row.appendChild(avatar);
  row.appendChild(bubble);
  return row;
}

function renderMessages(messages) {
  clearRenderedMessages();
  const list = Array.isArray(messages) ? messages : [];
  setWelcomeVisibility(list.length === 0);

  list.forEach((msg) => {
    if (!msg || (!msg.text && getMessageImages(msg).length === 0)) return;
    chatAreaEl.appendChild(createMessageElement(msg));
  });

  scrollToBottom();
}

function appendMessageToView(message) {
  setWelcomeVisibility(false);
  chatAreaEl.appendChild(createMessageElement(message));
  scrollToBottom();
}

function showTypingIndicator() {
  removeTypingIndicator();
  setWelcomeVisibility(false);

  const row = document.createElement("div");
  row.className = "message-row assistant typing-row";
  row.id = "typingIndicator";

  const avatar = document.createElement("div");
  avatar.className = "msg-avatar assistant";
  avatar.textContent = "✦";

  const bubble = document.createElement("div");
  bubble.className = "msg-bubble";
  bubble.innerHTML = `<div class="typing-dots"><span></span><span></span><span></span></div>`;

  row.appendChild(avatar);
  row.appendChild(bubble);
  chatAreaEl.appendChild(row);
  scrollToBottom();
}

function removeTypingIndicator() {
  const el = document.getElementById("typingIndicator");
  if (el) el.remove();
}

function scrollToBottom() {
  if (!chatAreaEl) return;
  chatAreaEl.scrollTop = chatAreaEl.scrollHeight;
}

function getUserInitials(user) {
  if (!user) return "G";
  const label = (user.displayName || user.email || "U").trim();
  return label.charAt(0).toUpperCase() || "U";
}

function updateAuthUI(user) {
  if (!userAvatarEl || !userNameEl || !userEmailEl || !authActionBtn) return;

  if (user) {
    userAvatarEl.textContent = getUserInitials(user);
    userNameEl.textContent = user.displayName || "AI Astra User";
    userEmailEl.textContent = user.email || "Signed in";
    authActionBtn.textContent = "Sign out";
  } else {
    userAvatarEl.textContent = "G";
    userNameEl.textContent = "Guest User";
    userEmailEl.textContent = "Saved locally in browser";
    authActionBtn.textContent = "Sign in / Sign up";
  }
}

// =====================================
// GUEST LOCAL STORAGE HISTORY
// =====================================

function readGuestChats() {
  try {
    const raw = localStorage.getItem(GUEST_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((c) => c && typeof c.id === "string")
      .map((c) => ({
        id: c.id,
        title: typeof c.title === "string" && c.title.trim() ? c.title.trim() : "New chat",
        messages: Array.isArray(c.messages)
          ? c.messages.slice(-MAX_GUEST_MESSAGES).map((m) => ({
              role: m.role === "user" ? "user" : "assistant",
              text: typeof m.text === "string" ? m.text : "",
              images: getMessageImages(m),
              sources: Array.isArray(m.sources) ? m.sources : [],
              metaNotice: typeof m.metaNotice === "string" ? m.metaNotice : "",
            }))
          : [],
        updatedAt: typeof c.updatedAt === "number" ? c.updatedAt : Date.now(),
      }))
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
      .slice(0, MAX_GUEST_CHATS);
  } catch {
    return [];
  }
}

function writeGuestChats(chats) {
  try {
    localStorage.setItem(
      GUEST_HISTORY_KEY,
      JSON.stringify(chats.slice(0, MAX_GUEST_CHATS))
    );
  } catch {
    // Ignore storage quota errors
  }
}

function saveGuestMessagePair(chatId, userMessage, assistantMessage) {
  const chats = readGuestChats();
  const now = Date.now();
  const cleanUser = {
    role: "user",
    text: userMessage.text || "",
    images: getMessageImages(userMessage),
  };
  const cleanAssistant = {
    role: "assistant",
    text: assistantMessage.text || "",
    sources: Array.isArray(assistantMessage.sources) ? assistantMessage.sources : [],
    metaNotice:
      typeof assistantMessage.metaNotice === "string"
        ? assistantMessage.metaNotice
        : "",
  };

  let existing = chats.find((c) => c.id === chatId);
  if (!existing) {
    const derivedTitle =
      (cleanUser.text || "Image question").replace(/\s+/g, " ").slice(0, 42) ||
      "New chat";
    existing = {
      id: chatId,
      title: derivedTitle,
      messages: [],
      updatedAt: now,
    };
    chats.unshift(existing);
  } else {
    if (!existing.title || existing.title === "New chat") {
      existing.title =
        (cleanUser.text || "Image question").replace(/\s+/g, " ").slice(0, 42) ||
        "New chat";
    }
    existing.updatedAt = now;
  }

  existing.messages = [...existing.messages, cleanUser, cleanAssistant].slice(
    -MAX_GUEST_MESSAGES
  );

  chats.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  writeGuestChats(chats);
  try {
    localStorage.setItem(GUEST_ACTIVE_KEY, chatId);
  } catch {
    // Ignore storage errors
  }
  renderGuestHistorySidebar(chats);
}

function deleteGuestChat(chatId) {
  const remaining = readGuestChats().filter((c) => c.id !== chatId);
  writeGuestChats(remaining);

  if (currentChatId === chatId) {
    startNewChat();
  }
  renderGuestHistorySidebar(remaining);
}

function renderGuestHistorySidebar(chats = readGuestChats()) {
  if (!historyListEl) return;
  historyListEl.innerHTML = "";

  if (!chats.length) {
    historyListEl.innerHTML = `<div class="history-empty">No saved chats yet</div>`;
    return;
  }

  chats.forEach((chat) => {
    const item = document.createElement("div");
    item.className = `history-item${chat.id === currentChatId ? " active" : ""}`;

    const titleBtn = document.createElement("button");
    titleBtn.type = "button";
    titleBtn.className = "history-title-btn";
    titleBtn.textContent = chat.title || "New chat";
    titleBtn.title = chat.title || "New chat";
    titleBtn.addEventListener("click", () => {
      selectGuestChat(chat.id);
      closeSidebarOnMobile();
    });

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "history-delete-btn";
    delBtn.setAttribute("aria-label", "Delete chat");
    delBtn.title = "Delete chat";
    delBtn.textContent = "🗑";
    delBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      deleteGuestChat(chat.id);
    });

    item.appendChild(titleBtn);
    item.appendChild(delBtn);
    historyListEl.appendChild(item);
  });
}

function selectGuestChat(chatId) {
  const chats = readGuestChats();
  const found = chats.find((c) => c.id === chatId);
  if (!found) {
    startNewChat();
    return;
  }
  currentChatId = found.id;
  currentMessages = found.messages.map((m) => ({
    role: m.role,
    text: m.text,
    images: getMessageImages(m),
    sources: Array.isArray(m.sources) ? m.sources : [],
    metaNotice: typeof m.metaNotice === "string" ? m.metaNotice : "",
  }));
  try {
    localStorage.setItem(GUEST_ACTIVE_KEY, currentChatId);
  } catch {
    // Ignore storage errors
  }
  renderMessages(currentMessages);
  renderGuestHistorySidebar(chats);
}

// =====================================
// FIRESTORE HISTORY (SIGNED-IN USERS)
// =====================================

function subscribeUserHistory(uid) {
  unsubscribeUserHistory();

  const q = query(
    collection(db, "users", uid, "chats"),
    orderBy("updatedAt", "desc"),
    limit(40)
  );

  unsubscribeHistory = onSnapshot(
    q,
    (snapshot) => {
      const chats = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() || {};
        chats.push({
          id: docSnap.id,
          title:
            typeof data.title === "string" && data.title.trim()
              ? data.title.trim()
              : "New chat",
        });
      });
      renderFirestoreHistorySidebar(chats);
    },
    (err) => {
      console.error("History listener error:", err);
    }
  );
}

function unsubscribeUserHistory() {
  if (typeof unsubscribeHistory === "function") {
    unsubscribeHistory();
    unsubscribeHistory = null;
  }
}

function renderFirestoreHistorySidebar(chats) {
  if (!historyListEl) return;
  historyListEl.innerHTML = "";

  if (!chats.length) {
    historyListEl.innerHTML = `<div class="history-empty">No saved chats yet</div>`;
    return;
  }

  chats.forEach((chat) => {
    const item = document.createElement("div");
    item.className = `history-item${chat.id === currentChatId ? " active" : ""}`;

    const titleBtn = document.createElement("button");
    titleBtn.type = "button";
    titleBtn.className = "history-title-btn";
    titleBtn.textContent = chat.title || "New chat";
    titleBtn.title = chat.title || "New chat";
    titleBtn.addEventListener("click", async () => {
      await selectFirestoreChat(chat.id);
      closeSidebarOnMobile();
    });

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "history-delete-btn";
    delBtn.setAttribute("aria-label", "Delete chat");
    delBtn.title = "Delete chat";
    delBtn.textContent = "🗑";
    delBtn.addEventListener("click", async (e) => {
      e.stopPropagation();
      await deleteFirestoreChat(chat.id);
    });

    item.appendChild(titleBtn);
    item.appendChild(delBtn);
    historyListEl.appendChild(item);
  });
}

async function selectFirestoreChat(chatId) {
  if (!currentUser) return;
  try {
    const ref = doc(db, "users", currentUser.uid, "chats", chatId);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      startNewChat();
      return;
    }
    const data = snap.data() || {};
    currentChatId = snap.id;
    currentMessages = Array.isArray(data.messages)
      ? data.messages.map((m) => ({
          role: m.role === "user" ? "user" : "assistant",
          text: typeof m.text === "string" ? m.text : "",
          images: [],
          sources: Array.isArray(m.sources) ? m.sources : [],
          metaNotice: typeof m.metaNotice === "string" ? m.metaNotice : "",
        }))
      : [];
    renderMessages(currentMessages);
    highlightActiveHistoryItem();
  } catch (err) {
    console.error("Failed to open chat:", err);
  }
}

async function saveFirestoreMessagePair(chatId, userMessage, assistantMessage) {
  if (!currentUser) return;
  const cleanUser = {
    role: "user",
    text: userMessage.text || "",
  };
  const cleanAssistant = {
    role: "assistant",
    text: assistantMessage.text || "",
    sources: Array.isArray(assistantMessage.sources) ? assistantMessage.sources : [],
    metaNotice:
      typeof assistantMessage.metaNotice === "string"
        ? assistantMessage.metaNotice
        : "",
  };

  const ref = doc(db, "users", currentUser.uid, "chats", chatId);
  const snap = await getDoc(ref);

  let existingMessages = [];
  let title =
    (cleanUser.text || "Image question").replace(/\s+/g, " ").slice(0, 42) ||
    "New chat";

  if (snap.exists()) {
    const data = snap.data() || {};
    if (Array.isArray(data.messages)) {
      existingMessages = data.messages;
    }
    if (typeof data.title === "string" && data.title.trim()) {
      title = data.title.trim();
    }
  }

  const updatedMessages = [...existingMessages, cleanUser, cleanAssistant];

  await setDoc(
    ref,
    {
      title,
      messages: updatedMessages,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

async function deleteFirestoreChat(chatId) {
  if (!currentUser) return;
  try {
    await deleteDoc(doc(db, "users", currentUser.uid, "chats", chatId));
    if (currentChatId === chatId) {
      startNewChat();
    }
  } catch (err) {
    console.error("Failed to delete chat:", err);
  }
}

function highlightActiveHistoryItem() {
  if (!historyListEl) return;
  const chats = currentUser ? null : readGuestChats();
  if (!currentUser && chats) {
    renderGuestHistorySidebar(chats);
    return;
  }
  historyListEl.querySelectorAll(".history-item").forEach((el) => {
    el.classList.remove("active");
  });
}

function startNewChat() {
  currentChatId = createChatId();
  currentMessages = [];
  clearPendingImages();
  renderMessages([]);
  if (promptInputEl) {
    promptInputEl.value = "";
    autoResizeTextarea();
    promptInputEl.focus();
  }
  updateSendButtonState();
  if (!currentUser) {
    try {
      localStorage.removeItem(GUEST_ACTIVE_KEY);
    } catch {
      // Ignore storage errors
    }
    renderGuestHistorySidebar();
  } else {
    highlightActiveHistoryItem();
  }
}

function closeSidebarOnMobile() {
  if (window.innerWidth <= 768 && sidebarEl) {
    sidebarEl.classList.remove("open");
  }
}

// =====================================
// DATE, TIME & WEATHER CONTEXT (CITY-AWARE)
// =====================================

function getCurrentDateTimeString() {
  const now = new Date();
  return now.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });
}

function weatherCodeToText(code) {
  const map = {
    0: "Clear sky",
    1: "Mainly clear",
    2: "Partly cloudy",
    3: "Overcast",
    45: "Fog",
    48: "Depositing rime fog",
    51: "Light drizzle",
    53: "Moderate drizzle",
    55: "Dense drizzle",
    61: "Slight rain",
    63: "Moderate rain",
    65: "Heavy rain",
    71: "Slight snow",
    73: "Moderate snow",
    75: "Heavy snow",
    80: "Rain showers",
    81: "Moderate rain showers",
    82: "Violent rain showers",
    95: "Thunderstorm",
  };
  return map[code] || `Weather code ${code}`;
}

function extractRequestedCity(message) {
  const text = String(message || "").trim();
  if (!text) return null;

  const isWeatherQuery =
    /\b(weather|temperature|temp|rain|raining|forecast|climate|humidity|hot|cold)\b/i.test(
      text
    );
  if (!isWeatherQuery) return null;

  const stopWords = new Set([
    "today",
    "tomorrow",
    "now",
    "right now",
    "currently",
    "outside",
    "here",
    "there",
    "the weather",
    "a weather",
    "my",
    "local",
  ]);

  const patterns = [
    /\b(?:weather|temperature|temp|forecast|climate|humidity)\s+(?:in|at|for|of)\s+([a-zA-Z][a-zA-Z\s'-]{1,40}?)(?=[?.!,;:]|\s+(?:today|tomorrow|now|currently|please|pls|weather|temperature|forecast)\b|$)/i,
    /\b([a-zA-Z][a-zA-Z\s'-]{1,35}?)\s+(?:weather|temperature|temp|forecast|climate)\b/i,
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match && match[1]) {
      let candidate = match[1]
        .replace(
          /^(?:the|a|an|current|present|local|today's|todays|check|tell me|what is|what's)\s+/i,
          ""
        )
        .replace(/\s+(?:city|town|village|district|state|india)$/i, "")
        .trim();

      if (
        candidate.length >= 2 &&
        !stopWords.has(candidate.toLowerCase()) &&
        !/\b(weather|temperature|forecast|today|tomorrow|now)\b/i.test(candidate)
      ) {
        return candidate;
      }
    }
  }

  return null;
}

async function fetchOpenMeteoWeather(lat, lon, labelName, countryName = "") {
  const weatherRes = await fetch(
    `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(
      lat
    )}&longitude=${encodeURIComponent(
      lon
    )}&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m`
  );
  const weatherData = await weatherRes.json();
  const current = weatherData.current || {};

  return {
    location: countryName ? `${labelName}, ${countryName}` : labelName,
    latitude: Number(lat).toFixed(4),
    longitude: Number(lon).toFixed(4),
    temperatureC: current.temperature_2m,
    feelsLikeC: current.apparent_temperature,
    humidityPercent: current.relative_humidity_2m,
    windSpeedKmh: current.wind_speed_10m,
    condition: weatherCodeToText(current.weather_code),
  };
}

async function getWeatherForCity(cityName) {
  try {
    const geoRes = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
        cityName
      )}&count=5&language=en&format=json`
    );
    const geoData = await geoRes.json();
    const results = Array.isArray(geoData.results) ? geoData.results : [];
    if (!results.length) return null;

    const match =
      results.find((r) => /india/i.test(r.country || "")) || results[0];

    const placeParts = [match.name];
    if (match.admin2 && match.admin2 !== match.name) {
      placeParts.push(match.admin2);
    }
    if (match.admin1 && match.admin1 !== match.name) {
      placeParts.push(match.admin1);
    }

    return await fetchOpenMeteoWeather(
      match.latitude,
      match.longitude,
      placeParts.join(", "),
      match.country || ""
    );
  } catch {
    return null;
  }
}

async function getCurrentWeather(userMessage = "") {
  const requestedCity = extractRequestedCity(userMessage);
  if (requestedCity) {
    const cityWeather = await getWeatherForCity(requestedCity);
    if (cityWeather) {
      return cityWeather;
    }
  }

  return new Promise((resolve) => {
    if (!navigator.geolocation) {
      resolve({ status: "Geolocation not supported" });
      return;
    }

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const lat = pos.coords.latitude;
          const lon = pos.coords.longitude;

          let placeName = "Current Location";
          try {
            const geoRes = await fetch(
              `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=en`
            );
            const geo = await geoRes.json();
            placeName =
              geo.city ||
              geo.locality ||
              geo.principalSubdivision ||
              "Current Location";
          } catch {
            // Keep default place name
          }

          const weatherInfo = await fetchOpenMeteoWeather(lat, lon, placeName);
          resolve(weatherInfo);
        } catch {
          resolve({ status: "Weather lookup failed" });
        }
      },
      () => {
        resolve({ status: "Location permission denied or unavailable" });
      },
      { timeout: 6000 }
    );
  });
}

// =====================================
// TEXT & IMAGE CHAT REQUEST
// =====================================

async function sendPrompt(rawText) {
  const text = String(rawText || "").trim();
  const attachedImages = pendingImages.map((img) => ({ ...img }));

  if ((!text && attachedImages.length === 0) || isGenerating) return;

  if (!currentChatId) {
    currentChatId = createChatId();
  }

  isGenerating = true;
  updateSendButtonState();

  if (promptInputEl) {
    promptInputEl.value = "";
    autoResizeTextarea();
  }
  clearPendingImages();

  const userMsg = {
    role: "user",
    text,
    images: attachedImages,
  };
  currentMessages.push(userMsg);
  appendMessageToView(userMsg);
  showTypingIndicator();

  try {
    const historyPayload = currentMessages
      .slice(0, -1)
      .slice(-20)
      .map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        text: m.text || "",
      }))
      .filter((m) => m.text.trim().length > 0);

    const imagesPayload = attachedImages.map((img) => ({
      mimeType: img.mimeType,
      data: img.dataUrl,
    }));

    const [currentDateTime, weather] = await Promise.all([
      Promise.resolve(getCurrentDateTimeString()),
      getCurrentWeather(text),
    ]);

    const response = await fetch(`${WORKER_URL}/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        message: text,
        images: imagesPayload,
        history: historyPayload,
        currentDateTime,
        weather,
      }),
    });

    const data = await response.json();
    removeTypingIndicator();

    if (!response.ok) {
      throw new Error(data.error || `Server error (${response.status})`);
    }

    const replyText =
      typeof data.reply === "string" && data.reply.trim()
        ? data.reply.trim()
        : "Sorry, I could not generate a response.";

    const sources = Array.isArray(data.sources) ? data.sources : [];
    const metaNotice =
      typeof data.notice === "string" && data.notice.trim()
        ? data.notice.trim()
        : "";

    const assistantMsg = {
      role: "assistant",
      text: replyText,
      sources,
      metaNotice,
    };

    currentMessages.push(assistantMsg);
    appendMessageToView(assistantMsg);

    if (currentUser) {
      await saveFirestoreMessagePair(currentChatId, userMsg, assistantMsg);
    } else {
      saveGuestMessagePair(currentChatId, userMsg, assistantMsg);
    }
  } catch (err) {
    removeTypingIndicator();
    const errorMsg = {
      role: "assistant",
      text: `Error: ${err.message || "Unable to reach AI Astra server."}`,
      sources: [],
      metaNotice: "",
    };
    currentMessages.push(errorMsg);
    appendMessageToView(errorMsg);
  } finally {
    isGenerating = false;
    updateSendButtonState();
    if (promptInputEl) {
      promptInputEl.focus();
    }
  }
}

// =====================================
// GEMINI LIVE VOICE MODE
// =====================================

function setVoiceOrbState(state, statusLabel, subLabel = "") {
  if (voiceOrbEl) {
    voiceOrbEl.classList.remove("listening", "speaking", "thinking");
    if (state) {
      voiceOrbEl.classList.add(state);
    }
  }
  if (voiceStatusTextEl && statusLabel) {
    voiceStatusTextEl.textContent = statusLabel;
  }
  if (voiceSubTextEl && typeof subLabel === "string") {
    voiceSubTextEl.textContent = subLabel;
  }
}

function scheduleVoiceStatusReset(statusLabel, subLabel, delayMs = 1400) {
  if (voiceStatusResetTimer) {
    clearTimeout(voiceStatusResetTimer);
    voiceStatusResetTimer = null;
  }
  voiceStatusResetTimer = setTimeout(() => {
    voiceStatusResetTimer = null;
    if (!voiceSessionActive) return;
    if (voiceMicMuted) {
      setVoiceOrbState("", "Microphone muted", "Tap mic button to unmute");
    } else {
      setVoiceOrbState("listening", statusLabel, subLabel);
    }
  }, delayMs);
}

function float32ToPcm16Base64(float32Array) {
  const pcm16 = new Int16Array(float32Array.length);
  for (let i = 0; i < float32Array.length; i++) {
    const s = Math.max(-1, Math.min(1, float32Array[i]));
    pcm16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  const bytes = new Uint8Array(pcm16.buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function pcm16Base64ToFloat32(base64) {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const sampleCount = Math.floor(bytes.length / 2);
  const float32 = new Float32Array(sampleCount);
  const view = new DataView(bytes.buffer, bytes.byteOffset, sampleCount * 2);
  for (let i = 0; i < sampleCount; i++) {
    float32[i] = view.getInt16(i * 2, true) / 32768;
  }
  return float32;
}

async function ensureVoicePlaybackContext() {
  if (!voicePlaybackCtx) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    voicePlaybackCtx = new AudioCtx({ sampleRate: LIVE_OUTPUT_SAMPLE_RATE });
  }
  if (voicePlaybackCtx.state === "suspended") {
    await voicePlaybackCtx.resume();
  }
  return voicePlaybackCtx;
}

function stopVoicePlayback() {
  voiceActiveSources.forEach((src) => {
    try {
      src.stop();
    } catch {
      // Already stopped
    }
    try {
      src.disconnect();
    } catch {
      // Ignore disconnect errors
    }
  });
  voiceActiveSources = [];
  if (voicePlaybackCtx) {
    voiceNextPlayTime = voicePlaybackCtx.currentTime;
  } else {
    voiceNextPlayTime = 0;
  }
}

async function playPcm16AudioChunk(base64Audio) {
  if (!voiceSessionActive || !base64Audio) return;
  try {
    const ctx = await ensureVoicePlaybackContext();
    const samples = pcm16Base64ToFloat32(base64Audio);
    if (!samples.length) return;

    const buffer = ctx.createBuffer(1, samples.length, LIVE_OUTPUT_SAMPLE_RATE);
    buffer.copyToChannel(samples, 0);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);

    const now = ctx.currentTime;
    if (voiceNextPlayTime < now) {
      voiceNextPlayTime = now + 0.02;
    }
    source.start(voiceNextPlayTime);
    voiceNextPlayTime += buffer.duration;

    voiceActiveSources.push(source);
    source.onended = () => {
      voiceActiveSources = voiceActiveSources.filter((s) => s !== source);
      if (
        voiceSessionActive &&
        voiceActiveSources.length === 0 &&
        !voiceStatusResetTimer
      ) {
        if (voiceMicMuted) {
          setVoiceOrbState("", "Microphone muted", "Tap mic button to unmute");
        } else {
          setVoiceOrbState("listening", "Listening...", "Speak naturally to AI Astra");
        }
      }
    };

    setVoiceOrbState("speaking", "AI Astra speaking...", "Tap End to finish");
  } catch (err) {
    console.error("Voice playback error:", err);
  }
}

async function startMicrophoneStream() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    throw new Error("Microphone access is not supported in this browser.");
  }

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      channelCount: 1,
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
    video: false,
  });
  voiceCaptureStream = stream;

  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  const ctx = new AudioCtx();
  if (ctx.state === "suspended") {
    await ctx.resume();
  }
  voiceCaptureCtx = ctx;

  const inputSampleRate = ctx.sampleRate || 48000;
  const source = ctx.createMediaStreamSource(stream);
  voiceCaptureSource = source;

  const processor = ctx.createScriptProcessor(4096, 1, 1);
  voiceCaptureProcessor = processor;

  processor.onaudioprocess = (event) => {
    if (
      !voiceSessionActive ||
      !voiceSetupComplete ||
      voiceMicMuted ||
      !voiceSocket ||
      voiceSocket.readyState !== WebSocket.OPEN
    ) {
      return;
    }

    const inputData = event.inputBuffer.getChannelData(0);
    const base64Pcm = float32ToPcm16Base64(inputData);

    try {
      voiceSocket.send(
        JSON.stringify({
          realtimeInput: {
            mediaChunks: [
              {
                mimeType: `audio/pcm;rate=${inputSampleRate}`,
                data: base64Pcm,
              },
            ],
          },
        })
      );
    } catch (err) {
      console.error("Failed sending mic audio:", err);
    }
  };

  source.connect(processor);
  processor.connect(ctx.destination);
}

async function decodeIncomingSocketData(rawData) {
  if (typeof rawData === "string") {
    return rawData;
  }
  if (rawData instanceof Blob) {
    return await rawData.text();
  }
  if (rawData instanceof ArrayBuffer) {
    return new TextDecoder().decode(rawData);
  }
  if (ArrayBuffer.isView(rawData)) {
    return new TextDecoder().decode(rawData);
  }
  return "";
}

async function handleLiveServerMessage(rawData) {
  let msg;
  try {
    const textPayload = await decodeIncomingSocketData(rawData);
    if (!textPayload) return;
    msg = JSON.parse(textPayload);
  } catch {
    return;
  }

  if (msg.setupComplete) {
    voiceSetupComplete = true;
    try {
      await startMicrophoneStream();
      setVoiceOrbState("listening", "Listening...", "Speak naturally to AI Astra");
    } catch (err) {
      setVoiceOrbState("", "Microphone error", err.message || "Allow mic permission");
    }
    return;
  }

  if (msg.serverContent) {
    if (msg.serverContent.interrupted) {
      stopVoicePlayback();
      if (!voiceMicMuted) {
        setVoiceOrbState("listening", "Listening...", "Interrupted — go ahead");
      }
      return;
    }

    const parts = msg.serverContent.modelTurn?.parts;
    if (Array.isArray(parts)) {
      for (const part of parts) {
        if (
          part.inlineData &&
          typeof part.inlineData.data === "string" &&
          String(part.inlineData.mimeType || "").startsWith("audio/pcm")
        ) {
          await playPcm16AudioChunk(part.inlineData.data);
        }
      }
    }

    if (msg.serverContent.turnComplete && voiceActiveSources.length === 0) {
      if (voiceMicMuted) {
        setVoiceOrbState("", "Microphone muted", "Tap mic button to unmute");
      } else {
        setVoiceOrbState("listening", "Listening...", "Speak naturally to AI Astra");
      }
    }
  }
}

async function startVoiceSession() {
  if (voiceSessionActive || voiceConnecting) return;

  voiceConnecting = true;
  voiceMicMuted = false;
  voiceSetupComplete = false;
  if (voiceMicToggleBtnEl) {
    voiceMicToggleBtnEl.classList.remove("muted");
    voiceMicToggleBtnEl.textContent = "🎤";
    voiceMicToggleBtnEl.title = "Mute microphone";
  }

  if (voiceOverlayEl) {
    voiceOverlayEl.classList.remove("hidden");
  }
  setVoiceOrbState("thinking", "Connecting to Gemini Live...", "Requesting voice token");

  try {
    await ensureVoicePlaybackContext();

    const tokenRes = await fetch(VOICE_TOKEN_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
    });
    const tokenData = await tokenRes.json().catch(() => ({}));

    if (!tokenRes.ok || !tokenData.token) {
      throw new Error(tokenData.error || "Could not get voice token.");
    }

    const wsUrl = `${LIVE_WS_BASE}?access_token=${encodeURIComponent(
      tokenData.token
    )}`;
    const socket = new WebSocket(wsUrl);
    voiceSocket = socket;

    socket.onopen = () => {
      voiceSessionActive = true;
      voiceConnecting = false;
      setVoiceOrbState("thinking", "Starting voice session...", "Setting up live audio");

      const setupPayload = {
        setup: {
          model: tokenData.model || "models/gemini-3.8-live",
          generationConfig: {
            responseModalities: ["AUDIO"],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName: "Aoede",
                },
              },
            },
          },
          systemInstruction: {
            parts: [
              {
                text: "You are AI Astra, a helpful, friendly, and concise voice assistant. Speak naturally in clear, easy-to-follow sentences.",
              },
            ],
          },
        },
      };
      socket.send(JSON.stringify(setupPayload));
    };

    socket.onmessage = (event) => {
      handleLiveServerMessage(event.data);
    };

    socket.onerror = (err) => {
      console.error("Gemini Live WebSocket error:", err);
      if (voiceSessionActive) {
        setVoiceOrbState("", "Connection issue", "Voice stream interrupted");
      }
    };

    socket.onclose = (event) => {
      console.log("Gemini Live WebSocket closed:", event.code, event.reason);
      const wasActive = voiceSessionActive;
      cleanupVoiceResources();
      if (wasActive && voiceOverlayEl && !voiceOverlayEl.classList.contains("hidden")) {
        setVoiceOrbState("", "Voice session ended", "Tap Close or mic button to restart");
      }
    };
  } catch (err) {
    console.error("Failed to start voice session:", err);
    cleanupVoiceResources();
    setVoiceOrbState(
      "",
      "Could not start voice mode",
      err.message || "Please check microphone & connection"
    );
  } finally {
    voiceConnecting = false;
  }
}

function cleanupVoiceResources() {
  voiceSessionActive = false;
  voiceConnecting = false;
  voiceSetupComplete = false;

  if (voiceStatusResetTimer) {
    clearTimeout(voiceStatusResetTimer);
    voiceStatusResetTimer = null;
  }

  stopVoicePlayback();

  if (voiceCaptureProcessor) {
    try {
      voiceCaptureProcessor.disconnect();
      voiceCaptureProcessor.onaudioprocess = null;
    } catch {
      // Ignore cleanup errors
    }
    voiceCaptureProcessor = null;
  }

  if (voiceCaptureSource) {
    try {
      voiceCaptureSource.disconnect();
    } catch {
      // Ignore cleanup errors
    }
    voiceCaptureSource = null;
  }

  if (voiceCaptureStream) {
    voiceCaptureStream.getTracks().forEach((track) => track.stop());
    voiceCaptureStream = null;
  }

  if (voiceCaptureCtx) {
    voiceCaptureCtx.close().catch(() => {});
    voiceCaptureCtx = null;
  }

  if (voiceSocket) {
    try {
      voiceSocket.onopen = null;
      voiceSocket.onmessage = null;
      voiceSocket.onerror = null;
      voiceSocket.onclose = null;
      if (
        voiceSocket.readyState === WebSocket.OPEN ||
        voiceSocket.readyState === WebSocket.CONNECTING
      ) {
        voiceSocket.close();
      }
    } catch {
      // Ignore close errors
    }
    voiceSocket = null;
  }
}

function stopVoiceSession() {
  cleanupVoiceResources();
  if (voiceOverlayEl) {
    voiceOverlayEl.classList.add("hidden");
  }
  setVoiceOrbState("", "Listening...", "Speak naturally to AI Astra");
}

function toggleVoiceMute() {
  if (!voiceSessionActive) return;
  voiceMicMuted = !voiceMicMuted;

  if (voiceMicToggleBtnEl) {
    voiceMicToggleBtnEl.classList.toggle("muted", voiceMicMuted);
    voiceMicToggleBtnEl.textContent = voiceMicMuted ? "🔇" : "🎤";
    voiceMicToggleBtnEl.title = voiceMicMuted ? "Unmute microphone" : "Mute microphone";
  }

  if (voiceMicMuted) {
    setVoiceOrbState("", "Microphone muted", "Tap mic button to unmute");
  } else {
    setVoiceOrbState("listening", "Listening...", "Speak naturally to AI Astra");
  }
}

// =====================================
// EVENT LISTENERS & AUTH LIFECYCLE
// =====================================

if (menuBtn && sidebarEl) {
  menuBtn.addEventListener("click", () => {
    sidebarEl.classList.toggle("open");
  });
}

document.addEventListener("click", (e) => {
  if (
    window.innerWidth <= 768 &&
    sidebarEl &&
    sidebarEl.classList.contains("open") &&
    !sidebarEl.contains(e.target) &&
    menuBtn &&
    !menuBtn.contains(e.target)
  ) {
    sidebarEl.classList.remove("open");
  }

  if (
    userDropdown &&
    !userDropdown.classList.contains("hidden") &&
    !userDropdown.contains(e.target) &&
    userMenuBtn &&
    !userMenuBtn.contains(e.target)
  ) {
    userDropdown.classList.add("hidden");
  }
});

if (newChatBtn) {
  newChatBtn.addEventListener("click", () => {
    startNewChat();
    closeSidebarOnMobile();
  });
}

if (userMenuBtn && userDropdown) {
  userMenuBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    userDropdown.classList.toggle("hidden");
  });
}

if (authActionBtn) {
  authActionBtn.addEventListener("click", async () => {
    if (userDropdown) {
      userDropdown.classList.add("hidden");
    }
    if (currentUser) {
      try {
        await signOut(auth);
      } catch (err) {
        console.error("Sign out error:", err);
      }
    } else {
      window.location.href = "auth.html";
    }
  });
}

if (attachBtnEl && imageInputEl) {
  attachBtnEl.addEventListener("click", () => {
    if (isGenerating) return;
    imageInputEl.click();
  });

  imageInputEl.addEventListener("change", async (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;

    const availableSlots = MAX_ATTACHED_IMAGES - pendingImages.length;
    if (availableSlots <= 0) {
      appendMessageToView({
        role: "assistant",
        text: `You can attach up to ${MAX_ATTACHED_IMAGES} images per message.`,
      });
      imageInputEl.value = "";
      return;
    }

    for (const file of files.slice(0, availableSlots)) {
      try {
        const prepared = await prepareImageFile(file);
        pendingImages.push(prepared);
      } catch (err) {
        appendMessageToView({
          role: "assistant",
          text: `Image error: ${err.message || "Could not attach image."}`,
        });
      }
    }

    renderAttachmentPreview();
    updateSendButtonState();
    imageInputEl.value = "";
  });
}

if (promptInputEl) {
  promptInputEl.addEventListener("input", () => {
    autoResizeTextarea();
    updateSendButtonState();
  });

  promptInputEl.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (!sendBtnEl || !sendBtnEl.disabled) {
        sendPrompt(promptInputEl.value);
      }
    }
  });
}

if (chatFormEl) {
  chatFormEl.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!promptInputEl) return;
    sendPrompt(promptInputEl.value);
  });
}

document.querySelectorAll(".prompt-card").forEach((card) => {
  card.addEventListener("click", () => {
    const prompt = card.getAttribute("data-prompt") || "";
    if (!prompt) return;
    if (promptInputEl) {
      promptInputEl.value = prompt;
      autoResizeTextarea();
      updateSendButtonState();
    }
    sendPrompt(prompt);
  });
});

if (voiceBtnEl) {
  voiceBtnEl.addEventListener("click", () => {
    startVoiceSession();
  });
}

if (voiceCloseBtnEl) {
  voiceCloseBtnEl.addEventListener("click", () => {
    stopVoiceSession();
  });
}

if (voiceEndBtnEl) {
  voiceEndBtnEl.addEventListener("click", () => {
    stopVoiceSession();
  });
}

if (voiceMicToggleBtnEl) {
  voiceMicToggleBtnEl.addEventListener("click", () => {
    toggleVoiceMute();
  });
}

window.addEventListener("beforeunload", () => {
  cleanupVoiceResources();
});

onAuthStateChanged(auth, (user) => {
  currentUser = user || null;
  updateAuthUI(currentUser);
  currentChatId = createChatId();
  currentMessages = [];
  clearPendingImages();
  renderMessages([]);
  updateSendButtonState();

  if (currentUser) {
    renderFirestoreHistorySidebar([]);
    subscribeUserHistory(currentUser.uid);
  } else {
    unsubscribeUserHistory();
    renderGuestHistorySidebar();
  }
});


