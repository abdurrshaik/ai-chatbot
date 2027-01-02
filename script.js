import { auth, db } from "./firebase.js";

import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut,
  updateProfile,
  GoogleAuthProvider,
  signInWithPopup,
} from "https://www.gstatic.com/firebasejs/13.1.0/firebase-auth.js";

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
} from "https://www.gstatic.com/firebasejs/13.1.0/firebase-firestore.js";

// =====================================
// CONFIGURATION
// =====================================

const WORKER_URL =
  "https://my-ai-chatbot-api.abdurrshaik.workers.dev";

const VOICE_TOKEN_ENDPOINT = `${WORKER_URL}/voice-token`;
const TITLE_ENDPOINT = `${WORKER_URL}/generate-title`;


const LIVE_INPUT_SAMPLE_RATE = 16000;
const LIVE_WS_BASE =
  "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained";
const LIVE_OUTPUT_SAMPLE_RATE = 24000;

const GUEST_HISTORY_KEY = "ai_astra_guest_chats_v1";
const GUEST_ACTIVE_KEY = "ai_astra_guest_active_id_v1";

const MAX_GUEST_CHATS = 40;
const MAX_GUEST_MESSAGES = 120;

// Guest account limits
const GUEST_QUESTION_LIMIT = 10;
const GUEST_CHAT_LIMIT = 5;
const MAX_ATTACHED_IMAGES = 3;
const MAX_IMAGE_FILE_BYTES = 4 * 1024 * 1024;
const MAX_IMAGE_DIMENSION = 1600;
const IMAGE_OUTPUT_QUALITY = 0.85;

// =====================================
// AI ASTRA GENERATED IMAGE STORAGE
// IndexedDB - Free browser storage
// =====================================

const IMAGE_DB_NAME = "AI_ASTRA_IMAGE_STORAGE";
const IMAGE_DB_VERSION = 1;
const IMAGE_STORE_NAME = "generatedImages";

let imageDatabasePromise = null;

// Open or create the IndexedDB database.
function openImageDatabase() {
  if (imageDatabasePromise) {
    return imageDatabasePromise;
  }

  imageDatabasePromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(
      IMAGE_DB_NAME,
      IMAGE_DB_VERSION
    );

    request.onupgradeneeded = () => {
      const database = request.result;

      if (!database.objectStoreNames.contains(IMAGE_STORE_NAME)) {
        database.createObjectStore(
          IMAGE_STORE_NAME,
          { keyPath: "key" }
        );
      }
    };

    request.onsuccess = () => {
      resolve(request.result);
    };

    request.onerror = () => {
      imageDatabasePromise = null;

      reject(
        request.error || new Error("Could not open image storage.")
      );
    };
  });

  return imageDatabasePromise;
}

// Save a generated image in IndexedDB.
async function saveGeneratedImageToDB(key, imageData) {
  if (
    typeof imageData !== "string" ||
    !imageData.startsWith("data:image/")
  ) {
    throw new Error("Invalid generated image data.");
  }

  const imageBlob = await fetch(imageData).then((response) => {
    if (!response.ok) {
      throw new Error("Could not convert generated image.");
    }

    return response.blob();
  });

  const database = await openImageDatabase();

  return new Promise((resolve, reject) => {
    const transaction = database.transaction(
      IMAGE_STORE_NAME,
      "readwrite"
    );

    transaction.objectStore(IMAGE_STORE_NAME).put({
      key,
      blob: imageBlob,
      savedAt: Date.now(),
    });

    transaction.oncomplete = () => resolve(true);

    transaction.onerror = () => {
      reject(
        transaction.error ||
        new Error("Could not save generated image.")
      );
    };

    transaction.onabort = () => {
      reject(
        transaction.error ||
        new Error("Image storage transaction was aborted.")
      );
    };
  });
}

// Retrieve a generated image from IndexedDB.
async function loadGeneratedImageFromDB(key) {
  if (!key) return null;

  const database = await openImageDatabase();

  return new Promise((resolve, reject) => {
    const transaction = database.transaction(
      IMAGE_STORE_NAME,
      "readonly"
    );

    const request = transaction
      .objectStore(IMAGE_STORE_NAME)
      .get(key);

    request.onsuccess = () => {
      const record = request.result;

      if (!record || !record.blob) {
        resolve(null);
        return;
      }

      resolve(URL.createObjectURL(record.blob));
    };

    request.onerror = () => {
      reject(
        request.error ||
        new Error("Could not retrieve generated image.")
      );
    };
  });
}

// Restore generated images for messages loaded from chat history.
// The temporary object URLs are created only in memory and are never saved
// to Firestore or localStorage.
async function hydrateGeneratedImages(messages) {
  if (!Array.isArray(messages)) return;

  await Promise.all(
    messages.map(async (message) => {
      if (
        message?.role !== "assistant" ||
        !message.generatedImageKey
      ) {
        return;
      }

      try {
        message.generatedImageUrl =
          await loadGeneratedImageFromDB(message.generatedImageKey);
      } catch (error) {
        console.warn(
          "Could not restore a generated image:",
          error
        );
        message.generatedImageUrl = null;
      }
    })
  );
}

// =====================================
// HTML ELEMENTS
// =====================================

// Sidebar
const appEl = document.querySelector(".app");
const sidebarEl = document.querySelector(".sidebar");
const sidebarToggleBtn = document.getElementById("sidebarToggle");
const newChatBtn = document.getElementById("newChatBtn");
const chatHistoryEl = document.getElementById("chatHistory");

// Header
const headerProfileBtn = document.getElementById("headerProfileBtn");
const sidebarProfileBtn = document.getElementById("sidebarProfileBtn");
const openSignInBtn = document.getElementById("openSignInBtn");
const openLoginBtn = document.getElementById("openLoginBtn");

// Authentication
const authModal = document.getElementById("authModal");
const authForm = document.getElementById("authForm");
const authFullNameGroup = document.getElementById("authFullNameGroup");
const authFullName = document.getElementById("authFullName");
const authEmail = document.getElementById("authEmail");
const authPassword = document.getElementById("authPassword");
const authTitle = document.getElementById("authTitle");
const authDescription = document.getElementById("authDescription");
const authStatus = document.getElementById("authStatus");
const loggedOutView = document.getElementById("loggedOutView");
const loggedInView = document.getElementById("loggedInView");
const authUserEmail = document.getElementById("userEmail");
const signUpBtn = document.getElementById("signUpBtn");
const loginBtn = document.getElementById("loginBtn");
const logoutBtn = document.getElementById("logoutBtn");
const googleSignInBtn = document.getElementById("googleSignInBtn");
const closeAuthBtn = document.getElementById("closeAuthBtn");

// Profile
const profileModal = document.getElementById("profileModal");
const profileCloseBtn = document.getElementById("profileCloseBtn");
const profileAvatar = document.getElementById("profileAvatar");
const profileName = document.getElementById("profileName");
const profileEmail = document.getElementById("profileEmail");
const profileStatus = document.getElementById("profileStatus");
const openSettingsBtn = document.getElementById("openSettingsBtn");
const profileLogoutBtn = document.getElementById("profileLogoutBtn");

// New Settings and Account Profile screens
const settingsModal = document.getElementById("settingsModal");
const settingsBackBtn = document.getElementById("settingsBackBtn");
const settingsAccountBtn = document.getElementById("settingsAccountBtn");
const settingsAccountName = document.getElementById("settingsAccountName");
const settingsAccountEmail = document.getElementById("settingsAccountEmail");

const accountProfileModal = document.getElementById("accountProfileModal");
const accountProfileBackBtn = document.getElementById("accountProfileBackBtn");
const accountProfileAvatar = document.getElementById("accountProfileAvatar");
const accountProfileName = document.getElementById("accountProfileName");
const accountProfileEmail = document.getElementById("accountProfileEmail");
const accountProfilePhone = document.getElementById("accountProfilePhone");
const accountProfileAge = document.getElementById("accountProfileAge");
const accountProfileLogoutBtn = document.getElementById("accountProfileLogoutBtn");
const accountProfileStatus = document.getElementById("accountProfileStatus");

const editProfilePhotoBtn = document.getElementById("editProfilePhotoBtn");
const profilePhotoInput = document.getElementById("profilePhotoInput");
const editAgeBtn = document.getElementById("editAgeBtn");
const editPhoneBtn = document.getElementById("editPhoneBtn");

const switchAccountModal = document.getElementById("switchAccountModal");
const switchAccountBackBtn = document.getElementById("switchAccountBackBtn");
const switchAccountList = document.getElementById("switchAccountList");

const settingsSubpage = document.getElementById("settingsSubpage");
const settingsSubpageBackBtn = document.getElementById("settingsSubpageBackBtn");
const settingsSubpageTitle = document.getElementById("settingsSubpageTitle");
const settingsSubpageContent = document.getElementById("settingsSubpageContent");

const settingsInfoBtn = document.getElementById("settingsInfoBtn");
const settingsInfoMenu = document.getElementById("settingsInfoMenu");
const switchAccountBtn = document.getElementById("switchAccountBtn");
const profileSwitchAccountBtn = document.getElementById("profileSwitchAccountBtn");
const customizeAstraBtn = document.getElementById("customizeAstraBtn");
const settingsSearchInput = document.getElementById("settingsSearchInput");

// Chat
const messagesEl = document.getElementById("messages");
const welcomeEl = document.getElementById("welcome");
const chatForm = document.getElementById("chatForm");
const userInput = document.getElementById("userInput");
const sendBtn = chatForm?.querySelector('button[type="submit"]');

// Attachments
const attachBtn = document.getElementById("attachBtn");
const attachmentMenu = document.getElementById("attachmentMenu");
const cameraOption = document.getElementById("cameraOption");
const photosOption = document.getElementById("photosOption");
const filesOption = document.getElementById("filesOption");

const cameraInput = document.getElementById("cameraInput");
const photosInput = document.getElementById("photosInput");
const filesInput = document.getElementById("filesInput");

// Voice
const openVoiceBtn = document.getElementById("openVoiceBtn");
const voiceOverlay = document.getElementById("voiceOverlay");
const voiceCloseBtn = document.getElementById("voiceCloseBtn");
const voiceStatus = document.getElementById("voiceStatus");
const voiceOrb = document.getElementById("voiceOrb");
const voiceStartBtn = document.getElementById("voiceStartBtn");
const voiceMuteBtn = document.getElementById("voiceMuteBtn");
const voiceStopBtn = document.getElementById("voiceStopBtn");

// =====================================
// APPLICATION STATE
// =====================================

let currentUser = null;
let currentChatId = null;
let currentMessages = [];

let pendingImages = [];
// =====================================
// AI ASTRA IMAGE GENERATION STATE
// =====================================

let imageModeActive = false;
let imageModeIndicator = null;

let isGenerating = false;
let activeChatController = null;
let unsubscribeHistory = null;

// Voice state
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

// Attachment preview
let attachmentPreviewEl = null;

// =====================================
// AI ASTRA GLOBAL THEME CONTROLLER
// =====================================

const ASTRA_THEME_KEY = "ai_astra_theme";


function applyAstraTheme(theme) {
  const selectedTheme = theme === "light" ? "light" : "dark";

  document.documentElement.setAttribute(
    "data-theme",
    selectedTheme
  );

  localStorage.setItem(ASTRA_THEME_KEY, selectedTheme);

  // Automatically switch all AI Astra logos
  const logoFile = selectedTheme === "light"
    ? "./astra-rounded-light.png?v=4"
    : "./astra-rounded-dark.png?v=4";

  document.querySelectorAll(
    ".logo-image, .header-logo, .auth-logo"
  ).forEach(logo => {
    logo.src = logoFile;
  });

  // Switch browser icons
  document.querySelectorAll(
    'link[rel="icon"], link[rel="shortcut icon"], link[rel="apple-touch-icon"]'
  ).forEach(icon => {
    icon.href = logoFile;
    icon.type = "image/jpeg";
  });
}


function loadAstraTheme() {
  const savedTheme = localStorage.getItem(ASTRA_THEME_KEY) || "dark";

  applyAstraTheme(savedTheme);
}

// Load the saved theme
loadAstraTheme();

// =====================================
// GENERAL HELPERS
// =====================================

