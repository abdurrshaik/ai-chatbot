import {
    auth,
    createUserWithEmailAndPassword,
    signInWithEmailAndPassword,
    signOut,
    onAuthStateChanged
} from "./firebase.js";

document.addEventListener("DOMContentLoaded", function () {
    // Current date and time from the user's device
    function getDeviceDateTime() {
        return new Date().toLocaleString();
    }

    // =====================================
    // AI ASTRA WEATHER AND LOCATION
    // =====================================

    async function getCurrentWeather() {
        if (!navigator.geolocation) {
            throw new Error("Location is not supported by this browser.");
        }

        const position = await new Promise(function (resolve, reject) {
            navigator.geolocation.getCurrentPosition(
                resolve,
                function (error) {
                    reject(
                        new Error(
                            error.code === 1
                                ? "Location permission was denied. Please allow location access."
                                : "Could not access your location. Please try again."
                        )
                    );
                },
                {
                    enableHighAccuracy: false,
                    timeout: 15000,
                    maximumAge: 300000
                }
            );
        });

        const latitude = position.coords.latitude;
        const longitude = position.coords.longitude;

        const weatherURL =
            "https://api.open-meteo.com/v1/forecast" +
            "?latitude=" + latitude +
            "&longitude=" + longitude +
            "&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m" +
            "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max" +
            "&forecast_days=2" +
            "&timezone=auto";

        const weatherResponse = await fetch(weatherURL);

        if (!weatherResponse.ok) {
            throw new Error("Weather service is unavailable.");
        }

        const weatherData = await weatherResponse.json();

        if (!weatherData.current || !weatherData.daily) {
            throw new Error("Weather information is unavailable.");
        }

        const locationURL =
            "https://api.bigdatacloud.net/data/reverse-geocode-client" +
            "?latitude=" + latitude +
            "&longitude=" + longitude +
            "&localityLanguage=en";

        const locationResponse = await fetch(locationURL);

        if (!locationResponse.ok) {
            throw new Error("Could not identify your location.");
        }

        const locationData = await locationResponse.json();

        const placeName =
            locationData.city ||
            locationData.locality ||
            locationData.principalSubdivision ||
            "Unknown location";

        return {
            location: {
                latitude: latitude,
                longitude: longitude,
                place: placeName,
                district: locationData.locality || "",
                state: locationData.principalSubdivision || "",
                country: locationData.countryName || ""
            },
            current: weatherData.current,
            forecast: weatherData.daily,
            timezone: weatherData.timezone
        };
    }

    // =========================================
    // FIREBASE AUTHENTICATION ELEMENTS
    // =========================================

    const authModal = document.getElementById("authModal");
    const openSignInBtn = document.getElementById("openSignInBtn");
    const openLoginBtn = document.getElementById("openLoginBtn");
    const headerProfileBtn = document.getElementById("headerProfileBtn");
    const sidebarProfileBtn = document.getElementById("sidebarProfileBtn");
    const closeAuthBtn = document.getElementById("closeAuthBtn");
    const authTitle = document.getElementById("authTitle");
    const authDescription = document.getElementById("authDescription");
    const authForm = document.getElementById("authForm");

    const authEmail = document.getElementById("authEmail");
    const authPassword = document.getElementById("authPassword");
    const signUpBtn = document.getElementById("signUpBtn");
    const logoutBtn = document.getElementById("logoutBtn");
    const loggedOutView = document.getElementById("loggedOutView");
    const loggedInView = document.getElementById("loggedInView");
    const userEmail = document.getElementById("userEmail");
    const headerProfileAvatar = document.querySelector("#headerProfileBtn .profile-avatar");
    const sidebarProfileAvatar = document.querySelector("#sidebarProfileBtn .profile-avatar");
    const authStatus = document.getElementById("authStatus");

    // Profile screen elements
    const profileModal = document.getElementById("profileModal");
    const profileCloseBtn = document.getElementById("profileCloseBtn");
    const profileName = document.getElementById("profileName");
    const profileEmail = document.getElementById("profileEmail");
    const profileAvatar = document.getElementById("profileAvatar");
    const profileLogoutBtn = document.getElementById("profileLogoutBtn");
    const openSettingsBtn = document.getElementById("openSettingsBtn");
    const profileStatus = document.getElementById("profileStatus");

    function openAuthPopup(title, description) {
        if (!authModal) return;

        if (authTitle) authTitle.textContent = title;
        if (authDescription) authDescription.textContent = description;
        if (authStatus) authStatus.textContent = "";

        authModal.hidden = false;

        if (authEmail) authEmail.focus();
    }

    function openProfile() {
        if (!profileModal) return;

        if (profileStatus) {
            profileStatus.textContent = "";
        }

        profileModal.hidden = false;
    }

    function closeProfile() {
        if (profileModal) {
            profileModal.hidden = true;
        }
    }

    if (profileCloseBtn) {
        profileCloseBtn.addEventListener("click", closeProfile);
    }

    if (profileModal) {
        profileModal.addEventListener("click", function (event) {
            if (event.target === profileModal) {
                closeProfile();
            }
        });
    }

    if (headerProfileBtn) {
        headerProfileBtn.addEventListener("click", openProfile);
    }

    if (sidebarProfileBtn) {
        sidebarProfileBtn.addEventListener("click", openProfile);
    }

    if (openSignInBtn) {
        openSignInBtn.addEventListener("click", function () {
            openAuthPopup(
                "Create Your Account",
                "Create an account to get started."
            );
        });
    }

    if (openLoginBtn) {
        openLoginBtn.addEventListener("click", function () {
            openAuthPopup(
                "Welcome Back",
                "Log in to your AI Astra account."
            );
        });
    }

    if (closeAuthBtn && authModal) {
        closeAuthBtn.addEventListener("click", function () {
            authModal.hidden = true;
        });

        authModal.addEventListener("click", function (event) {
            if (event.target === authModal) {
                authModal.hidden = true;
            }
        });

        document.addEventListener("keydown", function (event) {
            if (event.key === "Escape" && !authModal.hidden) {
                authModal.hidden = true;
            }
        });
    }

    function getAuthErrorMessage(code) {
        const messages = {
            "auth/invalid-email":
                "Please enter a valid email address.",
            "auth/email-already-in-use":
                "This email already has an account. Please log in.",
            "auth/weak-password":
                "Choose a stronger password with at least 6 characters.",
            "auth/invalid-credential":
                "Email or password is incorrect.",
            "auth/too-many-requests":
                "Too many attempts. Please try again later.",
            "auth/network-request-failed":
                "Network error. Check your internet connection.",
            "auth/operation-not-allowed":
                "Email/password sign-in is not enabled in Firebase."
        };

        return messages[code] || "Something went wrong. Please try again.";
    }

    // Create a new Firebase account
    if (signUpBtn) {
        signUpBtn.addEventListener("click", async function () {
            const email = authEmail ? authEmail.value.trim() : "";
            const password = authPassword ? authPassword.value : "";

            if (!email || !password) {
                if (authStatus) {
                    authStatus.textContent = "Please enter your email and password.";
                }
                return;
            }

            if (password.length < 6) {
                if (authStatus) {
                    authStatus.textContent =
                        "Choose a password with at least 6 characters.";
                }
                return;
            }

            try {
                signUpBtn.disabled = true;

                if (authStatus) {
                    authStatus.textContent = "Creating your account...";
                }

                await createUserWithEmailAndPassword(auth, email, password);

                if (authStatus) {
                    authStatus.textContent = "Account created successfully!";
                }

                if (authPassword) authPassword.value = "";
            } catch (error) {
                console.error("Firebase sign-up error:", error);

                if (authStatus) {
                    authStatus.textContent = getAuthErrorMessage(error.code);
                }
            } finally {
                signUpBtn.disabled = false;
            }
        });
    }

    // Log in when the popup form is submitted
    if (authForm) {
        authForm.addEventListener("submit", async function (event) {
            event.preventDefault();

            const email = authEmail ? authEmail.value.trim() : "";
            const password = authPassword ? authPassword.value : "";

            if (!email || !password) {
                if (authStatus) {
                    authStatus.textContent = "Please enter your email and password.";
                }
                return;
            }

            const loginButton = document.getElementById("loginBtn");

            try {
                if (loginButton) loginButton.disabled = true;

                if (authStatus) {
                    authStatus.textContent = "Logging in...";
                }

                await signInWithEmailAndPassword(auth, email, password);

                if (authStatus) {
                    authStatus.textContent = "Logged in successfully!";
                }

                if (authPassword) authPassword.value = "";
            } catch (error) {
                console.error("Firebase login error:", error);

                if (authStatus) {
                    authStatus.textContent = getAuthErrorMessage(error.code);
                }
            } finally {
                if (loginButton) loginButton.disabled = false;
            }
        });
    }

    // Log out
    if (logoutBtn) {
        logoutBtn.addEventListener("click", async function () {
            try {
                await signOut(auth);

                if (authStatus) {
                    authStatus.textContent = "You have logged out.";
                }
            } catch (error) {
                console.error("Firebase logout error:", error);

                if (authStatus) {
                    authStatus.textContent = "Could not log out. Please try again.";
                }
            }
        });
    }

    // Log out from the profile screen
    if (profileLogoutBtn) {
        profileLogoutBtn.addEventListener("click", async function () {
            if (profileStatus) {
                profileStatus.textContent = "Logging out...";
            }

            try {
                await signOut(auth);
                closeProfile();

                if (authStatus) {
                    authStatus.textContent = "You have logged out.";
                }
            } catch (error) {
                console.error("Profile logout error:", error);

                if (profileStatus) {
                    profileStatus.textContent =
                        "Could not log out. Please try again.";
                }
            }
        });
    }

    // Settings button
    if (openSettingsBtn) {
        openSettingsBtn.addEventListener("click", function () {
            if (profileStatus) {
                profileStatus.textContent =
                    "Settings screen will be added in the next step.";
            }
        });
    }

    // Update account and profile UI when Firebase auth changes
    onAuthStateChanged(auth, function (user) {
        if (user) {
            if (headerProfileBtn) headerProfileBtn.hidden = false;
            if (sidebarProfileBtn) sidebarProfileBtn.hidden = false;
            if (openSignInBtn) openSignInBtn.hidden = true;
            if (openLoginBtn) openLoginBtn.hidden = true;

            if (loggedOutView) loggedOutView.hidden = true;
            if (loggedInView) loggedInView.hidden = false;

            if (userEmail) {
                userEmail.textContent = user.email || "Signed in";
            }

            if (authTitle) authTitle.textContent = "Your Account";

            if (authDescription) {
                authDescription.textContent = "You are signed in to AI Astra.";
            }

            const email = user.email || "";
            const name =
                user.displayName ||
                (email ? email.split("@")[0] : "AI Astra User");

            if (profileName) profileName.textContent = name;
            if (profileEmail) profileEmail.textContent = email;

            const initial = name.trim().charAt(0).toUpperCase() || "👤";

            [headerProfileAvatar, sidebarProfileAvatar].forEach(function (avatar) {
                if (!avatar) return;

                if (user.photoURL) {
                    avatar.textContent = "";
                    avatar.style.backgroundImage = `url("${user.photoURL}")`;
                    avatar.style.backgroundSize = "cover";
                    avatar.style.backgroundPosition = "center";
                } else {
                    avatar.style.backgroundImage = "none";
                    avatar.textContent = initial;
                }
            });

            if (profileAvatar) {
                if (user.photoURL) {
                    profileAvatar.textContent = "";
                    profileAvatar.style.backgroundImage = `url("${user.photoURL}")`;
                    profileAvatar.style.backgroundSize = "cover";
                    profileAvatar.style.backgroundPosition = "center";
                } else {
                    profileAvatar.style.backgroundImage = "none";
                    profileAvatar.textContent = initial;
                }
            }
        } else {
            if (headerProfileBtn) headerProfileBtn.hidden = true;
            if (sidebarProfileBtn) sidebarProfileBtn.hidden = true;
            if (openSignInBtn) openSignInBtn.hidden = false;
            if (openLoginBtn) openLoginBtn.hidden = false;

            if (loggedOutView) loggedOutView.hidden = false;
            if (loggedInView) loggedInView.hidden = true;
            if (userEmail) userEmail.textContent = "";

            if (profileName) profileName.textContent = "Your Profile";
            if (profileEmail) profileEmail.textContent = "";

            if (profileAvatar) {
                profileAvatar.style.backgroundImage = "none";
                profileAvatar.textContent = "👤";
            }

            [headerProfileAvatar, sidebarProfileAvatar].forEach(function (avatar) {
                if (!avatar) return;

                avatar.style.backgroundImage = "none";
                avatar.textContent = "👤";
            });

            closeProfile();
        }
    });

    // =========================================
    // CHATBOT ELEMENTS
    // =========================================

    const form = document.getElementById("chatForm");
    const input = document.getElementById("userInput");
    const messages = document.getElementById("messages");
    const chatHistoryList = document.getElementById("chatHistoryList");

    const attachBtn = document.getElementById("attachBtn");
    const attachmentMenu = document.getElementById("attachmentMenu");

    const cameraInput = document.getElementById("cameraInput");
    const photosInput = document.getElementById("photosInput");
    const filesInput = document.getElementById("filesInput");

    const cameraOption = document.getElementById("cameraOption");
    const photosOption = document.getElementById("photosOption");
    const filesOption = document.getElementById("filesOption");

    const newChatBtn = document.getElementById("newChatBtn");
    const sidebar = document.querySelector(".sidebar");
    const sidebarToggle = document.getElementById("sidebarToggle");
    const app = document.querySelector(".app");

    if (!form || !input || !messages) {
        console.error("Chatbot HTML elements were not found.");
        return;
    }

    const API_URL =
        "https://my-ai-chatbot-api.abdurrshaik.workers.dev/chat";

    const STORAGE_KEY = "aiChatbotConversationsV1";

    const MAX_IMAGES = 3;
    const MAX_IMAGE_SIZE = 5 * 1024 * 1024;

    const ALLOWED_IMAGE_TYPES = [
        "image/jpeg",
        "image/png",
        "image/webp",
        "image/gif"
    ];

    let selectedImages = [];
    let isSending = false;

    // =========================================
    // IMAGE PREVIEW AREA
    // =========================================

    const inputArea = document.querySelector(".input-area");

    let previewArea = document.getElementById("attachmentPreview");

    if (!previewArea) {
        previewArea = document.createElement("div");
        previewArea.id = "attachmentPreview";
        previewArea.className = "attachment-preview";
    }

    previewArea.setAttribute("aria-label", "Selected image attachments");

    if (inputArea && form) {
        inputArea.insertBefore(previewArea, form);
    }

    // =========================================
    // ATTACHMENT STATUS MESSAGE
    // =========================================

    let attachmentStatus = document.getElementById("attachmentStatus");

    if (!attachmentStatus) {
        attachmentStatus = document.createElement("div");
        attachmentStatus.id = "attachmentStatus";
        attachmentStatus.setAttribute("aria-live", "polite");
        attachmentStatus.style.fontSize = "12px";
        attachmentStatus.style.margin = "0 auto 6px";
        attachmentStatus.style.maxWidth = "900px";
        attachmentStatus.style.overflowWrap = "anywhere";

        if (inputArea && form) {
            inputArea.insertBefore(attachmentStatus, form);
        }
    }

    function setAttachmentStatus(text, isError) {
        if (!attachmentStatus) return;

        attachmentStatus.textContent = text || "";
        attachmentStatus.style.color = isError ? "#dc2626" : "";
    }

    // =========================================
    // ATTACHMENT MENU
    // =========================================

    function closeAttachmentMenu() {
        if (!attachmentMenu || !attachBtn) return;

        attachmentMenu.hidden = true;
        attachBtn.setAttribute("aria-expanded", "false");
    }

    if (attachBtn && attachmentMenu) {
        attachBtn.addEventListener("click", function (event) {
            event.stopPropagation();

            attachmentMenu.hidden = !attachmentMenu.hidden;

            attachBtn.setAttribute(
                "aria-expanded",
                String(!attachmentMenu.hidden)
            );
        });

        document.addEventListener("click", function (event) {
            if (
                !event.target.closest(".attachment-wrapper") &&
                !event.target.closest("#attachmentMenu")
            ) {
                closeAttachmentMenu();
            }
        });

        document.addEventListener("keydown", function (event) {
            if (event.key === "Escape") {
                closeAttachmentMenu();
            }
        });
    }

    if (cameraOption && cameraInput) {
        cameraOption.addEventListener("click", function () {
            closeAttachmentMenu();
            cameraInput.click();
        });
    }

    if (photosOption && photosInput) {
        photosOption.addEventListener("click", function () {
            closeAttachmentMenu();
            photosInput.click();
        });
    }

    if (filesOption && filesInput) {
        filesOption.addEventListener("click", function () {
            closeAttachmentMenu();
            filesInput.click();
        });
    }

    // =========================================
    // IMAGE READING AND VALIDATION
    // =========================================

    function getImageType(file) {
        if (ALLOWED_IMAGE_TYPES.includes(file.type)) {
            return file.type;
        }

        const extension = file.name.split(".").pop().toLowerCase();

        const types = {
            jpg: "image/jpeg",
            jpeg: "image/jpeg",
            png: "image/png",
            webp: "image/webp",
            gif: "image/gif"
        };

        return types[extension] || "";
    }

    function readImageAsDataURL(file) {
        return new Promise(function (resolve, reject) {
            if (!(file instanceof Blob)) {
                reject(new Error("The selected item is not a valid file."));
                return;
            }

            const reader = new FileReader();

            reader.onload = function () {
                if (typeof reader.result === "string") {
                    resolve(reader.result);
                } else {
                    reject(new Error("The image data could not be read."));
                }
            };

            reader.onerror = function () {
                reject(
                    reader.error ||
                        new Error("The browser could not read this file.")
                );
            };

            reader.onabort = function () {
                reject(new Error("Reading the image was cancelled."));
            };

            reader.readAsDataURL(file);
        });
    }

    async function handleSelectedFiles(fileList) {
        const files = Array.from(fileList || []);

        if (files.length === 0) return;

        const remainingSlots = MAX_IMAGES - selectedImages.length;

        if (remainingSlots <= 0) {
            setAttachmentStatus(
                "You can attach up to 3 images per message.",
                true
            );
            return;
        }

        const filesToProcess = files.slice(0, remainingSlots);

        for (const file of filesToProcess) {
            if (selectedImages.length >= MAX_IMAGES) {
                setAttachmentStatus(
                    "You can attach up to 3 images per message.",
                    true
                );
                break;
            }

            const imageType = getImageType(file);

            if (!imageType) {
                setAttachmentStatus(
                    "Please select a JPG, PNG, WEBP, or GIF image.",
                    true
                );
                continue;
            }

            if (file.size > MAX_IMAGE_SIZE) {
                setAttachmentStatus(
                    file.name + " is too large. Maximum size is 5 MB.",
                    true
                );
                continue;
            }

            try {
                const dataURL = await readImageAsDataURL(file);

                selectedImages.push({
                    name: file.name,
                    type: imageType,
                    dataURL: dataURL
                });

                renderImagePreviews();

                setAttachmentStatus(
                    selectedImages.length + " image(s) attached.",
                    false
                );
            } catch (error) {
                console.error("Image reading error:", error);
                console.error("Selected file:", file);

                setAttachmentStatus(
                    "Could not read image: " +
                        (error.message || "Unknown error"),
                    true
                );
            }
        }
    }

    function renderImagePreviews() {
        if (!previewArea) return;

        previewArea.replaceChildren();

        selectedImages.forEach(function (image, index) {
            const preview = document.createElement("div");
            preview.className = "attachment-preview-item";

            const img = document.createElement("img");

            img.src = image.dataURL;
            img.alt = image.name || "Attached image";
            img.loading = "lazy";

            img.style.setProperty("display", "block", "important");
            img.style.setProperty("width", "80px", "important");
            img.style.setProperty("height", "80px", "important");
            img.style.setProperty("max-width", "80px", "important");
            img.style.setProperty("max-height", "80px", "important");
            img.style.setProperty("object-fit", "cover", "important");
            img.style.setProperty("border-radius", "8px", "important");

            const removeButton = document.createElement("button");

            removeButton.type = "button";
            removeButton.textContent = "×";
            removeButton.setAttribute("aria-label", "Remove " + image.name);

            removeButton.addEventListener("click", function () {
                selectedImages.splice(index, 1);

                renderImagePreviews();

                setAttachmentStatus(
                    selectedImages.length
                        ? selectedImages.length + " image(s) attached."
                        : "",
                    false
                );
            });

            preview.appendChild(img);
            preview.appendChild(removeButton);

            previewArea.appendChild(preview);
        });

        previewArea.hidden = selectedImages.length === 0;
    }

    [cameraInput, photosInput, filesInput].forEach(function (fileInput) {
        if (!fileInput) return;

        fileInput.addEventListener("change", async function () {
            await handleSelectedFiles(fileInput.files);
            fileInput.value = "";
        });
    });

    // =========================================
    // MOBILE SIDEBAR
    // =========================================

    let sidebarHistoryOpen = false;

    function closeSidebar() {
        if (!sidebar || !app) return;

        if (window.innerWidth <= 768 && sidebarHistoryOpen) {
            history.back();
            return;
        }

        sidebar.classList.remove("sidebar-open");
        app.classList.remove("sidebar-visible");

        if (sidebarToggle) {
            sidebarToggle.setAttribute("aria-expanded", "false");
        }
    }

    function openSidebar() {
        if (!sidebar || !app) return;

        if (window.innerWidth <= 768 && !sidebarHistoryOpen) {
            history.pushState(
                { mobileSidebar: true },
                "",
                window.location.pathname + "#menu"
            );

            sidebarHistoryOpen = true;
        }

        sidebar.classList.add("sidebar-open");
        app.classList.add("sidebar-visible");

        if (sidebarToggle) {
            sidebarToggle.setAttribute("aria-expanded", "true");
        }
    }

    function toggleSidebar() {
        if (!sidebar || !app) return;

        if (app.classList.contains("sidebar-visible")) {
            closeSidebar();
        } else {
            openSidebar();
        }
    }

    if (sidebar && app) {
        if (window.innerWidth <= 768) {
            sidebar.classList.remove("sidebar-open");
            app.classList.remove("sidebar-visible");
        } else {
            openSidebar();
        }
    }

    if (sidebarToggle) {
        sidebarToggle.addEventListener("click", toggleSidebar);
    }

    window.addEventListener("popstate", function () {
        if (!sidebarHistoryOpen) return;

        sidebarHistoryOpen = false;

        sidebar.classList.remove("sidebar-open");
        app.classList.remove("sidebar-visible");

        if (sidebarToggle) {
            sidebarToggle.setAttribute("aria-expanded", "false");
        }
    });

    document.addEventListener("keydown", function (event) {
        if (event.key === "Escape") {
            closeSidebar();
        }
    });

    window.addEventListener("resize", function () {
        if (window.innerWidth > 768) {
            sidebarHistoryOpen = false;
            sidebar.classList.add("sidebar-open");
            app.classList.add("sidebar-visible");
        } else {
            sidebar.classList.remove("sidebar-open");
            app.classList.remove("sidebar-visible");

            if (sidebarToggle) {
                sidebarToggle.setAttribute("aria-expanded", "false");
            }
        }
    });

    // =========================================
    // MOBILE KEYBOARD / INPUT POSITION
    // =========================================

    function updateKeyboardPosition() {
        if (!app) return;

        if (window.visualViewport && window.innerWidth <= 768) {
            const viewport = window.visualViewport;
            const keyboardHeight = Math.max(
                0,
                window.innerHeight - viewport.height - viewport.offsetTop
            );

            app.style.setProperty(
                "--keyboard-height",
                keyboardHeight + "px"
            );
        } else {
            app.style.setProperty("--keyboard-height", "0px");
        }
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

    window.addEventListener("resize", updateKeyboardPosition);
    updateKeyboardPosition();

    // =========================================
    // CONVERSATION DATA & MESSAGING
    // =========================================

    let conversations = [];
    let currentChatId = null;

    function createChatId() {
        if (
            window.crypto &&
            typeof window.crypto.randomUUID === "function"
        ) {
            return window.crypto.randomUUID();
        }

        return (
            Date.now().toString(36) +
            Math.random().toString(36).substring(2, 10)
        );
    }

    function saveConversations() {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(conversations));
        } catch (error) {
            console.warn("Could not save conversations:", error);
        }
    }

    function loadConversations() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            conversations = raw ? JSON.parse(raw) : [];
        } catch (error) {
            console.warn("Could not load conversations:", error);
            conversations = [];
        }

        if (!Array.isArray(conversations) || conversations.length === 0) {
            createNewConversation();
        } else {
            currentChatId = conversations[0].id;
            renderChatHistory();
            renderMessages();
        }
    }

    function getCurrentConversation() {
        return (
            conversations.find(function (chat) {
                return chat.id === currentChatId;
            }) || null
        );
    }

    function createNewConversation() {
        const newChat = {
            id: createChatId(),
            title: "New Chat",
            messages: []
        };

        conversations.unshift(newChat);
        currentChatId = newChat.id;
        saveConversations();
        renderChatHistory();
        renderMessages();
    }

    function renderChatHistory() {
        if (!chatHistoryList) return;

        chatHistoryList.replaceChildren();

        conversations.forEach(function (chat) {
            const item = document.createElement("button");
            item.type = "button";
            item.className =
                "chat-history-item" +
                (chat.id === currentChatId ? " active" : "");
            item.textContent = chat.title || "New Chat";

            item.addEventListener("click", function () {
                currentChatId = chat.id;
                renderChatHistory();
                renderMessages();
                if (window.innerWidth <= 768) {
                    closeSidebar();
                }
            });

            chatHistoryList.appendChild(item);
        });
    }

    function appendMessageBubble(role, text, images) {
        const bubble = document.createElement("div");
        bubble.className = "message " + role;

        if (Array.isArray(images) && images.length > 0) {
            const imgRow = document.createElement("div");
            imgRow.className = "message-images";

            images.forEach(function (imgData) {
                const img = document.createElement("img");
                img.src = imgData.dataURL || imgData;
                img.alt = imgData.name || "Attached image";
                img.style.maxWidth = "180px";
                img.style.borderRadius = "8px";
                imgRow.appendChild(img);
            });

            bubble.appendChild(imgRow);
        }

        if (text) {
            const textEl = document.createElement("div");
            textEl.className = "message-text";
            textEl.textContent = text;
            bubble.appendChild(textEl);
        }

        messages.appendChild(bubble);
        messages.scrollTop = messages.scrollHeight;
        return bubble;
    }

    function renderMessages() {
        messages.replaceChildren();
        const chat = getCurrentConversation();
        if (!chat) return;

        chat.messages.forEach(function (msg) {
            appendMessageBubble(msg.role, msg.content, msg.images);
        });
    }

    if (newChatBtn) {
        newChatBtn.addEventListener("click", function () {
            if (isSending) return;
            createNewConversation();
            if (window.innerWidth <= 768) {
                closeSidebar();
            }
        });
    }

    form.addEventListener("submit", async function (event) {
        event.preventDefault();
        if (isSending) return;

        const prompt = input.value.trim();
        const attachments = selectedImages.slice();

        if (!prompt && attachments.length === 0) return;

        const chat = getCurrentConversation();
        if (!chat) return;

        if (chat.messages.length === 0 && prompt) {
            chat.title =
                prompt.length > 32 ? prompt.slice(0, 32) + "..." : prompt;
        }

        const userMsg = {
            role: "user",
            content: prompt,
            images: attachments
        };
        chat.messages.push(userMsg);
        appendMessageBubble("user", prompt, attachments);

        input.value = "";
        selectedImages = [];
        renderImagePreviews();
        setAttachmentStatus("", false);
        saveConversations();
        renderChatHistory();

        isSending = true;
        const typingBubble = appendMessageBubble("assistant", "Thinking...", []);

        try {
            const response = await fetch(API_URL, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    message: prompt,
                    images: attachments,
                    history: chat.messages.slice(0, -1),
                    deviceTime: getDeviceDateTime()
                })
            });

            if (!response.ok) {
                throw new Error("Server error: " + response.status);
            }

            const data = await response.json();
            const replyText =
                data.reply || data.response || data.message || "No response received.";

            typingBubble.querySelector(".message-text").textContent = replyText;
            chat.messages.push({
                role: "assistant",
                content: replyText,
                images: []
            });
            saveConversations();
        } catch (error) {
            console.error("Chat error:", error);
            typingBubble.querySelector(".message-text").textContent =
                "Sorry, something went wrong while sending your message.";
        } finally {
            isSending = false;
            messages.scrollTop = messages.scrollHeight;
        }
    });

    loadConversations();
});