function createChatId() {
  if (window.crypto?.randomUUID) {
    return window.crypto.randomUUID();
  }

  return `chat_${Date.now()}_${Math.random()
    .toString(36)
    .slice(2, 10)}`;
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

    if (
      parsed.protocol === "https:" ||
      parsed.protocol === "http:"
    ) {
      return parsed.href;
    }
  } catch {
    // Invalid URL
  }

  return null;
}

function getUserInitials(user) {
  if (!user) return "G";

  const label = (
    user.displayName ||
    user.email ||
    "U"
  ).trim();

  return label.charAt(0).toUpperCase() || "U";
}

// =====================================
// GEMINI CHAT TITLE GENERATION
// =====================================

async function generateChatTitle(messages) {
  const conversation = messages
    .slice(-16)
    .map((message) => {
      const role =
        message.role === "user" ? "User" : "AI Astra";

      const text =
        message.text?.trim() ||
        (message.role === "user"
          ? "User shared an image."
          : "");

      return `${role}: ${text.slice(0, 800)}`;
    })
    .join("\n\n");

  const controller = new AbortController();

  const timeoutId = setTimeout(
    () => controller.abort(),
    25000
  );

  try {
    const response = await fetch(TITLE_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ conversation }),
      signal: controller.signal,
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(
        data.error || "Gemini title generation failed."
      );
    }

    const title = String(data.title || "")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/^["']|["']$/g, "");
        if (!title) {
      throw new Error("Gemini returned an empty title.");
    }

    return title.slice(0, 80);

  } finally {
    clearTimeout(timeoutId);
  }
}

// Fallback title if Gemini is unavailable.
function createFallbackChatTitle(userMessage) {
  return (
    (userMessage.text || "Image question")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 42) || "Image question"
  );
}

// =====================================
// MARKDOWN FORMATTING
// =====================================

function formatMessageText(rawText) {
  const text = String(rawText || "");

  // Use Marked and DOMPurify when available.
  if (
    window.marked &&
    typeof window.DOMPurify?.sanitize === "function"
  ) {
    try {
      const html = window.marked.parse(text);

      return window.DOMPurify.sanitize(html, {
        USE_PROFILES: { html: true },
      });
    } catch (error) {
      console.error("Markdown error:", error);
    }
  }

  // Safe fallback
  return escapeHtml(text).replace(/\n/g, "<br>");
}

// =====================================
// IMAGE PROCESSING
// =====================================

function normalizeImageItem(image) {
  if (!image || typeof image !== "object") {
    return null;
  }

  const mimeType =
    typeof image.mimeType === "string" &&
    image.mimeType.startsWith("image/")
      ? image.mimeType
      : "image/jpeg";

  let dataUrl = "";

  if (
    typeof image.dataUrl === "string" &&
    image.dataUrl.startsWith("data:image/")
  ) {
    dataUrl = image.dataUrl;
  } else if (
    typeof image.data === "string" &&
    image.data.trim()
  ) {
    dataUrl = image.data.startsWith("data:image/")
      ? image.data
      : `data:${mimeType};base64,${image.data}`;
  }

  if (!dataUrl) return null;

  return {
    name: image.name || "image",
    mimeType,
    dataUrl,
  };
}

function getMessageImages(message) {
  if (!Array.isArray(message?.images)) {
    return [];
  }

  return message.images
    .map(normalizeImageItem)
    .filter(Boolean);
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => {
      resolve(String(reader.result || ""));
    };

    reader.onerror = () => {
      reject(new Error("Could not read the image."));
    };

    reader.readAsDataURL(file);
  });
}

function loadImageElement(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();

    img.onload = () => resolve(img);

    img.onerror = () => {
      reject(new Error("Unsupported image file."));
    };

    img.src = src;
  });
}

async function prepareImageFile(file) {
  if (!file || !file.type.startsWith("image/")) {
    throw new Error("Please select an image file.");
  }

  if (file.size > MAX_IMAGE_FILE_BYTES) {
    throw new Error(
      `"${file.name}" is larger than 4 MB.`
    );
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  const img = await loadImageElement(rawDataUrl);

  const largestSide = Math.max(
    img.width,
    img.height
  );

  const scale =
    largestSide > MAX_IMAGE_DIMENSION
      ? MAX_IMAGE_DIMENSION / largestSide
      : 1;

  const width = Math.max(
    1,
    Math.round(img.width * scale)
  );

  const height = Math.max(
    1,
    Math.round(img.height * scale)
  );

  const outputMime =
    file.type === "image/png" ||
    file.type === "image/webp"
      ? file.type
      : "image/jpeg";

  const canvas = document.createElement("canvas");

  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext("2d");

  if (!ctx) {
    throw new Error("Image processing failed.");
  }

  if (outputMime === "image/jpeg") {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
  }

  ctx.drawImage(img, 0, 0, width, height);

  const dataUrl =
    scale < 1 || outputMime !== file.type
      ? canvas.toDataURL(
          outputMime,
          IMAGE_OUTPUT_QUALITY
        )
      : rawDataUrl;

  return {
    name: file.name || "image",
    mimeType: outputMime,
    dataUrl,
  };
}

// =====================================
// ATTACHMENT PREVIEW
// =====================================

function createAttachmentPreview() {
  if (attachmentPreviewEl) return;

  attachmentPreviewEl = document.createElement("div");

  attachmentPreviewEl.id = "attachmentPreview";
  attachmentPreviewEl.className = "attachment-preview hidden";

  chatForm?.parentElement?.insertBefore(
    attachmentPreviewEl,
    chatForm
  );
}

function renderAttachmentPreview() {
  if (!attachmentPreviewEl) return;

  attachmentPreviewEl.innerHTML = "";

  if (!pendingImages.length) {
    attachmentPreviewEl.classList.add("hidden");
    return;
  }

  attachmentPreviewEl.classList.remove("hidden");

  pendingImages.forEach((image, index) => {
    const chip = document.createElement("div");

    chip.className = "attachment-chip";

    const thumb = document.createElement("img");

    thumb.src = image.dataUrl;
    thumb.alt = image.name;
    thumb.className = "attachment-thumb";

    

    const removeBtn = document.createElement("button");

    removeBtn.type = "button";
    removeBtn.className = "attachment-remove";
    removeBtn.textContent = "×";

    removeBtn.addEventListener("click", () => {
      pendingImages.splice(index, 1);

      renderAttachmentPreview();
      updateSendButtonState();
    });

    chip.append(thumb, removeBtn);

    attachmentPreviewEl.appendChild(chip);
  });
}

function clearPendingImages() {
  pendingImages = [];

  [
    cameraInput,
    photosInput,
    filesInput,
  ].forEach((input) => {
    if (input) input.value = "";
  });

  renderAttachmentPreview();
}


function stopAIResponse() {
    if (activeChatController) {
        activeChatController.abort();
    }
}


function updateSendButtonState() {
    if (!sendBtn || !userInput) return;

    if (isGenerating) {
        sendBtn.disabled = false;
        sendBtn.innerHTML = "⏹";
        sendBtn.title = "Stop generating";
        return;
    }

    const hasText = userInput.value.trim().length > 0;
    const hasImages = pendingImages.length > 0;

    sendBtn.disabled = !hasText && !hasImages;
    sendBtn.innerHTML = "↑";
    sendBtn.title = "Send message";
}


function autoResizeTextarea() {
  if (!userInput) return;

  userInput.style.height = "auto";

  userInput.style.height =
    `${Math.min(userInput.scrollHeight, 180)}px`;
}

// =====================================
// CHAT DISPLAY
// =====================================

function setWelcomeVisibility(show) {
  if (!welcomeEl) return;

  welcomeEl.hidden = !show;
  welcomeEl.classList.toggle("hidden", !show);
}

function clearRenderedMessages() {
  if (!messagesEl) return;

  messagesEl
    .querySelectorAll(".message-row, .typing-row")
    .forEach((element) => element.remove());
}

// =====================================
// GENERATED IMAGE PREVIEW + ACTIONS
// =====================================

let generatedImagePreviewModal = null;
let generatedImagePreviewSource = "";

function getGeneratedImageBlob(source) {
  return fetch(source).then((response) => response.blob());
}

function getGeneratedImageFileName() {
  return `ai-astra-generated-image-${Date.now()}.png`;
}

function ensureGeneratedImagePreview() {
  if (generatedImagePreviewModal) return generatedImagePreviewModal;

  const modal = document.createElement("div");
  modal.className = "generated-image-preview";
  modal.id = "generatedImagePreview";
  modal.hidden = true;

  modal.innerHTML = `
    <div class="generated-image-preview__backdrop" data-preview-close></div>
    <section class="generated-image-preview__panel" role="dialog" aria-modal="true" aria-label="Generated image preview">
      <button class="generated-image-preview__close" type="button" aria-label="Close image preview" data-preview-close>×</button>
      <img class="generated-image-preview__image" alt="AI Astra generated image preview">
      <div class="generated-image-preview__actions">
        <button class="generated-image-preview__share" type="button">Share</button>
        <button class="generated-image-preview__download" type="button">Download</button>
      </div>
    </section>`;

  document.body.appendChild(modal);
  generatedImagePreviewModal = modal;

  modal.querySelectorAll("[data-preview-close]").forEach((button) => {
    button.addEventListener("click", closeGeneratedImagePreview);
  });

  modal.querySelector(".generated-image-preview__download")
    .addEventListener("click", () => downloadGeneratedImage(generatedImagePreviewSource));

  modal.querySelector(".generated-image-preview__share")
    .addEventListener("click", shareGeneratedImage);

  return modal;
}

function openGeneratedImagePreview(source, altText = "AI Astra generated image") {
  if (!source) return;

  const modal = ensureGeneratedImagePreview();
  generatedImagePreviewSource = source;

  const image = modal.querySelector(".generated-image-preview__image");
  image.src = source;
  image.alt = altText;

  modal.hidden = false;
  document.body.classList.add("image-preview-open");
}

function closeGeneratedImagePreview() {
  if (!generatedImagePreviewModal) return;

  generatedImagePreviewModal.hidden = true;
  document.body.classList.remove("image-preview-open");
}

async function downloadGeneratedImage(source) {
  if (!source) return;

  try {
    const blob = await getGeneratedImageBlob(source);
    const objectUrl = URL.createObjectURL(blob);

    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = getGeneratedImageFileName();

    document.body.appendChild(link);
    link.click();
    link.remove();

    setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
  } catch (error) {
    console.error("Could not download generated image:", error);
  }
}

async function shareGeneratedImage() {
  if (!generatedImagePreviewSource) return;

  try {
    const blob = await getGeneratedImageBlob(generatedImagePreviewSource);

    const file = new File([blob], getGeneratedImageFileName(), {
      type: blob.type || "image/png",
    });

    if (
      navigator.canShare &&
      navigator.canShare({ files: [file] }) &&
      navigator.share
    ) {
      await navigator.share({
        files: [file],
        title: "AI Astra generated image",
      });
      return;
    }

    await downloadGeneratedImage(generatedImagePreviewSource);

    alert(
      "Image sharing is not supported in this browser. The image has been downloaded so you can share it manually."
    );
  } catch (error) {
    if (error?.name !== "AbortError") {
      console.error("Could not share generated image:", error);
      alert("Could not share this image. Please use Download instead.");
    }
  }
}

function showImageGenerationIndicator(prompt) {
  removeTypingIndicator();
  removeImageGenerationIndicator();
  setWelcomeVisibility(false);

  const row = document.createElement("div");
  row.className = "message-row assistant image-generation-row";
  row.id = "imageGenerationIndicator";

  const card = document.createElement("div");
  card.className = "image-generation-card";

  card.innerHTML = `
    <div class="image-generation-card__visual" aria-hidden="true">
      <span class="image-generation-card__sparkle">✦</span>
      <span class="image-generation-card__shimmer"></span>
    </div>
    <div class="image-generation-card__copy">
      <strong>Creating your image…</strong>
      <span>AI Astra is bringing your idea to life.</span>
    </div>`;

  row.appendChild(card);
  messagesEl.appendChild(row);
  scrollToBottom();
}

function removeImageGenerationIndicator() {
  document.getElementById("imageGenerationIndicator")?.remove();
}



let activeSpeechButton = null;

function speakText(text, button) {
    if (!("speechSynthesis" in window)) {
        alert("Speech is not supported in this browser.");
        return;
    }

    // If already playing, stop it
    if (
        window.speechSynthesis.speaking &&
        activeSpeechButton === button
    ) {
        window.speechSynthesis.cancel();
        activeSpeechButton = null;
        button.innerHTML = getToolbarIcon("hear");
        return;
    }

    // Stop previous speech
    window.speechSynthesis.cancel();

    activeSpeechButton = button;

    const speech = new SpeechSynthesisUtterance(text);
    speech.lang = "en-IN";
    speech.rate = 1;

    button.textContent = "⏹";

    speech.onend = () => {
        button.innerHTML = getToolbarIcon("hear");
        activeSpeechButton = null;
    };

    speech.onerror = () => {
        button.innerHTML = getToolbarIcon("hear");
        activeSpeechButton = null;
    };

    window.speechSynthesis.speak(speech);
}


function getToolbarIcon(name) {
    const icons = {
        copy: '<svg viewBox="0 0 24 24"><rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/></svg>',
        like: '<svg viewBox="0 0 24 24"><path d="M7 10v12H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2zM7 10l5-8a3 3 0 0 1 2 3l-1 5h6a2 2 0 0 1 2 2l-2 8a2 2 0 0 1-2 2H7"/></svg>',
        dislike: '<svg viewBox="0 0 24 24"><path d="M7 14V2H4a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2zM7 14l5 8a3 3 0 0 0 2-3l-1-5h6a2 2 0 0 0 2-2l-2-8a2 2 0 0 0-2-2H7"/></svg>',
        hear: '<svg viewBox="0 0 24 24"><path d="M11 5 6 9H2v6h4l5 4zM15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/></svg>',
        share: '<svg viewBox="0 0 24 24"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.7 10.7 6.6-4.4m-6.6 7 6.6 4.4"/></svg>'
    };

    return icons[name] || "";
}


function createMessageElement(message) {
    const isUser = message.role === "user";

    const row = document.createElement("div");
    row.className = `message-row ${isUser ? "user" : "assistant"}`;

    const messageText = message.text || message.content || "";

    const bubble = document.createElement("div");
    bubble.className = "msg-bubble";

    if (isUser) {
        // Display attached images
        const images = getMessageImages(message);

        images.forEach((image) => {
            const img = document.createElement("img");

            img.src = image.dataUrl;
            img.alt = "Attached image";
            img.style.display = "block";
            img.style.maxWidth = "220px";
            img.style.maxHeight = "220px";
            img.style.objectFit = "contain";
            img.style.borderRadius = "12px";
            img.style.marginBottom = messageText ? "8px" : "0";

            bubble.appendChild(img);
        });

        // Display message text
        if (messageText) {
            const text = document.createElement("div");
            text.textContent = messageText;
            bubble.appendChild(text);
        }

        } else {
        bubble.innerHTML = DOMPurify.sanitize(
            marked.parse(messageText));
            
          
        // Add Copy button to every code block
// Add ChatGPT-style code boxes
bubble.querySelectorAll("pre").forEach((pre) => {
    const code = pre.querySelector("code");

    // Detect programming language
    const languageClass = code?.className.match(/language-([\w+#.-]+)/);
    const language = languageClass
        ? languageClass[1].toUpperCase()
        : "CODE";

    // Create code header
    const header = document.createElement("div");
    header.className = "code-block-header";

    const languageLabel = document.createElement("span");
    languageLabel.className = "code-language";
    languageLabel.textContent = language;

    // Create copy button
    const copyCodeBtn = document.createElement("button");
    copyCodeBtn.type = "button";
    copyCodeBtn.className = "code-copy-btn";
    copyCodeBtn.setAttribute("aria-label", "Copy code");

    const copyIcon = `
        <svg viewBox="0 0 24 24" width="19" height="19"
             fill="none" stroke="currentColor" stroke-width="1.8"
             stroke-linecap="round" stroke-linejoin="round">
            <rect x="8" y="8" width="13" height="13" rx="2"/>
            <path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>
        </svg>
    `;

    const checkIcon = `
        <svg viewBox="0 0 24 24" width="19" height="19"
             fill="none" stroke="currentColor" stroke-width="2.2"
             stroke-linecap="round" stroke-linejoin="round">
            <path d="m5 12 4 4L19 6"/>
        </svg>
    `;

    copyCodeBtn.innerHTML = copyIcon;

    let resetTimer;

    copyCodeBtn.addEventListener("click", async () => {
        try {
            await navigator.clipboard.writeText(
                code ? code.textContent : pre.textContent
            );

            clearTimeout(resetTimer);

            copyCodeBtn.innerHTML = checkIcon;
            copyCodeBtn.setAttribute("aria-label", "Copied");

            resetTimer = setTimeout(() => {
                copyCodeBtn.innerHTML = copyIcon;
                copyCodeBtn.setAttribute("aria-label", "Copy code");
            }, 5000);

        } catch (error) {
            console.error("Code copy failed:", error);
        }
    });

    // Build header
    header.appendChild(languageLabel);
    header.appendChild(copyCodeBtn);

    // Add header above code
    pre.insertBefore(header, pre.firstChild);
});
      
                // Display generated images from the current session or IndexedDB.
        const generatedImageSource =
          typeof message.generatedImageUrl === "string" &&
          message.generatedImageUrl.startsWith("blob:")
            ? message.generatedImageUrl
            : (
                typeof message.generatedImage === "string" &&
                /^data:image\/(png|jpeg|webp);base64,/i.test(
                  message.generatedImage
                )
                  ? message.generatedImage
                  : ""
              );

        if (generatedImageSource) {
          const imageCard = document.createElement("div");
          imageCard.className = "generated-image-card";

          // Clickable image
          const imageButton = document.createElement("button");
          imageButton.type = "button";
          imageButton.className = "generated-image-card__open";
          imageButton.setAttribute(
            "aria-label",
            "Open generated image in full screen"
          );

          const generatedImg = document.createElement("img");
          generatedImg.src = generatedImageSource;
          generatedImg.alt =
            message.imagePrompt || "AI Astra generated image";
          generatedImg.loading = "lazy";
          generatedImg.className = "generated-image-card__image";

          imageButton.appendChild(generatedImg);

          imageButton.addEventListener("click", () => {
            openGeneratedImagePreview(
              generatedImageSource,
              generatedImg.alt
            );
          });

          // Image action buttons
          const actions = document.createElement("div");
          actions.className = "generated-image-card__actions";

          const downloadButton = document.createElement("button");
          downloadButton.type = "button";
          downloadButton.textContent = "↓ Download";

          downloadButton.addEventListener("click", () => {
            downloadGeneratedImage(generatedImageSource);
          });

          const shareButton = document.createElement("button");
          shareButton.type = "button";
          shareButton.textContent = "↗ Share";

          shareButton.addEventListener("click", async () => {
            openGeneratedImagePreview(
              generatedImageSource,
              generatedImg.alt
            );

            await shareGeneratedImage();
          });

          actions.append(downloadButton, shareButton);

          imageCard.append(imageButton, actions);
          bubble.appendChild(imageCard);
        }
    }

    
row.appendChild(bubble);

// AI response toolbar
if (!isUser) {
    const toolbar = document.createElement("div");
    toolbar.className = "response-toolbar";

    // Copy button
    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.innerHTML = getToolbarIcon("copy");

    copyBtn.addEventListener("click", async () => {
        await navigator.clipboard.writeText(messageText);
        copyBtn.innerHTML = getToolbarIcon("copy");
        setTimeout(() => {
            copyBtn.innerHTML = getToolbarIcon("copy");
        }, 1500);
    });

    // Like button
    const likeBtn = document.createElement("button");
    likeBtn.type = "button";
    likeBtn.innerHTML = getToolbarIcon("like");

    // Dislike button
    const dislikeBtn = document.createElement("button");
    dislikeBtn.type = "button";
    dislikeBtn.innerHTML = getToolbarIcon("dislike");

    likeBtn.addEventListener("click", () => {
        likeBtn.classList.toggle("selected");
        dislikeBtn.classList.remove("selected");
    });

    dislikeBtn.addEventListener("click", () => {
        dislikeBtn.classList.toggle("selected");
        likeBtn.classList.remove("selected");
    });

    // Hear button
    const hearBtn = document.createElement("button");
    hearBtn.type = "button";
             hearBtn.innerHTML = getToolbarIcon("hear");
    
hearBtn.addEventListener("click", () => {
    speakText(messageText, hearBtn);
});

    // Share button
    const shareBtn = document.createElement("button");
    shareBtn.type = "button";
    shareBtn.innerHTML = getToolbarIcon("share");

    shareBtn.addEventListener("click", async () => {
        if (navigator.share) {
            try {
                await navigator.share({
                    title: "AI Astra response",
                    text: messageText
                });
            } catch (error) {
                if (error.name !== "AbortError") {
                    console.error("Share error:", error);
                }
            }
        } else {
            await navigator.clipboard.writeText(messageText);
            shareBtn.innerHTML = getToolbarIcon("copy");
        }
    });

    toolbar.append(
        copyBtn,
        likeBtn,
        dislikeBtn,
        hearBtn,
        shareBtn
    );

    row.appendChild(toolbar);
}


    // Display message timestamp when enabled
    const showTimestamps =
        localStorage.getItem("ai_astra_show_timestamps") === "true";

    if (showTimestamps && message.timestamp) {
        const timestamp = document.createElement("div");

        timestamp.className = "msg-timestamp";

        timestamp.textContent = new Date(
            message.timestamp
        ).toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit"
        });

        timestamp.style.fontSize = "11px";
        timestamp.style.opacity = "0.65";
        timestamp.style.marginTop = "5px";
        timestamp.style.textAlign = isUser ? "right" : "left";

        row.appendChild(timestamp);
    }

    return row;
}
function renderMessages(messages) {
  clearRenderedMessages();

  const list = Array.isArray(messages)
    ? messages
    : [];

  setWelcomeVisibility(list.length === 0);

  list.forEach((message) => {
    if (
      !message ||
      (!message.text && !getMessageImages(message).length)
    ) {
      return;
    }

    messagesEl.appendChild(
      createMessageElement(message)
    );
  });

  scrollToBottom();
}

function appendMessageToView(message) {
  setWelcomeVisibility(false);

  messagesEl.appendChild(
    createMessageElement(message)
  );

  scrollToBottom();
}

// Remove the existing AI Astra thinking indicator
function removeTypingIndicator() {
    const indicator = document.getElementById("typingIndicator");

    if (indicator) {
        indicator.remove();
    }
}

function showTypingIndicator() {
    removeTypingIndicator();

    setWelcomeVisibility(false);

    const row = document.createElement("div");
    row.className = "message-row assistant typing-row";
    row.id = "typingIndicator";

    const bubble = document.createElement("div");
    bubble.className = "msg-bubble";

    bubble.innerHTML = `
        <div class="typing-dots">
            <span></span>
            <span></span>
            <span></span>
        </div>
    `;

    row.appendChild(bubble);
    messagesEl.appendChild(row);

    scrollToBottom();
}
// =====================================
// AUTHENTICATION UI
// =====================================
// =====================================
// SET USER PROFILE AVATAR
// =====================================
function setProfileAvatar(element, photoURL, initials) {
  if (!element) return;

  element.replaceChildren();

  if (photoURL) {
    const image = document.createElement("img");

    image.src = photoURL;
    image.alt = "Profile picture";
    image.referrerPolicy = "no-referrer";

    image.style.width = "100%";
    image.style.height = "100%";
    image.style.objectFit = "cover";
    image.style.borderRadius = "inherit";

    image.onerror = () => {
      element.textContent = initials;
    };

    element.appendChild(image);
  } else {
    element.textContent = initials;
  }
}


// =====================================
// AUTHENTICATION UI
// =====================================
function updateAuthUI(user) {
  const signedIn = Boolean(user);

  if (openSignInBtn) openSignInBtn.hidden = signedIn;
  if (openLoginBtn) openLoginBtn.hidden = signedIn;

  if (headerProfileBtn) headerProfileBtn.hidden = !signedIn;
  if (sidebarProfileBtn) sidebarProfileBtn.hidden = !signedIn;

  if (user) {
    const initials = getUserInitials(user);
    const displayName = user.displayName || "AI Astra User";
    const email = user.email || "";
    const photoURL = user.photoURL || "";

    // Header, sidebar and profile picture
    setProfileAvatar(
      headerProfileBtn?.querySelector(".profile-avatar"),
      photoURL,
      initials
    );

    setProfileAvatar(
      sidebarProfileBtn?.querySelector(".profile-avatar"),
      photoURL,
      initials
    );

    setProfileAvatar(
      accountProfileAvatar,
      photoURL,
      initials
    );

    // Settings account row
    if (settingsAccountName) {
      settingsAccountName.textContent = displayName;
    }

    if (settingsAccountEmail) {
      settingsAccountEmail.textContent = email;
    }

    // Profile information
    if (accountProfileName) {
      accountProfileName.textContent = displayName;
    }

    if (accountProfileEmail) {
      accountProfileEmail.textContent = email;
    }

    if (authUserEmail) {
      authUserEmail.textContent = email;
    }

    if (loggedOutView) loggedOutView.hidden = true;
    if (loggedInView) loggedInView.hidden = false;

  } else {
    if (loggedOutView) loggedOutView.hidden = false;
    if (loggedInView) loggedInView.hidden = true;
  }
}

function openAuthModal(mode = "login") {
  if (!authModal) return;

  const isSignup = mode === "signup";

  if (authTitle) {
    authTitle.textContent = isSignup
      ? "Create your AI Astra account"
      : "Welcome to AI Astra";
  }

  if (authDescription) {
    authDescription.textContent = isSignup
      ? "Create an account to save your chats."
      : "Log in to continue.";
  }

  // Keep Full Name visible on both Login and Signup
if (authFullName) {
    authFullName.required = false;
    authFullName.value = "";
}

  if (authPassword) {
    authPassword.autocomplete = isSignup
      ? "new-password"
      : "current-password";
  }

  if (authStatus) authStatus.textContent = "";

  if (authForm) authForm.reset();

  // Restore required after resetting
  if (authFullName) {
    authFullName.required = isSignup;
  }

  if (authModal) authModal.hidden = false;

  if (isSignup && authFullName) {
    authFullName.focus();
  } else if (authEmail) {
    authEmail.focus();
  }
}

function closeAuthModal() {
  if (authModal) authModal.hidden = true;
}
if (closeAuthBtn) {
  closeAuthBtn.addEventListener("click", closeAuthModal);
}

if (loginBtn) {
  loginBtn.addEventListener("click", handleLogin);
}


// =====================================
// SETTINGS SCREEN NAVIGATION
// =====================================

let activeSettingsScreen = "none";

function hideAllSettingsScreens() {
  if (settingsModal) settingsModal.hidden = true;
  if (accountProfileModal) accountProfileModal.hidden = true;
  if (switchAccountModal) switchAccountModal.hidden = true;
  if (settingsSubpage) settingsSubpage.hidden = true;
}

function openProfile() {
  if (!currentUser) {
    openAuthModal("login");
    return;
  }

  hideAllSettingsScreens();

  if (settingsModal) {
    settingsModal.hidden = false;
  }

  activeSettingsScreen = "settings";
  closeSidebarOnMobile();
}

function openAccountProfile() {
  hideAllSettingsScreens();

  if (accountProfileModal) {
    accountProfileModal.hidden = false;
  }

  activeSettingsScreen = "account";
}

function closeProfile() {
  hideAllSettingsScreens();
  activeSettingsScreen = "none";
}

function goBackToSettings() {
  hideAllSettingsScreens();

  if (settingsModal) {
    settingsModal.hidden = false;
  }

  activeSettingsScreen = "settings";
}


async function handleSignUp() {
  const fullName = authFullName?.value.trim();
  const email = authEmail?.value.trim();
  const password = authPassword?.value;

  if (!fullName || !email || !password) {
    if (authStatus) {
      authStatus.textContent =
        "Enter your full name, email and password.";
    }
    return;
  }

  try {
    if (authStatus) {
      authStatus.textContent = "Creating account...";
    }

    const userCredential = await createUserWithEmailAndPassword(
      auth,
      email,
      password
    );

    // Save the user's full name in Firebase Authentication
    await updateProfile(userCredential.user, {
      displayName: fullName
    });

    if (authStatus) {
      authStatus.textContent =
        "Account created successfully.";
    }

    closeAuthModal();

  } catch (error) {
    console.error("Sign Up Error:", error);

    if (authStatus) {
      authStatus.textContent =
        error.message || "Account creation failed.";
    }
  }
}


async function handleLogin() {
console.log("LOGIN BUTTON CLICKED");
  
  const email = authEmail?.value.trim();
  const password = authPassword?.value;

  if (!email || !password) {
    if (authStatus) {
      authStatus.textContent =
        "Enter your email and password.";
    }
    return;
  }

  try {
    if (authStatus) {
      authStatus.textContent = "Logging in...";
    }

    await signInWithEmailAndPassword(
      auth,
      email,
      password
    );

    if (authStatus) {
      authStatus.textContent =
        "Logged in successfully.";
    }

    closeAuthModal();
  
} catch (error) {
  console.error("LOGIN ERROR:", error);

  if (authStatus) {
    authStatus.textContent =
      error.code + ": " + error.message;
  }
}
}
async function handleLogout() {
  try {
    await signOut(auth);

    closeProfile();
    closeAuthModal();
  } catch (error) {
    console.error("Logout error:", error);

    if (accountProfileStatus) {
      accountProfileStatus.textContent =
        "Could not log out. Please try again.";
    }
  }
}

// =====================================
// GUEST CHAT HISTORY
// =====================================

function readGuestChats() {
  try {
    const raw = localStorage.getItem(GUEST_HISTORY_KEY);

    if (!raw) return [];

    const parsed = JSON.parse(raw);

    if (!Array.isArray(parsed)) return [];

    return parsed
      .filter((chat) => chat && typeof chat.id === "string")
      .map((chat) => ({
        id: chat.id,
        title: chat.title || "New chat",
        messages: Array.isArray(chat.messages)
          ? chat.messages
              .slice(-MAX_GUEST_MESSAGES)
              .map((message) => ({
                role:
                  message.role === "user"
                    ? "user"
                    : "assistant",
                text: message.text || "",
                images: getMessageImages(message),
                sources: Array.isArray(message.sources)
                  ? message.sources
                  : [],
                metaNotice: message.metaNotice || "",
                generatedImageKey: message.generatedImageKey || "",
                imagePrompt: message.imagePrompt || "",
                timestamp: message.timestamp || 0,
              }))
          : [],
        updatedAt: chat.updatedAt || Date.now(),
      }))
      .sort((a, b) => b.updatedAt - a.updatedAt)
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
  } catch (error) {
    console.warn("Could not save guest chats:", error);
  }
}

// =====================================
// GUEST ACCOUNT LIMITS
// =====================================

function getGuestUsage() {
  const chats = readGuestChats();

  // Count only chats containing at least one user message.
  const activeChats = chats.filter((chat) =>
    chat.messages.some(
      (message) => message.role === "user"
    )
  );

  // Count user questions across all guest chats.
  const totalQuestions = activeChats.reduce(
    (total, chat) =>
      total +
      chat.messages.filter(
        (message) => message.role === "user"
      ).length,
    0
  );

  return {
    questions: totalQuestions,
    chats: activeChats.length,
    questionLimitReached:
      totalQuestions >= GUEST_QUESTION_LIMIT,
    chatLimitReached:
      activeChats.length >= GUEST_CHAT_LIMIT,
  };
}

function isGuestLimitReached() {
  if (currentUser) return false;

  const usage = getGuestUsage();

  return (
    usage.questionLimitReached ||
    usage.chatLimitReached
  );
}

// =====================================
// GUEST SIGN-IN PROMPT
// =====================================

function showGuestLimitPrompt() {
  if (currentUser) return;

  let overlay = document.getElementById(
    "guestLimitOverlay"
  );

  if (!overlay) {
    overlay = document.createElement("div");

    overlay.id = "guestLimitOverlay";

    overlay.innerHTML = `
      <div class="guest-limit-card">
        <div class="guest-limit-icon">✨</div>

        <h2>Continue with AI Astra</h2>

        <p>
          You've reached the free guest limit.
          Sign in or create a free account to
          continue chatting and unlock more features.
        </p>

        <button
          type="button"
          id="guestLimitSignIn"
        >
          Sign In
        </button>

        <button
          type="button"
          id="guestLimitSignUp"
        >
          Create Account
        </button>
      </div>
    `;

    Object.assign(overlay.style, {
      position: "fixed",
      inset: "0",
      zIndex: "99999",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      padding: "20px",
      background: "rgba(0,0,0,0.75)",
      backdropFilter: "blur(6px)",
    });

    const style = document.createElement("style");

    style.textContent = `
      .guest-limit-card {
        width: 100%;
        max-width: 390px;
        padding: 30px 24px;
        border-radius: 20px;
        background: var(--card-bg, #202124);
        color: var(--text-color, #ffffff);
        text-align: center;
        box-shadow: 0 15px 50px rgba(0,0,0,.35);
      }

      .guest-limit-icon {
        font-size: 42px;
        margin-bottom: 12px;
      }

      .guest-limit-card h2 {
        margin: 0 0 12px;
        font-size: 23px;
      }

      .guest-limit-card p {
        line-height: 1.6;
        opacity: .8;
        margin-bottom: 24px;
      }

      .guest-limit-card button {
        display: block;
        width: 100%;
        padding: 13px;
        margin-top: 12px;
        border: 0;
        border-radius: 10px;
        cursor: pointer;
        font-size: 15px;
        font-weight: 600;
      }

      #guestLimitSignIn {
        background: #4285f4;
        color: white;
      }

      #guestLimitSignUp {
        background: #343a40;
        color: white;
      }
    `;

    document.head.appendChild(style);
    document.body.appendChild(overlay);

    overlay.querySelector(
      "#guestLimitSignIn"
     ).addEventListener("click", () => {
        hideGuestLimitPrompt();
        openAuthModal("login");
      });

    
    overlay.querySelector(
       "#guestLimitSignUp"
     ).addEventListener("click", () => {
        hideGuestLimitPrompt();
        openAuthModal("signup");
      });
  }

  overlay.style.display = "flex";
}


function hideGuestLimitPrompt() {
  const overlay = document.getElementById(
    "guestLimitOverlay"
  );

  if (overlay) {
    overlay.style.display = "none";
  }
}

function saveGuestMessagePair(
  chatId,
  userMessage,
  assistantMessage,
  generatedTitle = null
) {
  const chats = readGuestChats();

  const now = Date.now();

  let existing = chats.find(
    (chat) => chat.id === chatId
  );

  if (!existing) {
    existing = {
      id: chatId,

      title:
        generatedTitle ||
        createFallbackChatTitle(userMessage),

      messages: [],
      updatedAt: now,
    };
        chats.unshift(existing);
  }

  // Update title when Gemini generates a new one.
  if (generatedTitle) {
    existing.title = generatedTitle;
  }

  existing.messages.push(
    {
      role: "user",
      text: userMessage.text || "",
      images: getMessageImages(userMessage),
      timestamp: userMessage.timestamp || now,
    },
    {
      role: "assistant",
      text: assistantMessage.text || "",
      sources: assistantMessage.sources || [],
      metaNotice: assistantMessage.metaNotice || "",
      generatedImageKey: assistantMessage.generatedImageKey || "",
      imagePrompt: assistantMessage.imagePrompt || "",
      timestamp: assistantMessage.timestamp || now,
    }
  );

  existing.messages = existing.messages.slice(
    -MAX_GUEST_MESSAGES
  );

  existing.updatedAt = now;

  writeGuestChats(chats);

  localStorage.setItem(GUEST_ACTIVE_KEY, chatId);

  renderGuestHistorySidebar();
}
function renderGuestHistorySidebar() {
  if (!chatHistoryEl) return;

  const chats = readGuestChats();

  chatHistoryEl.innerHTML = "";

  if (!chats.length) {
    chatHistoryEl.innerHTML =
      `<div class="history-empty">No saved chats yet</div>`;

    return;
  }

  chats.forEach((chat) => {
    const item = document.createElement("div");

    item.className =
      `history-item${chat.id === currentChatId ? " active" : ""}`;

    const titleBtn = document.createElement("button");

    titleBtn.type = "button";
    titleBtn.className = "history-title-btn";
    titleBtn.textContent = chat.title || "New chat";

    titleBtn.addEventListener("click", () => {
      selectGuestChat(chat.id);
      closeSidebarOnMobile();
    });

    const deleteBtn = document.createElement("button");

    deleteBtn.type = "button";
    deleteBtn.className = "history-delete-btn";
    deleteBtn.textContent = "×";
    deleteBtn.title = "Delete chat";

    deleteBtn.addEventListener("click", (event) => {
      event.stopPropagation();

      deleteGuestChat(chat.id);
    });

    item.append(titleBtn, deleteBtn);

    chatHistoryEl.appendChild(item);
  });
}

async function selectGuestChat(chatId) {
  const chat = readGuestChats().find(
    (item) => item.id === chatId
  );

  if (!chat) {
    startNewChat();
    return;
  }

  currentChatId = chat.id;
  currentMessages = chat.messages;

  localStorage.setItem(
    GUEST_ACTIVE_KEY,
    currentChatId
  );

  await hydrateGeneratedImages(currentMessages);

  renderMessages(currentMessages);
  renderGuestHistorySidebar();
}

function deleteGuestChat(chatId) {
  const chats = readGuestChats().filter(
    (chat) => chat.id !== chatId
  );

  writeGuestChats(chats);

  if (currentChatId === chatId) {
    startNewChat();
  }

  renderGuestHistorySidebar();
}

// =====================================
// SAVE USER PROFILE TO FIRESTORE
// =====================================

async function saveUserProfile(profileData = {}) {
  if (!currentUser) {
    throw new Error("Please log in first.");
  }

  try {
    const userRef = doc(db, "users", currentUser.uid);

    const profile = {
      displayName: currentUser.displayName || "AI Astra User",
      email: currentUser.email || "",
      updatedAt: serverTimestamp(),
      ...profileData,
    };

    await setDoc(userRef, profile, { merge: true });

    console.log("Profile saved successfully.");
  } catch (error) {
    console.error("Profile save error:", error);
    throw error;
  }
}

// =====================================
// LOAD USER PROFILE FROM FIRESTORE
// =====================================

async function loadUserProfile() {
  if (!currentUser) return;

  try {
    const userRef = doc(db, "users", currentUser.uid);
    const userSnap = await getDoc(userRef);

    if (userSnap.exists()) {
      const profile = userSnap.data();

      if (accountProfilePhone) {
        accountProfilePhone.textContent = profile.phone || "Add phone number";
      }

      if (accountProfileAge) {
        accountProfileAge.textContent = profile.age || "Add age";
      }

      console.log("Profile loaded successfully.");
    }
  } catch (error) {
    console.error("Profile loading error:", error);
  }
}

// =====================================
// FIRESTORE CHAT HISTORY
// =====================================

function unsubscribeUserHistory() {
  if (typeof unsubscribeHistory === "function") {
    unsubscribeHistory();
    unsubscribeHistory = null;
  }
}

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
      renderFirestoreHistorySidebar(
        snapshot.docs.map((item) => ({
          id: item.id,
          title: item.data().title || "New chat",
        }))
      );
    },
    (error) => {
      console.error("Firestore history error:", error);
    }
  );
}

function renderFirestoreHistorySidebar(chats) {
  if (!chatHistoryEl) return;

  chatHistoryEl.innerHTML = "";

  if (!chats.length) {
    chatHistoryEl.innerHTML =
      `<div class="history-empty">No saved chats yet</div>`;

    return;
  }

  chats.forEach((chat) => {
    const item = document.createElement("div");

    item.className =
      `history-item${chat.id === currentChatId ? " active" : ""}`;

    // Chat title button
    const titleBtn = document.createElement("button");

    titleBtn.type = "button";
    titleBtn.className = "history-title-btn";
    titleBtn.textContent = chat.title || "New chat";

    titleBtn.addEventListener("click", async () => {
      await selectFirestoreChat(chat.id);
      closeSidebarOnMobile();
    });

    // Delete X button
    const deleteBtn = document.createElement("button");

    deleteBtn.type = "button";
    deleteBtn.className = "history-delete-btn";
    deleteBtn.textContent = "×";
    deleteBtn.title = "Delete chat";
    deleteBtn.setAttribute("aria-label", "Delete chat");

    deleteBtn.addEventListener("click", async (event) => {
      event.stopPropagation();

      await deleteFirestoreChat(chat.id);
    });

    item.append(titleBtn, deleteBtn);

    chatHistoryEl.appendChild(item);
  });
}

async function selectFirestoreChat(chatId) {
  if (!currentUser) return;

  try {
    const ref = doc(
      db,
      "users",
      currentUser.uid,
      "chats",
      chatId
    );

    const snapshot = await getDoc(ref);

    if (!snapshot.exists()) return;

    const data = snapshot.data();

    currentChatId = chatId;

    currentMessages = Array.isArray(data.messages)
      ? data.messages.map((message) => ({
          role:
            message.role === "user"
              ? "user"
              : "assistant",
          text: message.text || "",
          images: getMessageImages(message),
          sources: message.sources || [],
          metaNotice: message.metaNotice || "",
          generatedImageKey: message.generatedImageKey || "",
          imagePrompt: message.imagePrompt || "",
          timestamp: message.timestamp || 0,
        }))
      : [];

    await hydrateGeneratedImages(currentMessages);

    // Display the selected conversation.
    renderMessages(currentMessages);

    // Keep all chats visible in the sidebar.
    // Firestore onSnapshot manages the complete history list.
    
  } catch (error) {
    console.error("Could not open chat:", error);
  }
}

async function saveFirestoreMessagePair(
  chatId,
  userMessage,
  assistantMessage,
  generatedTitle = null
) {
  if (!currentUser) return;

  const ref = doc(
    db,
    "users",
    currentUser.uid,
    "chats",
    chatId
  );

  const snapshot = await getDoc(ref);

  let oldMessages = [];

  let title =
    generatedTitle ||
    createFallbackChatTitle(userMessage);

  if (snapshot.exists()) {
    const data = snapshot.data();

    oldMessages = Array.isArray(data.messages)
      ? data.messages
      : [];

    // Keep the old title if Gemini did not generate a new one.
    if (!generatedTitle) {
      title = data.title || title;
    }
  }

  const updatedMessages = [
    ...oldMessages,
    {
      role: "user",
      text: userMessage.text || "",
      images: getMessageImages(userMessage),
      timestamp: userMessage.timestamp || Date.now(),
    },
    {
      role: "assistant",
      text: assistantMessage.text || "",
      sources: assistantMessage.sources || [],
      metaNotice: assistantMessage.metaNotice || "",
      generatedImageKey: assistantMessage.generatedImageKey || "",
      imagePrompt: assistantMessage.imagePrompt || "",
      timestamp: assistantMessage.timestamp || Date.now(),
    },
  ];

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
    await deleteDoc(
      doc(db, "users", currentUser.uid, "chats", chatId)
    );

    if (currentChatId === chatId) {
      startNewChat();
    }
  } catch (error) {
    console.error("Could not delete chat:", error);
  }
}

// =====================================
// NEW CHAT
// =====================================

function startNewChat() {
    // Guest users cannot create another chat
  // after reaching the five-chat limit.
  if (
    !currentUser &&
    getGuestUsage().chats >= GUEST_CHAT_LIMIT
  ) {
    showGuestLimitPrompt();
    return;
  }
  currentChatId = createChatId();

  currentMessages = [];

  clearPendingImages();

  renderMessages([]);

  if (userInput) {
    userInput.value = "";
    autoResizeTextarea();
  }

  updateSendButtonState();

  if (!currentUser) {
    localStorage.removeItem(GUEST_ACTIVE_KEY);

    renderGuestHistorySidebar();
  }
}

// =====================================
// SIDEBAR
// =====================================

function closeSidebarOnMobile() {
  if (window.innerWidth <= 768) {
    sidebarEl?.classList.remove(
      "open",
      "sidebar-open"
    );

    appEl?.classList.remove("sidebar-visible");

    sidebarToggleBtn?.setAttribute(
      "aria-expanded",
      "false"
    );

    // Remove the sidebar history entry when
    // the sidebar is closed using its close button.
    if (history.state?.aiAstraMobile === "sidebar") {
      history.replaceState(
        { aiAstraMobile: "base" },
        "",
        location.href
      );
    }
  }
}

function toggleSidebar() {
  if (!sidebarEl) return;

  const isOpen =
    sidebarEl.classList.contains("open") ||
    sidebarEl.classList.contains("sidebar-open");

  const shouldOpen = !isOpen;

  sidebarEl.classList.toggle("open", shouldOpen);
  sidebarEl.classList.toggle("sidebar-open", shouldOpen);

  appEl?.classList.toggle(
    "sidebar-visible",
    shouldOpen
  );

  sidebarToggleBtn?.setAttribute(
    "aria-expanded",
    String(shouldOpen)
  );

  // Add a browser history entry only on mobile.
  if (window.innerWidth <= 768) {
    if (shouldOpen) {
      history.pushState(
        { aiAstraMobile: "sidebar" },
        "",
        location.href
      );
    } else if (
      history.state?.aiAstraMobile === "sidebar"
          ) {
      history.replaceState(
        { aiAstraMobile: "base" },
        "",
        location.href
      );
    }
  }
}

// =====================================
// MOBILE PHONE BACK BUTTON
// =====================================

let backPressTimer = null;
let backToastTimer = null;

function showBackExitMessage() {
  let toast = document.getElementById(
    "backExitToast"
  );

  if (!toast) {
    toast = document.createElement("div");

    toast.id = "backExitToast";
    toast.textContent = "Press back again to exit";

    Object.assign(toast.style, {
      position: "fixed",
      bottom: "30px",
      left: "50%",
      transform: "translateX(-50%)",
      background: "#252525",
      color: "#ffffff",
      padding: "13px 22px",
      borderRadius: "30px",
      fontSize: "14px",
      zIndex: "99999",
      whiteSpace: "nowrap",
      boxShadow: "0 4px 15px rgba(0,0,0,0.3)",
      opacity: "0",
      transition: "opacity 0.2s ease",
      pointerEvents: "none"
    });

    document.body.appendChild(toast);
  }

  toast.style.opacity = "1";

  clearTimeout(backToastTimer);

  backToastTimer = setTimeout(() => {
    toast.style.opacity = "0";
  }, 1800);
}

// Keep a history entry so the first Back press
// can be handled without leaving AI Astra.
history.pushState(
  { aiAstraMobile: "base" },
  "",
  location.href
);

window.addEventListener("popstate", () => {

  // 1. Close the sidebar first.
  if (
    window.innerWidth <= 768 &&
    (
      sidebarEl?.classList.contains("open") ||
      sidebarEl?.classList.contains("sidebar-open")
    )
  ) {
    closeSidebarOnMobile();
    return;
  }

  // 2. First Back press: show exit message.
  if (!backPressTimer) {
    showBackExitMessage();

    backPressTimer = setTimeout(() => {
      backPressTimer = null;
    }, 2000);

    // Restore the history entry.
    history.pushState(
      { aiAstraMobile: "base" },
      "",
      location.href
    );

    return;
  }

  // 3. Second Back press within 2 seconds:
  // allow normal browser/PWA navigation.
  clearTimeout(backPressTimer);
  backPressTimer = null;
});

// =====================================
// DATE AND TIME
// =====================================

function getCurrentDateTimeString() {
  return new Date().toLocaleString("en-IN", {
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

// =====================================
// WEATHER
// =====================================

function weatherCodeToText(code) {
  const map = {
    0: "Clear sky",
    1: "Mainly clear",
    2: "Partly cloudy",
    3: "Overcast",
    45: "Fog",
    48: "Fog",
    51: "Light drizzle",
    53: "Moderate drizzle",
    55: "Heavy drizzle",
    61: "Light rain",
    63: "Moderate rain",
    65: "Heavy rain",
    71: "Light snow",
    73: "Moderate snow",
    75: "Heavy snow",
    80: "Rain showers",
    81: "Moderate rain showers",
    82: "Heavy rain showers",
    95: "Thunderstorm",
  };

  return map[code] || "Unknown conditions";
}

function isWeatherQuestion(message) {
  return /\b(weather|temperature|temp|rain|raining|forecast|humidity|wind speed)\b/i.test(
    message
  );
}

function extractRequestedCity(message) {
  const match = String(message || "").match(
    /\b(?:weather|temperature|temp|forecast)\s+(?:in|at|for)\s+([a-zA-Z][a-zA-Z\s'-]{1,40}?)(?=[?.!,;:]|\s+(?:today|tomorrow|now|currently|please)\b|$)/i
  );

  return match?.[1]?.trim() || null;
}

async function fetchWeather(lat, lon, location) {
  const response = await fetch(
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m`
  );

  if (!response.ok) {
    throw new Error("Weather service unavailable.");
  }

  const data = await response.json();
  const current = data.current || {};

  return {
    location,
    temperatureC: current.temperature_2m,
    feelsLikeC: current.apparent_temperature,
    humidityPercent: current.relative_humidity_2m,
    windSpeedKmh: current.wind_speed_10m,
    condition: weatherCodeToText(current.weather_code),
  };
}

async function getWeatherForCity(city) {
  try {
    const response = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=5&language=en&format=json`
    );

    if (!response.ok) return null;

    const data = await response.json();

    const results = data.results || [];

    if (!results.length) return null;

    const match =
      results.find((item) =>
        /india/i.test(item.country || "")
      ) || results[0];

    const location = [
      match.name,
      match.admin1,
      match.country,
    ]
      .filter(Boolean)
      .join(", ");

    return await fetchWeather(
      match.latitude,
      match.longitude,
      location
    );
  } catch {
    return null;
  }
}

async function getCurrentWeather(message) {
  if (!isWeatherQuestion(message)) {
    return null;
  }

  const requestedCity = extractRequestedCity(message);

  if (requestedCity) {
    const cityWeather =
      await getWeatherForCity(requestedCity);

    if (cityWeather) return cityWeather;

    return {
      status: `Could not find weather for ${requestedCity}.`,
    };
  }

  if (!navigator.geolocation) {
    return {
      status: "Location is not supported by this browser.",
    };
  }

  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        try {
          const lat = position.coords.latitude;
          const lon = position.coords.longitude;

          let location = "Current location";

          try {
            const response = await fetch(
              `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=en`
            );

            const geo = await response.json();

            location =
              geo.city ||
              geo.locality ||
              geo.principalSubdivision ||
              location;
          } catch {
            // Keep fallback location
          }

          resolve(
            await fetchWeather(lat, lon, location)
          );
        } catch {
          resolve({
            status: "Weather lookup failed.",
          });
        }
      },
      () => {
        resolve({
          status: "Location permission denied or unavailable.",
        });
      },
      { timeout: 8000 }
    );
  });
}

// =====================================
// TEXT AND IMAGE CHAT
// =====================================

// =====================================
// AI ASTRA IMAGE GENERATION REQUEST
// =====================================

// =====================================
// DETECT IMAGE GENERATION REQUESTS
// =====================================

function looksLikeImageGenerationRequest(text) {
  const prompt = String(text || "").trim();

  if (!prompt) return false;

  return (
    /\b(create|generate|draw|make|design|paint|illustrate)\b.{0,100}\b(image|picture|illustration|artwork|wallpaper|logo|poster)\b/i.test(prompt) ||
    /\b(image|picture|illustration|artwork|wallpaper)\s+of\b/i.test(prompt)
  );
}

async function requestGeneratedImage(prompt) {
  const response = await fetch(
    `${WORKER_URL}/generate-image`,
    {
      method: "POST",
      signal: activeChatController.signal,
      headers: {
        "Content-Type": "application/json"
      },

      body: JSON.stringify({
        prompt: prompt
      })
    }
  );

  const data = await response.json();

  if (!response.ok) {
    throw new Error(
      data.error || "Image generation failed."
    );
  }

  if (
    typeof data.image !== "string" ||
    !data.image.startsWith("data:image/")
  ) {
    throw new Error(
      "The image-generation service returned an invalid image."
    );
  }

  return data.image;
}

async function sendPrompt(rawText) {
  const text = String(rawText || "").trim();

  const attachedImages = pendingImages.map(
    (image) => ({ ...image })
  );

  if (
    (!text && !attachedImages.length) ||
    isGenerating
  ) {
    return;
  }

  // Stop guest users after reaching either limit.
  // Do not send the blocked question to the AI.
  if (!currentUser && isGuestLimitReached()) {
    showGuestLimitPrompt();
    return;
  }

  if (!currentChatId) {
    currentChatId = createChatId();
  }

  activeChatController = new AbortController();
  
  isGenerating = true;
  
  updateSendButtonState();

  userInput.value = "";
  autoResizeTextarea();

  clearPendingImages();

  const userMessage = {
    role: "user",
    text,
    images: attachedImages,
    timestamp: Date.now(),
  };

  currentMessages.push(userMessage);

  appendMessageToView(userMessage);

  

  try {
    // =====================================
    // AI ASTRA IMAGE GENERATION ROUTING
    // =====================================

    const shouldGenerateImage =
      imageModeActive ||
      looksLikeImageGenerationRequest(text);

    if (shouldGenerateImage) {

      if (!text) {
        throw new Error("Please enter an image description.");
      }

      // Exit image mode after sending.
      setImageGenerationMode(false);
      showImageGenerationIndicator(text);

      // Request image from Cloudflare Worker.
      const generatedImage = await requestGeneratedImage(text);

      removeImageGenerationIndicator();

      // Create a unique storage key and save the image in IndexedDB.
      let generatedImageKey = "";

      try {
        const uniqueImageId = window.crypto?.randomUUID
          ? window.crypto.randomUUID()
          : `${Date.now()}_${Math.random().toString(36).slice(2)}`;

        generatedImageKey =
          `${currentChatId}_${uniqueImageId}`;

        await saveGeneratedImageToDB(
          generatedImageKey,
          generatedImage
        );
      } catch (storageError) {
        // Keep the generated image visible even if browser storage is unavailable.
        console.warn(
          "Generated image could not be saved for future sessions:",
          storageError
        );
        generatedImageKey = "";
      }

      const assistantMessage = {
        role: "assistant",
        text: "Here is the image I generated for your prompt.",
        generatedImage,
        generatedImageKey,
        imagePrompt: text,
        timestamp: Date.now(),
      };

      currentMessages.push(assistantMessage);

      appendMessageToView(assistantMessage);

      // Save text only. Do not store large Base64 images.
      if (currentUser) {
        await saveFirestoreMessagePair(
          currentChatId,
          userMessage,
          assistantMessage
        );
      } else {
        saveGuestMessagePair(
          currentChatId,
          userMessage,
          assistantMessage
        );
      }

      return;
    }

    showTypingIndicator();
    const history = currentMessages
      .slice(0, -1)
      .slice(-20)
      .map((message) => ({
        role:
          message.role === "assistant"
            ? "model"
            : "user",
        text: message.text || "",
      }))
      .filter((item) => item.text.trim());

    const images = attachedImages.map((image) => ({
      mimeType: image.mimeType,
      data: image.dataUrl,
    }));

    const [currentDateTime, weather] =
      await Promise.all([
        Promise.resolve(getCurrentDateTimeString()),
        getCurrentWeather(text),
      ]);
        const response = await fetch(
      `${WORKER_URL}/chat`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          message: text,
          images,
          history,
          currentDateTime,
          weather,
        }),
      }
    );

    const data = await response.json();

    removeTypingIndicator();

    if (!response.ok) {
      throw new Error(
        data.error || `Server error (${response.status})`
      );
    }

    const assistantMessage = {
      role: "assistant",
      text:
        typeof data.reply === "string"
          ? data.reply
          : "Sorry, I could not generate a response.",
      sources: Array.isArray(data.sources)
        ? data.sources
        : [],
      metaNotice: data.notice || "",
      timestamp: Date.now(),
    };

    currentMessages.push(assistantMessage);

    appendMessageToView(assistantMessage);

    // =====================================
    // GENERATE TITLE FOR NEW CONVERSATIONS
    // =====================================

    // =====================================
    // GENERATE AND UPDATE CHAT TITLE
    // =====================================

    let generatedTitle = null;

    try {
      // Send the complete conversation to Gemini.
      generatedTitle = await generateChatTitle(
        currentMessages
      );

      console.log(
        "Gemini generated/updated chat title:",
        generatedTitle
      );

    } catch (error) {
      console.warn(
        "Gemini title generation failed:",
        error
      );
    }

    // =====================================
    // SAVE CHAT HISTORY
    // =====================================

    if (currentUser) {
      await saveFirestoreMessagePair(
        currentChatId,
        userMessage,
        assistantMessage,
        generatedTitle
      );
    } else {
      saveGuestMessagePair(
        currentChatId,
        userMessage,
        assistantMessage,
        generatedTitle
      );

      // Check guest limits after saving the answer.
      if (isGuestLimitReached()) {
        showGuestLimitPrompt();
      }
    }
  } catch (error) {
    
    if (error.name === "AbortError") {
        removeTypingIndicator();
        removeImageGenerationIndicator();
        return;
    }

    removeTypingIndicator();
    removeImageGenerationIndicator();

    const errorMessage = {
      role: "assistant",
      text:
        `Error: ${error.message || "Unable to reach AI Astra."}`,
    };

    currentMessages.push(errorMessage);

    appendMessageToView(errorMessage);
  } finally {
    isGenerating = false;

    updateSendButtonState();
  }
}

// =====================================
// GEMINI LIVE VOICE CHAT
// =====================================

function setVoiceState(state, status) {
  if (voiceOrb) {
    voiceOrb.classList.remove(
      "listening",
      "speaking",
      "thinking"
    );

    if (state) {
      voiceOrb.classList.add(state);
    }
  }

  if (voiceStatus) {
    voiceStatus.textContent = status;
  }
}

function updateVoiceButtons() {
  if (voiceStartBtn) {
    voiceStartBtn.disabled =
      voiceSessionActive || voiceConnecting;
  }

  if (voiceMuteBtn) {
    voiceMuteBtn.disabled = !voiceSessionActive;

    voiceMuteBtn.textContent =
      voiceMicMuted ? "Unmute" : "Mute";
  }

  if (voiceStopBtn) {
    voiceStopBtn.disabled =
      !voiceSessionActive && !voiceConnecting;
  }
}

function float32ToPcm16Base64(samples) {
  const pcm16 = new Int16Array(samples.length);

  for (let i = 0; i < samples.length; i++) {
    const value = Math.max(
      -1,
      Math.min(1, samples[i])
    );

    pcm16[i] =
      value < 0
        ? value * 32768
        : value * 32767;
  }

  const bytes = new Uint8Array(pcm16.buffer);

  let binary = "";

  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(
      ...bytes.subarray(i, i + 0x8000)
    );
  }

  return btoa(binary);
}

function pcm16Base64ToFloat32(base64) {
  const binary = atob(base64);

  const bytes = new Uint8Array(binary.length);

  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }

  const count = Math.floor(bytes.length / 2);

  const output = new Float32Array(count);

  const view = new DataView(bytes.buffer);

  for (let i = 0; i < count; i++) {
    output[i] =
      view.getInt16(i * 2, true) / 32768;
  }

  return output;
}

// Resample microphone audio to 16 kHz.
function resampleAudio(input, inputRate, outputRate) {
  if (inputRate === outputRate) {
    return input;
  }

  const ratio = inputRate / outputRate;

  const outputLength = Math.floor(
    input.length / ratio
  );

  const output = new Float32Array(outputLength);

  for (let i = 0; i < outputLength; i++) {
    const position = i * ratio;

    const left = Math.floor(position);
    const right = Math.min(
      left + 1,
      input.length - 1
    );

    const fraction = position - left;

    output[i] =
      input[left] * (1 - fraction) +
      input[right] * fraction;
  }

  return output;
}

async function ensureVoicePlaybackContext() {
  const AudioContextClass =
    window.AudioContext ||
    window.webkitAudioContext;

  if (!voicePlaybackCtx) {
    voicePlaybackCtx = new AudioContextClass({
      sampleRate: LIVE_OUTPUT_SAMPLE_RATE,
    });
  }

  if (voicePlaybackCtx.state === "suspended") {
    await voicePlaybackCtx.resume();
  }

  return voicePlaybackCtx;
}

function stopVoicePlayback() {
  voiceActiveSources.forEach((source) => {
    try {
      source.stop();
      source.disconnect();
    } catch {
      // Already stopped
    }
  });

  voiceActiveSources = [];

  voiceNextPlayTime =
    voicePlaybackCtx?.currentTime || 0;
}

async function playVoiceAudio(base64Audio) {
  if (!voiceSessionActive || !base64Audio) {
    return;
  }

  try {
    const ctx = await ensureVoicePlaybackContext();

    const samples =
      pcm16Base64ToFloat32(base64Audio);

    if (!samples.length) return;

    const buffer = ctx.createBuffer(
      1,
      samples.length,
      LIVE_OUTPUT_SAMPLE_RATE
    );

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
      voiceActiveSources =
        voiceActiveSources.filter(
          (item) => item !== source
        );

      if (
        voiceSessionActive &&
        voiceActiveSources.length === 0
      ) {
        if (!voiceMicMuted) {
          setVoiceState(
            "listening",
            "Listening... Speak naturally to AI Astra."
          );
        }
      }
    };

    setVoiceState(
      "speaking",
      "AI Astra is speaking..."
    );
  } catch (error) {
    console.error("Voice playback error:", error);
  }
}

// =====================================
// MICROPHONE
// =====================================

async function startMicrophoneStream() {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error(
      "Microphone access is not supported."
    );
  }

  const stream =
    await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
      video: false,
    });

  voiceCaptureStream = stream;

  const AudioContextClass =
    window.AudioContext ||
    window.webkitAudioContext;

  const ctx = new AudioContextClass();

  if (ctx.state === "suspended") {
    await ctx.resume();
  }

  voiceCaptureCtx = ctx;

  const source =
    ctx.createMediaStreamSource(stream);

  voiceCaptureSource = source;

  const processor =
    ctx.createScriptProcessor(4096, 1, 1);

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

    const input =
      event.inputBuffer.getChannelData(0);

    const resampled = resampleAudio(
      input,
      ctx.sampleRate,
      LIVE_INPUT_SAMPLE_RATE
    );

    const base64 =
      float32ToPcm16Base64(resampled);

    try {
      voiceSocket.send(
        JSON.stringify({
          realtimeInput: {
            audio: {
              mimeType: "audio/pcm;rate=16000",
              data: base64,
            },
          },
        })
      );
    } catch (error) {
      console.error(
        "Microphone sending error:",
        error
      );
    }
  };

  source.connect(processor);

  // A zero-gain connection keeps the audio processing graph active
  // without playing microphone audio through the speakers.
  const silentGain = ctx.createGain();

  silentGain.gain.value = 0;

  processor.connect(silentGain);
  silentGain.connect(ctx.destination);
}

// =====================================
// LIVE SERVER MESSAGES
// =====================================

async function decodeSocketMessage(data) {
  if (typeof data === "string") {
    return data;
  }

  if (data instanceof Blob) {
    return await data.text();
  }

  if (data instanceof ArrayBuffer) {
    return new TextDecoder().decode(data);
  }

  return "";
}

async function handleLiveServerMessage(rawData) {
  try {
    const text = await decodeSocketMessage(rawData);

    if (!text) return;

    const message = JSON.parse(text);

    // Voice connection setup completed.
    if (message.setupComplete) {
      voiceSetupComplete = true;

      updateVoiceButtons();

      try {
        await startMicrophoneStream();

        setVoiceState(
          "listening",
          "Listening... Speak naturally to AI Astra."
        );
      } catch (error) {
        setVoiceState(
          "",
          `Microphone error: ${error.message}`
        );
      }

      return;
    }

    // Process Gemini Live server responses.
    if (message.serverContent) {
      const serverContent = message.serverContent;

      // Handle interruptions.
      if (serverContent.interrupted) {
        stopVoicePlayback();

        setVoiceState(
          "listening",
          "Listening... Go ahead."
        );
      }

      // Play audio received from Gemini.
      const parts =
        serverContent.modelTurn?.parts || [];

      for (const part of parts) {
        if (
          part.inlineData?.data &&
          String(part.inlineData.mimeType || "")
            .startsWith("audio/pcm")
        ) {
          await playVoiceAudio(
            part.inlineData.data
          );
        }
      }

      // Handle completion of the voice response.
      if (
        serverContent.turnComplete &&
        voiceActiveSources.length === 0
      ) {
        setVoiceState(
          "listening",
          "Listening... Speak naturally to AI Astra."
        );
      }
    }

    if (message.goAway) {
      console.warn(
        "Gemini Live session is preparing to close."
      );
    }

  } catch (error) {
    console.error(
      "Live server message error:",
      error
    );
  }
}

// =====================================
// START VOICE SESSION
// =====================================

async function startVoiceSession() {
  if (voiceSessionActive || voiceConnecting) {
    return;
  }

  voiceConnecting = true;
  voiceMicMuted = false;
  voiceSetupComplete = false;

  updateVoiceButtons();

  if (voiceOverlay) {
    voiceOverlay.hidden = false;
    voiceOverlay.classList.remove("hidden");
  }

  setVoiceState(
    "thinking",
    "Connecting to AI Astra..."
  );

  try {
    // Start audio context from the button interaction.
    await ensureVoicePlaybackContext();

    // Get temporary voice token from Worker.
    const response = await fetch(
      VOICE_TOKEN_ENDPOINT,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
      }
    );

    const tokenData = await response.json();

    if (!response.ok || !tokenData.token) {
      throw new Error(
        tokenData.error ||
        "Could not get Gemini voice token."
      );
    }

    const token = tokenData.token;

    const model =
      tokenData.model || "models/gemini-3.8-live";

    const socketUrl =
      `${LIVE_WS_BASE}?access_token=${encodeURIComponent(token)}`;

    const socket = new WebSocket(socketUrl);

    voiceSocket = socket;

    socket.onopen = () => {
      voiceSessionActive = true;
      voiceConnecting = false;

      updateVoiceButtons();

      setVoiceState(
        "thinking",
        "Setting up AI Astra Voice Chat..."
      );

      const setup = {
        setup: {
          model,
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
                text: `
You are AI Astra, a helpful voice assistant.

Speak naturally and clearly.
Use simple English.
Give short and understandable answers.
Help with learning, programming, maths and general questions.
Be friendly, accurate and respectful.
Your name is AI Astra.
                `,
              },
            ],
          },
        },
      };

      socket.send(JSON.stringify(setup));
    };

    socket.onmessage = (event) => {
      handleLiveServerMessage(event.data);
    };

    socket.onerror = (error) => {
      console.error(
        "Gemini Live WebSocket error:",
        error
      );

      setVoiceState(
        "",
        "Voice connection error. Please try again."
      );
    };

    socket.onclose = (event) => {
      console.log(
        "Gemini Live closed:",
        event.code,
        event.reason
      );

      const wasActive = voiceSessionActive;

      cleanupVoiceResources();

      updateVoiceButtons();

      if (wasActive && voiceOverlay && !voiceOverlay.hidden) {
        setVoiceState(
          "",
          `Voice session ended. ${event.reason || "You can start again."}`
        );
      }
    };
  } catch (error) {
    console.error(
      "Could not start Gemini Live:",
      error
    );

    cleanupVoiceResources();

    setVoiceState(
      "",
      `Could not start voice chat: ${error.message}`
    );

    updateVoiceButtons();
  } finally {
    voiceConnecting = false;
  }
}

// =====================================
// CLEANUP VOICE
// =====================================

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
      // Ignore
    }

    voiceCaptureProcessor = null;
  }

  if (voiceCaptureSource) {
    try {
      voiceCaptureSource.disconnect();
    } catch {
      // Ignore
    }

    voiceCaptureSource = null;
  }

  if (voiceCaptureStream) {
    voiceCaptureStream.getTracks().forEach(
      (track) => track.stop()
    );

    voiceCaptureStream = null;
  }

  if (voiceCaptureCtx) {
    voiceCaptureCtx.close().catch(() => {});
    voiceCaptureCtx = null;
  }

  if (voiceSocket) {
    const socket = voiceSocket;

    voiceSocket = null;

    socket.onopen = null;
    socket.onmessage = null;
    socket.onerror = null;
    socket.onclose = null;

    if (
      socket.readyState === WebSocket.OPEN ||
      socket.readyState === WebSocket.CONNECTING
    ) {
      socket.close();
    }
  }

  updateVoiceButtons();
}

function stopVoiceSession() {
  cleanupVoiceResources();

  if (voiceOverlay) {
    voiceOverlay.hidden = true;
    voiceOverlay.classList.add("hidden");
  }
}

function toggleVoiceMute() {
  if (!voiceSessionActive) return;

  voiceMicMuted = !voiceMicMuted;

  if (voiceMuteBtn) {
    voiceMuteBtn.classList.toggle(
      "muted",
      voiceMicMuted
    );
  }

  if (voiceMicMuted) {
    setVoiceState(
      "",
      "Microphone muted."
    );
  } else {
    setVoiceState(
      "listening",
      "Listening... Speak naturally to AI Astra."
    );
  }

  updateVoiceButtons();
}

// =====================================
// ATTACHMENT EVENTS
// =====================================

function closeAttachmentMenu() {
  if (attachmentMenu) {
    attachmentMenu.hidden = true;
  }

  attachBtn?.setAttribute(
    "aria-expanded",
    "false"
  );
}

function openAttachmentMenu() {
  if (!attachmentMenu) return;

  attachmentMenu.hidden = !attachmentMenu.hidden;

  attachBtn?.setAttribute(
    "aria-expanded",
    String(!attachmentMenu.hidden)
  );
}

function connectFileInput(input) {
  if (!input) return;

  input.addEventListener("change", async (event) => {
    const files = Array.from(
      event.target.files || []
    );

    if (!files.length) return;

    const availableSlots =
      MAX_ATTACHED_IMAGES - pendingImages.length;

    if (availableSlots <= 0) {
      alert(
        `You can attach up to ${MAX_ATTACHED_IMAGES} images.`
      );

      input.value = "";
      return;
    }

    for (const file of files.slice(0, availableSlots)) {
      try {
        const image = await prepareImageFile(file);

        pendingImages.push(image);
      } catch (error) {
        alert(error.message);
      }
    }

    renderAttachmentPreview();

    updateSendButtonState();

    input.value = "";
  });
}

// =====================================
// EVENT LISTENERS
// =====================================

// =====================================
// CREATE IMAGE MENU OPTION
// =====================================

if (attachmentMenu) {
  const createImageOption = document.createElement("button");

  createImageOption.type = "button";
  createImageOption.id = "createImageOption";
  createImageOption.textContent = "🎨 Create Image";

  attachmentMenu.appendChild(createImageOption);

  createImageOption.addEventListener("click", () => {
    closeAttachmentMenu();
    setImageGenerationMode(true);
  });
}

// =====================================
// IMAGE GENERATION MODE INDICATOR
// =====================================

function setImageGenerationMode(enabled) {
  imageModeActive = enabled;

  if (imageModeIndicator) {
    imageModeIndicator.remove();
    imageModeIndicator = null;
  }

  const inputArea = document.querySelector(".input-area");

  if (enabled && inputArea && chatForm) {
    imageModeIndicator = document.createElement("div");

    imageModeIndicator.style.cssText = `
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 9px 14px;
      margin: 0 auto 8px;
      max-width: 850px;
      border-radius: 12px;
      background: rgba(59, 130, 246, 0.12);
      color: #3b82f6;
      font-size: 13px;
    `;

    const label = document.createElement("span");
    label.textContent = "🎨 Image Generation Mode";

    const closeButton = document.createElement("button");
    closeButton.type = "button";
    closeButton.textContent = "×";
    closeButton.style.cssText = `
      border: none;
      background: transparent;
      color: inherit;
      font-size: 22px;
      cursor: pointer;
    `;

    closeButton.addEventListener("click", () => {
      setImageGenerationMode(false);
    });

    imageModeIndicator.append(label, closeButton);

    inputArea.insertBefore(imageModeIndicator, chatForm);
  }
}

// Sidebar
sidebarToggleBtn?.addEventListener(
  "click",
  toggleSidebar
);

newChatBtn?.addEventListener("click", () => {
  startNewChat();
  closeSidebarOnMobile();
});

// Header authentication
openSignInBtn?.addEventListener("click", () => {
  openAuthModal("signup");
});

openLoginBtn?.addEventListener("click", () => {
  openAuthModal("login");
});

// Authentication
signUpBtn?.addEventListener(
  "click",
  handleSignUp
);

// Google Sign-In
const googleProvider = new GoogleAuthProvider();

googleProvider.setCustomParameters({
  prompt: "select_account"
});

googleSignInBtn?.addEventListener("click", async () => {
  try {
    if (authStatus) {
      authStatus.textContent = "Opening Google Sign-In...";
    }

    const result = await signInWithPopup(auth, googleProvider);

    if (result.user) {
      closeAuthModal();

      if (authStatus) {
        authStatus.textContent = "Google sign-in successful!";
      }

      console.log("Google Sign-In Successful:", result.user);
    }

  } catch (error) {
    console.error("Google Sign-In Error:", error);

    if (authStatus) {
      authStatus.textContent =
        error.message || "Google sign-in failed.";
    }
  }
});

// =====================================
// SETTINGS AND PROFILE EVENTS
// =====================================

// Open Settings from header or sidebar
headerProfileBtn?.addEventListener("click", () => {
    window.location.href = "./profile.html";
});
sidebarProfileBtn?.addEventListener("click", () => {
    window.location.href = "./profile.html";
});

// Settings -> Account Profile
settingsAccountBtn?.addEventListener("click", openAccountProfile);

// Account Profile -> Settings
accountProfileBackBtn?.addEventListener("click", goBackToSettings);

// Settings -> Chat
settingsBackBtn?.addEventListener("click", closeProfile);

// Logout from Account Profile
accountProfileLogoutBtn?.addEventListener("click", handleLogout);

// Switch Account screen
switchAccountBtn?.addEventListener("click", () => {
  hideAllSettingsScreens();

  if (switchAccountModal) {
    switchAccountModal.hidden = false;
  }

  activeSettingsScreen = "switch";
});

// Switch Account -> Settings
switchAccountBackBtn?.addEventListener("click", goBackToSettings);

// Settings subpage -> Settings
settingsSubpageBackBtn?.addEventListener("click", goBackToSettings);

// Information menu
settingsInfoBtn?.addEventListener("click", (event) => {
  event.stopPropagation();

  if (settingsInfoMenu) {
    settingsInfoMenu.hidden = !settingsInfoMenu.hidden;
  }
});

// Profile -> Switch Account screen
profileSwitchAccountBtn?.addEventListener("click", () => {
  hideAllSettingsScreens();

  if (switchAccountModal) {
    switchAccountModal.hidden = false;
  }

  activeSettingsScreen = "switch";
});

// =====================================
// PROFILE SETTINGS SUBPAGES
// =====================================

document.querySelectorAll("[data-profile-setting]").forEach((button) => {
  button.addEventListener("click", () => {
    const settingName = button.dataset.profileSetting;

    hideAllSettingsScreens();

    if (settingsSubpage && settingsSubpageTitle) {
      settingsSubpage.hidden = false;
      settingsSubpageTitle.textContent = settingName;
    }

    if (settingsSubpageContent) {
      settingsSubpageContent.innerHTML = "";

      const message = document.createElement("p");
      message.textContent = `${settingName} settings will be available here.`;

      settingsSubpageContent.appendChild(message);
    }

    activeSettingsScreen = "subpage";
  });
});

// Close information menu when clicking elsewhere
document.addEventListener("click", (event) => {
  if (
    settingsInfoMenu &&
    !settingsInfoMenu.contains(event.target) &&
    !settingsInfoBtn?.contains(event.target)
  ) {
    settingsInfoMenu.hidden = true;
  }
});

// =====================================
// ENTER TO SEND PREFERENCE
// =====================================

userInput?.addEventListener("keydown", (event) => {
  if (event.key !== "Enter" || event.isComposing) {
    return;
  }

  const savedPreference =
    localStorage.getItem("ai_astra_enter_to_send");

  // Default: Enter to send is ON.
  const enterToSend =
    savedPreference === null
      ? true
      : savedPreference === "true";

  if (enterToSend && !event.shiftKey) {
    event.preventDefault();

    if (!isGenerating) {
      chatForm?.requestSubmit();
    }

    return;
  }

  if (!enterToSend && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();

    if (!isGenerating) {
      chatForm?.requestSubmit();
    }
  }
});

// Chat form

chatForm?.addEventListener("submit", (event) => {
    event.preventDefault();

    if (isGenerating) {
        stopAIResponse();
        return;
    }

    sendPrompt(userInput?.value || "");
});

// Enable Send button when typing
userInput?.addEventListener("input", () => {
  updateSendButtonState();
  autoResizeTextarea();
});

// Attachment button
attachBtn?.addEventListener("click", (event) => {
  event.preventDefault();
  openAttachmentMenu();
});

// Camera option
cameraOption?.addEventListener("click", () => {
  closeAttachmentMenu();
  cameraInput?.click();
});

// Photos option
photosOption?.addEventListener("click", () => {
  closeAttachmentMenu();
  photosInput?.click();
});

// Files option
filesOption?.addEventListener("click", () => {
  closeAttachmentMenu();
  filesInput?.click();
});

// Connect file inputs
connectFileInput(cameraInput);
connectFileInput(photosInput);
connectFileInput(filesInput);

// Voice overlay
openVoiceBtn?.addEventListener("click", () => {
  if (voiceOverlay) {
    voiceOverlay.hidden = false;
    voiceOverlay.classList.remove("hidden");
  }

  setVoiceState(
    "",
    "Press Start to begin."
  );

  updateVoiceButtons();
});

voiceStartBtn?.addEventListener(
  "click",
  startVoiceSession
);

voiceCloseBtn?.addEventListener(
  "click",
  stopVoiceSession
);

voiceStopBtn?.addEventListener(
  "click",
  stopVoiceSession
);

voiceMuteBtn?.addEventListener(
  "click",
  toggleVoiceMute
);

// Close menus when clicking outside.
document.addEventListener("click", (event) => {
  if (
    attachmentMenu &&
    !attachmentMenu.hidden &&
    !attachmentMenu.contains(event.target) &&
    !attachBtn?.contains(event.target)
  ) {
    closeAttachmentMenu();
  }

  if (
    window.innerWidth <= 768 &&
    sidebarEl?.classList.contains("open") &&
    !sidebarEl.contains(event.target) &&
    !sidebarToggleBtn?.contains(event.target)
  ) {
    closeSidebarOnMobile();
  }
});

// Close modals by clicking outside their boxes.
authModal?.addEventListener("click", (event) => {
  if (event.target === authModal) {
    closeAuthModal();
  }
});

profileModal?.addEventListener("click", (event) => {
  if (event.target === profileModal) {
    closeProfile();
  }
});

// Keyboard shortcut
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    closeAttachmentMenu();
    closeAuthModal();
    closeProfile();
  }
});

// Cleanup before leaving the page.
window.addEventListener("beforeunload", () => {
  cleanupVoiceResources();
});

// =====================================
// FIREBASE AUTH STATE
// =====================================

onAuthStateChanged(auth, (user) => {
  console.log("AI Astra Firebase Auth User:", user);
  currentUser = user || null;
  console.log(
  "Google provider:",
  user?.providerData?.map(p => ({
    providerId: p.providerId,
    hasPhoto: !!p.photoURL
  }))
);
  console.log("Google Profile Photo:", user?.photoURL);
  if (currentUser) {
  hideGuestLimitPrompt();
}

  updateAuthUI(currentUser);

  unsubscribeUserHistory();

  currentChatId = createChatId();
  currentMessages = [];

  clearPendingImages();

  renderMessages([]);

  updateSendButtonState();

  if (currentUser) {
   loadUserProfile();
   subscribeUserHistory(currentUser.uid);
} else {
  renderGuestHistorySidebar();

  const savedActiveChatId =
    localStorage.getItem(GUEST_ACTIVE_KEY);

  if (savedActiveChatId) {
    selectGuestChat(savedActiveChatId);
  }

  if (isGuestLimitReached()) {
    showGuestLimitPrompt();
  }
}
});

// =====================================
// INITIALIZATION
// =====================================

createAttachmentPreview();

renderGuestHistorySidebar();

updateSendButtonState();

updateVoiceButtons();

/* =========================================
   AI ASTRA - MOBILE KEYBOARD HANDLING
========================================= */

(function () {
  const app = document.querySelector(".app");
  const userInput = document.getElementById("userInput");

  if (!app || !userInput) {
    console.warn("AI Astra: Keyboard elements not found.");
    return;
  }

  function updateKeyboardPosition() {
    if (window.innerWidth > 768) {
      app.style.removeProperty("--app-height");
      app.style.removeProperty("--keyboard-height");
      return;
    }

    const viewport = window.visualViewport;

    if (!viewport) {
      app.style.setProperty(
        "--app-height",
        `${window.innerHeight}px`
      );
      return;
    }

    const keyboardHeight = Math.max(
      0,
      window.innerHeight -
        viewport.height -
        viewport.offsetTop
    );

    app.style.setProperty(
      "--app-height",
      `${viewport.height}px`
    );

    app.style.setProperty(
      "--keyboard-height",
      `${keyboardHeight}px`
    );
  }

  if (window.visualViewport) {
    window.visualViewport.addEventListener(
      "resize",
      updateKeyboardPosition
    );

    window.visualViewport.addEventListener(
      "scroll",
      updateKeyboardPosition
    );
  }

  window.addEventListener(
    "resize",
    updateKeyboardPosition
  );

  window.addEventListener(
    "orientationchange",
    () => {
      setTimeout(updateKeyboardPosition, 300);
    }
  );

  userInput.addEventListener("focus", () => {
    setTimeout(updateKeyboardPosition, 150);
  });

  userInput.addEventListener("blur", () => {
    setTimeout(updateKeyboardPosition, 150);
  });

  updateKeyboardPosition();

  console.log("AI Astra: Mobile keyboard handling initialized.");
})();
console.log("AI Astra initialized successfully.");

// Scroll chat messages to the bottom
function scrollToBottom() {
    if (!messagesEl) return;

    requestAnimationFrame(() => {
        messagesEl.scrollTop = messagesEl.scrollHeight;
    });
}

// =====================================
// CUSTOMIZE AI ASTRA - THEME SETTINGS
// =====================================

customizeAstraBtn?.addEventListener("click", () => {
  // Open the settings subpage
  settingsModal.hidden = true;
  settingsSubpage.hidden = false;

  settingsSubpageTitle.textContent = "Customize AI Astra";

  const currentTheme =
    localStorage.getItem(ASTRA_THEME_KEY) || "dark";

  settingsSubpageContent.innerHTML = `
    <div class="theme-settings">

      <h3>Appearance</h3>

      <p>Choose how AI Astra looks.</p>

      <button
        class="theme-option"
        data-theme-choice="dark"
        type="button"
      >
        🌙 Dark mode
        <span class="theme-check"></span>
      </button>

      <button
        class="theme-option"
        data-theme-choice="light"
        type="button"
      >
        ☀️ Light mode
        <span class="theme-check"></span>
      </button>

    </div>
  `;

  function updateThemeSelection() {
    document.querySelectorAll("[data-theme-choice]").forEach(button => {
      const isSelected =
        button.dataset.themeChoice ===
        localStorage.getItem(ASTRA_THEME_KEY);
            button.classList.toggle("active", isSelected);

      button.querySelector(".theme-check").textContent =
        isSelected ? "✓" : "";
    });
  }

  settingsSubpageContent
    .querySelectorAll("[data-theme-choice]")
    .forEach(button => {
      button.addEventListener("click", () => {
        applyAstraTheme(button.dataset.themeChoice);
        updateThemeSelection();
      });
    });

  updateThemeSelection();
});

      
