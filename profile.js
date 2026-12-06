// =====================================
// AI ASTRA PROFILE PAGE
// =====================================

import { auth, db } from "./firebase.js";

import {
    collection,
    doc,
    getDocs,
    deleteDoc
} from "https://www.gstatic.com/firebasejs/13.1.0/firebase-firestore.js";
import {
    onAuthStateChanged,
    signOut,
    sendPasswordResetEmail
} from "https://www.gstatic.com/firebasejs/13.1.0/firebase-auth.js";


// =====================================
// HTML ELEMENTS
// =====================================

const profileAvatar = document.getElementById("profileAvatar");
const profileName = document.getElementById("profileName");
const profileEmail = document.getElementById("profileEmail");
const profileStatus = document.getElementById("profileStatus");

const backToChatBtn = document.getElementById("backToChatBtn");
const profileLogoutBtn = document.getElementById("profileLogoutBtn");
const switchAccountBtn = document.getElementById("switchAccountBtn");
const customizeAstraBtn = document.getElementById("customizeAstraBtn");


// =====================================
// PROFILE STATUS
// =====================================

function showProfileStatus(message) {
    if (profileStatus) {
        profileStatus.textContent = message;
    }
}


// =====================================
// BACK TO CHAT
// =====================================

backToChatBtn?.addEventListener("click", () => {
    window.location.href = "./index.html";
});


// =====================================
// LOAD FIREBASE ACCOUNT
// =====================================

onAuthStateChanged(auth, (user) => {

    if (!user) {
        window.location.href = "./index.html";
        return;
    }

    const name = user.displayName || "AI Astra User";
    const email = user.email || "No email available";

    profileName.textContent = name;
    profileEmail.textContent = email;

    const initials = name
        .trim()
        .split(/\s+/)
        .map(word => word[0])
        .join("")
        .substring(0, 2)
        .toUpperCase();

    if (user.photoURL) {
        profileAvatar.innerHTML = "";

        const image = document.createElement("img");
        image.src = user.photoURL;
        image.alt = "Profile photo";

        profileAvatar.appendChild(image);
    } else {
        profileAvatar.textContent = initials || "A";
    }

});


// =====================================
// LOG OUT
// =====================================

async function logoutUser() {

    const confirmed = confirm(
        "Are you sure you want to log out of AI Astra?"
    );

    if (!confirmed) return;

    try {
        await signOut(auth);

        window.location.href = "./index.html";

    } catch (error) {
        console.error("Logout error:", error);
        showProfileStatus("Unable to log out. Please try again.");
    }

}

profileLogoutBtn?.addEventListener("click", logoutUser);


// =====================================
// SWITCH ACCOUNT
// =====================================

switchAccountBtn?.addEventListener("click", async () => {

    const confirmed = confirm(
        "Switch account? You will be signed out and can sign in with another account."
    );

    if (!confirmed) return;

    try {
        await signOut(auth);

        window.location.href = "./index.html";

    } catch (error) {
        console.error("Account switching error:", error);
        showProfileStatus("Unable to switch accounts. Please try again.");
    }

});


// =====================================
// CUSTOMIZE AI ASTRA
// =====================================

customizeAstraBtn?.addEventListener("click", () => {

    const currentTheme =
        localStorage.getItem("ai_astra_theme") || "dark";

    const themePage = document.createElement("div");

    themePage.id = "profileThemePage";

    themePage.style.cssText = `
        position: fixed;
        inset: 0;
        z-index: 9999;
        padding: 25px 20px;
        overflow-y: auto;
        background: var(--astra-bg);
        color: var(--astra-text);
    `;

    themePage.innerHTML = `
        <div style="max-width:700px;margin:auto;">

            <button id="themeBackBtn"
                style="padding:10px 16px;border-radius:10px;
                border:1px solid var(--astra-border);
                background:var(--astra-panel);
                color:var(--astra-text);cursor:pointer;">
                ← Back to Profile
            </button>

            <h2 style="margin-top:30px;">Customize AI Astra</h2>

            <p style="color:var(--astra-muted);">
                Choose the appearance of AI Astra.
            </p>

            <div style="display:grid;gap:15px;margin-top:25px;">

                <button class="profile-setting" data-theme-choice="dark">
                    🌙 Dark Mode
                    <span id="darkThemeCheck"></span>
                </button>

                <button class="profile-setting" data-theme-choice="light">
                    ☀️ Light Mode
                    <span id="lightThemeCheck"></span>
                </button>

            </div>

        </div>
    `;

    document.body.appendChild(themePage);

    function updateThemeChecks() {

        const selected =
            localStorage.getItem("ai_astra_theme") || "dark";

        document.getElementById("darkThemeCheck").textContent =
            selected === "dark" ? "✓ Selected" : "";

        document.getElementById("lightThemeCheck").textContent =
            selected === "light" ? "✓ Selected" : "";

    }

    themePage.querySelectorAll("[data-theme-choice]").forEach(button => {

        button.addEventListener("click", () => {

            const selectedTheme = button.dataset.themeChoice;

            document.documentElement.setAttribute(
                "data-theme",
                selectedTheme
            );

            localStorage.setItem(
                "ai_astra_theme",
                selectedTheme
            );

            updateThemeChecks();

        });

    });

    document.getElementById("themeBackBtn").addEventListener("click", () => {
        themePage.remove();
    });

    updateThemeChecks();

});


// =====================================
// PROFILE SETTINGS
// =====================================

document.querySelectorAll("[data-profile-setting]").forEach(button => {

    button.addEventListener("click", () => {

        const settingName = button.dataset.profileSetting;

        const settingPage = document.createElement("div");

        settingPage.id = "profileSettingPage";

        settingPage.style.cssText = `
            position: fixed;
            inset: 0;
            z-index: 9999;
            padding: 25px 20px;
            overflow-y: auto;
            background: var(--astra-bg);
            color: var(--astra-text);
        `;

        // GENERAL SETTINGS
        if (settingName === "General") {

            const enterToSend =
                localStorage.getItem("ai_astra_enter_to_send") !== "false";

            const showTimestamps =
                localStorage.getItem("ai_astra_show_timestamps") === "true";

            settingPage.innerHTML = `
                <div style="max-width:700px;margin:auto;">

                    <button id="settingBackBtn"
                        style="padding:10px 16px;border-radius:10px;
                        border:1px solid var(--astra-border);
                        background:var(--astra-panel);
                        color:var(--astra-text);cursor:pointer;">
                        ← Back to Profile
                    </button>

                    <h2 style="margin-top:30px;">General</h2>

                    <p style="color:var(--astra-muted);">
                        Customize your general AI Astra preferences.
                    </p>

                    <div style="
                        margin-top:25px;
                        padding:18px;
                        border:1px solid var(--astra-border);
                        border-radius:14px;
                        background:var(--astra-panel);
                    ">

                        <div style="display:flex;
                            justify-content:space-between;
                            align-items:center;
                            gap:15px;">

                            <div>
                                <strong>Press Enter to send</strong>
                                <p style="color:var(--astra-muted);
                                    font-size:13px;margin-top:5px;">
                                    Use the Enter key to send messages.
                                </p>
                            </div>

                            <input type="checkbox"
                                id="enterToSendToggle"
                                ${enterToSend ? "checked" : ""}
                                style="width:20px;height:20px;">
                        </div>

                    </div>

                    <div style="
                        margin-top:15px;
                        padding:18px;
                        border:1px solid var(--astra-border);
                        border-radius:14px;
                        background:var(--astra-panel);
                    ">

                        <div style="display:flex;
                            justify-content:space-between;
                            align-items:center;
                            gap:15px;">

                            <div>
                                <strong>Show message timestamps</strong>
                                <p style="color:var(--astra-muted);
                                    font-size:13px;margin-top:5px;">
                                    Show the time when messages were sent.
                                </p>
                            </div>

                            <input type="checkbox"
                                id="timestampsToggle"
                                ${showTimestamps ? "checked" : ""}
                                style="width:20px;height:20px;">
                        </div>

                    </div>

                    <p id="generalSettingsStatus"
                        style="color:var(--astra-muted);
                        margin-top:20px;font-size:13px;">
                        Your preferences are saved automatically.
                    </p>

                </div>
            `;

            document.body.appendChild(settingPage);

            document.getElementById("enterToSendToggle")
                .addEventListener("change", (event) => {

                    localStorage.setItem(
                        "ai_astra_enter_to_send",
                        event.target.checked
                    );

                    document.getElementById(
                        "generalSettingsStatus"
                    ).textContent = "Preference saved successfully.";
                });

            document.getElementById("timestampsToggle")
                .addEventListener("change", (event) => {

                    localStorage.setItem(
                        "ai_astra_show_timestamps",
                        event.target.checked
                    );

                    document.getElementById(
                        "generalSettingsStatus"
                    ).textContent = "Preference saved successfully.";
                });

                } else if (settingName === "Usage and limits") {

            settingPage.innerHTML = `
                <div style="max-width:700px;margin:auto;">

                    <button id="settingBackBtn"
                        style="padding:10px 16px;border-radius:10px;
                        border:1px solid var(--astra-border);
                        background:var(--astra-panel);
                        color:var(--astra-text);cursor:pointer;">
                        ← Back to Profile
                    </button>

                    <h2 style="margin-top:30px;">
                        Usage and limits
                    </h2>

                    <p style="color:var(--astra-muted);">
                        View your AI Astra chat usage.
                    </p>

                    <div id="accountUsage"
                        style="margin-top:25px;padding:20px;
                        border:1px solid var(--astra-border);
                        border-radius:15px;background:var(--astra-panel);">

                        <h3>👤 Signed-in account</h3>
                        <p id="accountUsageStatus"
                            style="color:var(--astra-muted);">
                            Loading account usage...
                        </p>

                    </div>

                    <div id="guestUsage"
                        style="margin-top:18px;padding:20px;
                        border:1px solid var(--astra-border);
                        border-radius:15px;background:var(--astra-panel);">

                        <h3>👥 Guest usage</h3>
                        <p id="guestUsageStatus"
                            style="color:var(--astra-muted);">
                            Loading guest usage...
                        </p>

                    </div>

                    <p style="margin-top:20px;
                        color:var(--astra-muted);font-size:12px;">
                        These statistics are based on locally saved
                        and Firebase chat history. They are not
                        provider API quota measurements.
                    </p>

                </div>
            `;

            document.body.appendChild(settingPage);

            // Calculate chat statistics
            function calculateUsage(chats) {

                let conversations = chats.length;
                let userMessages = 0;
                let assistantMessages = 0;
                let imageAttachments = 0;

                chats.forEach(chat => {

                    const messages = Array.isArray(chat.messages)
                        ? chat.messages
                        : [];

                    messages.forEach(message => {

                        if (message.role === "user") {
                            userMessages++;

                            if (Array.isArray(message.images)) {
                                imageAttachments += message.images.length;
                            }
                        }

                        if (message.role === "assistant") {
                            assistantMessages++;
                        }

                    });

                });

                return {
                    conversations,
                    userMessages,
                    assistantMessages,
                    imageAttachments
                };
            }

            // Display statistics
            function displayUsage(elementId, usage) {

                const element = document.getElementById(elementId);

                element.innerHTML = `
                    <div style="display:grid;gap:14px;margin-top:18px;">

                        <div>
                            <strong>${usage.conversations}</strong>
                            <p style="color:var(--astra-muted);font-size:13px;">
                                Conversations
                            </p>
                        </div>

                        <div>
                            <strong>${usage.userMessages}</strong>
                            <p style="color:var(--astra-muted);font-size:13px;">
                                Messages sent
                            </p>
                        </div>

                        <div>
                            <strong>${usage.assistantMessages}</strong>
                            <p style="color:var(--astra-muted);font-size:13px;">
                                AI responses
                            </p>
                        </div>

                        <div>
                            <strong>${usage.imageAttachments}</strong>
                            <p style="color:var(--astra-muted);font-size:13px;">
                                Recorded image attachments
                            </p>
                        </div>

                    </div>
                `;
            }

            // Load guest usage
            function loadGuestUsage() {

                try {

                    const savedChats = JSON.parse(
                        localStorage.getItem("ai_astra_guest_chats_v1") || "[]"
                    );

                    const usage = calculateUsage(
                        Array.isArray(savedChats) ? savedChats : []
                    );

                    displayUsage("guestUsageStatus", usage);

                } catch (error) {

                    console.error("Guest usage error:", error);

                    document.getElementById(
                        "guestUsageStatus"
                    ).textContent = "Unable to load guest usage.";

                }
            }

            // Load signed-in account usage
            async function loadAccountUsage() {

                try {

                    const user = auth.currentUser;

                    if (!user) {

                        document.getElementById(
                            "accountUsageStatus"
                        ).textContent = "No signed-in account.";

                        return;
                    }

                    const chatsRef = collection(
                        db,
                        "users",
                        user.uid,
                        "chats"
                    );

                    const snapshot = await getDocs(chatsRef);

                    const chats = snapshot.docs.map(document => ({
                        id: document.id,
                        ...document.data()
                    }));

                    const usage = calculateUsage(chats);

                    displayUsage("accountUsageStatus", usage);

                } catch (error) {

                    console.error("Account usage error:", error);

                    document.getElementById(
                        "accountUsageStatus"
                    ).textContent = "Unable to load account usage.";

                }
            }

            loadGuestUsage();
            loadAccountUsage();

        } else if (settingName === "Notifications") {

            const responseNotifications =
                localStorage.getItem("ai_astra_response_notifications") !== "false";

            const soundNotifications =
                localStorage.getItem("ai_astra_sound_notifications") === "true";

            const productUpdates =
                localStorage.getItem("ai_astra_product_updates") === "true";

            settingPage.innerHTML = `
                <div style="max-width:700px;margin:auto;">

                    <button id="settingBackBtn"
                        style="padding:10px 16px;border-radius:10px;
                        border:1px solid var(--astra-border);
                        background:var(--astra-panel);
                        color:var(--astra-text);cursor:pointer;">
                        ← Back to Profile
                    </button>

                    <h2 style="margin-top:30px;">Notifications</h2>

                    <p style="color:var(--astra-muted);">
                        Manage your AI Astra notification preferences.
                    </p>

                    <div style="margin-top:25px;display:grid;gap:15px;">

                        <div class="profile-setting">
                            <div>
                                <strong>Response notifications</strong>
                                <p style="color:var(--astra-muted);
                                    font-size:13px;margin-top:5px;">
                                    Enable notifications when AI responses are ready.
                                </p>
                            </div>

                            <input type="checkbox"
                                id="responseNotificationsToggle"
                                ${responseNotifications ? "checked" : ""}
                                style="width:20px;height:20px;">
                        </div>

                        <div class="profile-setting">
                            <div>
                                <strong>Sound notifications</strong>
                                <p style="color:var(--astra-muted);
                                    font-size:13px;margin-top:5px;">
                                    Play a sound when a response arrives.
                                </p>
                            </div>

                            <input type="checkbox"
                                id="soundNotificationsToggle"
                                ${soundNotifications ? "checked" : ""}
                                style="width:20px;height:20px;">
                        </div>

                        <div class="profile-setting">
                            <div>
                                <strong>Product updates</strong>
                                <p style="color:var(--astra-muted);
                                    font-size:13px;margin-top:5px;">
                                    Receive announcements about new features.
                                </p>
                            </div>

                            <input type="checkbox"
                                id="productUpdatesToggle"
                                ${productUpdates ? "checked" : ""}
                                style="width:20px;height:20px;">
                        </div>

                    </div>

                    <p id="notificationSettingsStatus"
                        style="color:var(--astra-muted);
                        margin-top:20px;font-size:13px;">
                        Your preferences are saved automatically.
                    </p>

                </div>
            `;

            document.body.appendChild(settingPage);

            function saveNotificationPreference(key, value) {

                localStorage.setItem(key, value);

                document.getElementById(
                    "notificationSettingsStatus"
                ).textContent = "Preference saved successfully.";
            }

            document.getElementById("responseNotificationsToggle")
                .addEventListener("change", event => {
                    saveNotificationPreference(
                        "ai_astra_response_notifications",
                        event.target.checked
                    );
                });

            document.getElementById("soundNotificationsToggle")
                .addEventListener("change", event => {
                    saveNotificationPreference(
                        "ai_astra_sound_notifications",
                        event.target.checked
                    );
                });

            document.getElementById("productUpdatesToggle")
                .addEventListener("change", event => {
                    saveNotificationPreference(
                        "ai_astra_product_updates",
                        event.target.checked
                    );
                });

                } else if (settingName === "Voice") {

            const voiceEnabled =
                localStorage.getItem("ai_astra_voice_enabled") !== "false";

            const spokenResponses =
                localStorage.getItem("ai_astra_spoken_responses") !== "false";

            settingPage.innerHTML = `
                <div style="max-width:700px;margin:auto;">

                    <button id="settingBackBtn"
                        style="padding:10px 16px;border-radius:10px;
                        border:1px solid var(--astra-border);
                        background:var(--astra-panel);
                        color:var(--astra-text);cursor:pointer;">
                        ← Back to Profile
                    </button>

                    <h2 style="margin-top:30px;">Voice</h2>

                    <p style="color:var(--astra-muted);">
                        Customize your AI Astra voice experience.
                    </p>

                    <div style="margin-top:25px;display:grid;gap:15px;">

                        <div class="profile-setting">
                            <div>
                                <strong>Enable voice mode</strong>
                                <p style="color:var(--astra-muted);
                                    font-size:13px;margin-top:5px;">
                                    Allow AI Astra voice mode to be used.
                                </p>
                            </div>

                            <input type="checkbox"
                                id="voiceEnabledToggle"
                                ${voiceEnabled ? "checked" : ""}
                                style="width:20px;height:20px;">
                        </div>

                        <div class="profile-setting">
                            <div>
                                <strong>Spoken AI responses</strong>
                                <p style="color:var(--astra-muted);
                                    font-size:13px;margin-top:5px;">
                                    Allow AI Astra to speak responses in voice mode.
                                </p>
                            </div>

                            <input type="checkbox"
                                id="spokenResponsesToggle"
                                ${spokenResponses ? "checked" : ""}
                                style="width:20px;height:20px;">
                        </div>

                    </div>

                    <div style="
                        margin-top:20px;
                        padding:18px;
                        border:1px solid var(--astra-border);
                        border-radius:14px;
                        background:var(--astra-panel);
                    ">

                        <strong>🎙️ Microphone permission</strong>

                        <p id="microphoneStatus"
                            style="color:var(--astra-muted);
                            font-size:13px;margin-top:8px;">
                            Checking microphone permission...
                        </p>

                        <button id="checkMicrophoneBtn"
                            style="margin-top:10px;padding:10px 15px;
                            border:1px solid var(--astra-border);
                            border-radius:10px;background:var(--astra-hover);
                            color:var(--astra-text);cursor:pointer;">
                            Check permission
                        </button>

                    </div>

                    <p id="voiceSettingsStatus"
                        style="color:var(--astra-muted);
                        margin-top:20px;font-size:13px;">
                        Your preferences are saved automatically.
                    </p>

                </div>
            `;

            document.body.appendChild(settingPage);

            function saveVoicePreference(key, value) {

                localStorage.setItem(key, value);

                document.getElementById(
                    "voiceSettingsStatus"
                ).textContent = "Preference saved successfully.";
            }

            document.getElementById("voiceEnabledToggle")
                .addEventListener("change", event => {

                    saveVoicePreference(
                        "ai_astra_voice_enabled",
                        event.target.checked
                    );

                });

            document.getElementById("spokenResponsesToggle")
                .addEventListener("change", event => {

                    saveVoicePreference(
                        "ai_astra_spoken_responses",
                        event.target.checked
                    );

                });

            // Check microphone permission
            async function checkMicrophonePermission() {

                const status = document.getElementById(
                    "microphoneStatus"
                );

                if (!navigator.mediaDevices?.getUserMedia) {

                    status.textContent =
                        "Microphone access is not supported in this browser.";

                    return;
                }

                try {

                    const stream =
                        await navigator.mediaDevices.getUserMedia({
                            audio: true
                        });

                    stream.getTracks().forEach(track => track.stop());

                    status.textContent =
                        "Microphone permission is available.";

                } catch (error) {

                    if (error.name === "NotAllowedError") {

                        status.textContent =
                            "Microphone permission was denied. Check your browser settings.";

                    } else {

                        status.textContent =
                            "Unable to access the microphone.";

                    }

                }
            }

            document.getElementById("checkMicrophoneBtn")
                .addEventListener("click", checkMicrophonePermission);

            checkMicrophonePermission();

                } else if (settingName === "Safety") {

            const enhancedSafety =
                localStorage.getItem("ai_astra_enhanced_safety") !== "false";

            const contentWarnings =
                localStorage.getItem("ai_astra_content_warnings") !== "false";

            const safeReminders =
                localStorage.getItem("ai_astra_safe_reminders") !== "false";

            settingPage.innerHTML = `
                <div style="max-width:700px;margin:auto;">

                    <button id="settingBackBtn"
                        style="padding:10px 16px;border-radius:10px;
                        border:1px solid var(--astra-border);
                        background:var(--astra-panel);
                        color:var(--astra-text);cursor:pointer;">
                        ← Back to Profile
                    </button>

                    <h2 style="margin-top:30px;">Safety</h2>

                    <p style="color:var(--astra-muted);">
                        Manage your AI Astra safety preferences.
                    </p>

                    <div style="margin-top:25px;display:grid;gap:15px;">

                        <div class="profile-setting">
                            <div>
                                <strong>Enhanced safety</strong>
                                <p style="color:var(--astra-muted);
                                    font-size:13px;margin-top:5px;">
                                    Enable additional safety preferences.
                                </p>
                            </div>

                            <input type="checkbox"
                                id="enhancedSafetyToggle"
                                ${enhancedSafety ? "checked" : ""}
                                style="width:20px;height:20px;">
                        </div>

                        <div class="profile-setting">
                            <div>
                                <strong>Sensitive content warnings</strong>
                                <p style="color:var(--astra-muted);
                                    font-size:13px;margin-top:5px;">
                                    Show warnings for potentially sensitive topics.
                                </p>
                            </div>

                            <input type="checkbox"
                                id="contentWarningsToggle"
                                ${contentWarnings ? "checked" : ""}
                                style="width:20px;height:20px;">
                        </div>

                        <div class="profile-setting">
                            <div>
                                <strong>Safe usage reminders</strong>
                                <p style="color:var(--astra-muted);
                                    font-size:13px;margin-top:5px;">
                                    Show helpful reminders about using AI responsibly.
                                </p>
                            </div>

                            <input type="checkbox"
                                id="safeRemindersToggle"
                                ${safeReminders ? "checked" : ""}
                                style="width:20px;height:20px;">
                        </div>

                    </div>

                    <p id="safetySettingsStatus"
                        style="color:var(--astra-muted);
                        margin-top:20px;font-size:13px;">
                        Your preferences are saved automatically.
                    </p>

                </div>
            `;

            document.body.appendChild(settingPage);

            function saveSafetyPreference(key, value) {

                localStorage.setItem(key, value);

                document.getElementById(
                    "safetySettingsStatus"
                ).textContent = "Preference saved successfully.";
            }

            document.getElementById("enhancedSafetyToggle")
                .addEventListener("change", event => {
                    saveSafetyPreference(
                        "ai_astra_enhanced_safety",
                        event.target.checked
                    );
                });

            document.getElementById("contentWarningsToggle")
                .addEventListener("change", event => {
                    saveSafetyPreference(
                        "ai_astra_content_warnings",
                        event.target.checked
                    );
                });

            document.getElementById("safeRemindersToggle")
                .addEventListener("change", event => {
                    saveSafetyPreference(
                        "ai_astra_safe_reminders",
                        event.target.checked
                    );
                });

                 } else if (settingName === "Security and login") {

            const user = auth.currentUser;

            settingPage.innerHTML = `
                <div style="max-width:700px;margin:auto;">

                    <button id="settingBackBtn"
                        style="padding:10px 16px;border-radius:10px;
                        border:1px solid var(--astra-border);
                        background:var(--astra-panel);
                        color:var(--astra-text);cursor:pointer;">
                        ← Back to Profile
                    </button>

                    <h2 style="margin-top:30px;">
                        Security and login
                    </h2>

                    <p style="color:var(--astra-muted);">
                        Manage your AI Astra account security.
                    </p>

                    <div style="margin-top:25px;padding:20px;
                        border:1px solid var(--astra-border);
                        border-radius:15px;background:var(--astra-panel);">

                        <strong>📧 Account email</strong>

                        <p style="color:var(--astra-muted);
                            margin-top:8px;overflow-wrap:anywhere;">
                            ${user?.email || "No email available"}
                        </p>

                    </div>

                    <div style="margin-top:15px;padding:20px;
                        border:1px solid var(--astra-border);
                        border-radius:15px;background:var(--astra-panel);">

                        <strong>🔐 Password</strong>

                        <p style="color:var(--astra-muted);
                            font-size:13px;margin-top:8px;">
                            Receive an email to reset your password.
                        </p>

                        <button id="resetPasswordBtn"
                            style="margin-top:15px;padding:11px 16px;
                            border:1px solid var(--astra-border);
                            border-radius:10px;background:var(--astra-hover);
                            color:var(--astra-text);cursor:pointer;">
                            Send password reset email
                        </button>

                    </div>

                    <div style="margin-top:15px;padding:20px;
                        border:1px solid var(--astra-border);
                        border-radius:15px;background:var(--astra-panel);">

                        <strong>🟢 Login status</strong>

                        <p style="color:var(--astra-muted);
                            margin-top:8px;">
                            ${user ? "You are currently signed in." : "You are not signed in."}
                        </p>

                    </div>

                    <p id="securitySettingsStatus"
                        style="color:var(--astra-muted);
                        margin-top:20px;font-size:13px;">
                    </p>

                </div>
            `;

            document.body.appendChild(settingPage);

            document.getElementById("resetPasswordBtn")
                .addEventListener("click", async () => {

                    const status = document.getElementById(
                        "securitySettingsStatus"
                    );

                    if (!user?.email) {
                        status.textContent =
                            "No registered email was found.";
                        return;
                    }

                    const confirmed = confirm(
                        "Send a password reset email to " + user.email + "?"
                    );

                    if (!confirmed) return;

                    try {

                        await sendPasswordResetEmail(auth, user.email);

                        status.textContent =
                            "Password reset email sent. Please check your inbox.";

                    } catch (error) {

                        console.error("Password reset error:", error);

                        status.textContent =
                            "Unable to send the reset email. Please try again.";

                    }

                });

                 } else if (
                     settingName === "Storage" ||
                     settingName === "History and data"
                  ) {

            // =====================================
            // HISTORY AND DATA
            // =====================================

            const guestHistoryKey =
                "ai_astra_guest_chats_v1";

            const guestActiveKey =
                "ai_astra_guest_active_id_v1";

            let guestChats = [];
            let accountChats = [];

            const statusMessage = (message) => {
                const status = document.getElementById(
                    "historyDataStatus"
                );

                if (status) {
                    status.textContent = message;
                }
            };

            // Read guest conversations
            function loadGuestChats() {
                try {
                    const saved = JSON.parse(
                        localStorage.getItem(guestHistoryKey) || "[]"
                    );

                    return Array.isArray(saved) ? saved : [];

                } catch (error) {
                    console.error(
                        "Guest history error:",
                        error
                    );

                    return [];
                }
            }

            // Calculate history statistics
            function calculateHistoryStats(chats) {

                let conversations = chats.length;
                let userMessages = 0;
                let assistantMessages = 0;
                let imageAttachments = 0;

                chats.forEach(chat => {

                    const messages = Array.isArray(chat.messages)
                        ? chat.messages
                        : [];

                    messages.forEach(message => {

                        if (message.role === "user") {
                            userMessages++;
                        }

                        if (message.role === "assistant") {
                            assistantMessages++;
                        }

                        if (Array.isArray(message.images)) {
                            imageAttachments += message.images.length;
                        }

                    });

                });

                return {
                    conversations,
                    userMessages,
                    assistantMessages,
                    imageAttachments
                };
            }

            // Format storage size
            function formatStorage(bytes) {

                if (bytes < 1024) {
                    return bytes + " bytes";
                }

                if (bytes < 1024 * 1024) {
                    return (bytes / 1024).toFixed(2) + " KB";
                }

                return (
                    bytes / (1024 * 1024)
                ).toFixed(2) + " MB";
            }

            // Display statistics
            function displayHistoryStats(
                elementId,
                chats
            ) {

                const element = document.getElementById(elementId);

                if (!element) return;

                const stats = calculateHistoryStats(chats);

                const storageSize = new Blob([
                    JSON.stringify(chats)
                ]).size;

                element.innerHTML = `
                    <div style="
                        display:grid;
                        grid-template-columns:repeat(2,minmax(0,1fr));
                        gap:14px;
                        margin-top:15px;
                    ">

                        <div>
                            <strong>${stats.conversations}</strong>
                            <p>Conversations</p>
                        </div>

                        <div>
                            <strong>${stats.userMessages}</strong>
                            <p>Messages sent</p>
                        </div>

                        <div>
                            <strong>${stats.assistantMessages}</strong>
                            <p>AI responses</p>
                        </div>

                        <div>
                            <strong>${stats.imageAttachments}</strong>
                            <p>Image attachments</p>
                        </div>

                        <div style="grid-column:1/-1;">
                            <strong>${formatStorage(storageSize)}</strong>
                            <p>Estimated storage used</p>
                        </div>

                    </div>
                `;
            }

            // Load signed-in conversations
            async function loadAccountChats() {

                const user = auth.currentUser;

                if (!user) {
                    accountChats = [];
                    return;
                }

                const chatsRef = collection(
                    db,
                    "users",
                    user.uid,
                    "chats"
                );

                const snapshot = await getDocs(chatsRef);

                accountChats = snapshot.docs.map(chatDoc => ({
                    id: chatDoc.id,
                    ...chatDoc.data()
                }));
            }

            // Refresh history information
            async function refreshHistoryData() {

                guestChats = loadGuestChats();

                displayHistoryStats(
                    "guestHistoryStats",
                    guestChats
                );

                try {

                    await loadAccountChats();

                    displayHistoryStats(
                        "accountHistoryStats",
                        accountChats
                    );

                } catch (error) {

                    console.error(
                        "Could not load account history:",
                        error
                    );

                    document.getElementById(
                        "accountHistoryStats"
                    ).textContent =
                        "Unable to load account history.";

                }
            }

            // History page interface
            settingPage.innerHTML = `

                <div style="
                    max-width:750px;
                    margin:auto;
                    padding-bottom:40px;
                ">

                    <div style="
                        display:flex;
                        align-items:center;
                        gap:15px;
                    ">

                        <button
                            id="settingBackBtn"
                            class="setting-back-btn"
                        >
                            ←
                        </button>

                        <h2>History & Data</h2>

                    </div>

                    <p style="
                        color:var(--astra-muted);
                        margin-top:12px;
                    ">
                        View, export and manage your AI Astra
                        conversation history.
                    </p>


                    <!-- SIGNED-IN HISTORY -->

                    <div style="
                        margin-top:25px;
                        padding:20px;
                        border:1px solid var(--astra-border);
                        border-radius:15px;
                        background:var(--astra-panel);
                    ">

                        <h3>👤 Account history</h3>

                        <p style="
                            color:var(--astra-muted);
                            font-size:13px;
                        ">
                            Conversations saved to your
                            signed-in account.
                        </p>

                        <div id="accountHistoryStats">
                            Loading account history...
                        </div>

                    </div>


                    <!-- GUEST HISTORY -->

                    <div style="
                        margin-top:18px;
                        padding:20px;
                        border:1px solid var(--astra-border);
                        border-radius:15px;
                        background:var(--astra-panel);
                    ">

                        <h3>👥 Guest history</h3>

                        <p style="
                            color:var(--astra-muted);
                            font-size:13px;
                        ">
                            Conversations saved in this browser.
                        </p>

                        <div id="guestHistoryStats">
                            Loading guest history...
                        </div>

                    </div>


                    <!-- EXPORT DATA -->

                    <div style="
                        margin-top:20px;
                        padding:20px;
                        border:1px solid var(--astra-border);
                        border-radius:15px;
                        background:var(--astra-panel);
                    ">

                        <h3>📥 Export your data</h3>

                        <p style="
                            color:var(--astra-muted);
                            font-size:13px;
                            margin-top:8px;
                        ">
                            Download your available guest and
                            signed-in conversations as a JSON file.
                        </p>

                        <button
                            id="exportHistoryBtn"
                            style="
                                margin-top:15px;
                                padding:12px 18px;
                                border:0;
                                border-radius:10px;
                                background:#4285f4;
                                color:white;
                                cursor:pointer;
                                font-weight:600;
                            "
                        >
                            Export chat history
                        </button>

                    </div>


                    <!-- CLEAR GUEST HISTORY -->

                    <div style="
                        margin-top:20px;
                        padding:20px;
                        border:1px solid var(--astra-border);
                        border-radius:15px;
                        background:var(--astra-panel);
                    ">

                        <h3>🗑️ Clear guest history</h3>

                        <p style="
                            color:var(--astra-muted);
                            font-size:13px;
                            margin-top:8px;
                        ">
                            Permanently delete guest conversations
                            stored in this browser.
                        </p>

                        <button
                            id="clearGuestHistoryBtn"
                            class="setting-danger-btn"
                        >
                            Clear guest history
                        </button>

                    </div>


                    <!-- CLEAR ACCOUNT HISTORY -->

                    <div style="
                        margin-top:20px;
                        padding:20px;
                        border:1px solid var(--astra-border);
                        border-radius:15px;
                        background:var(--astra-panel);
                    ">

                        <h3>⚠️ Clear account history</h3>

                        <p style="
                            color:var(--astra-muted);
                            font-size:13px;
                            margin-top:8px;
                        ">
                            Permanently delete all conversations
                            saved to your signed-in account.
                        </p>

                        <button
                            id="clearAccountHistoryBtn"
                            class="setting-danger-btn"
                        >
                            Clear account history
                        </button>

                    </div>


                    <p
                        id="historyDataStatus"
                        role="status"
                        aria-live="polite"
                        style="
                            margin-top:20px;
                            color:var(--astra-muted);
                            font-size:13px;
                        "
                    ></p>

                </div>

            `;

            document.body.appendChild(settingPage);


            // =====================================
            // EXPORT CHAT HISTORY
            // =====================================

            document.getElementById("exportHistoryBtn")
                .addEventListener("click", async () => {

                    try {

                        await loadAccountChats();

                        guestChats = loadGuestChats();

                        const exportData = {

                            application: "AI Astra",

                            exportedAt: new Date().toISOString(),

                            account: auth.currentUser
                                ? {
                                    email: auth.currentUser.email || ""
                                }
                                : null,

                            guestChats: guestChats,

                            accountChats: accountChats

                        };

                        const blob = new Blob(
                            [
                                JSON.stringify(
                                    exportData,
                                    null,
                                    2
                                )
                            ],
                            {
                                type: "application/json"
                            }
                        );

                        const downloadURL =
                            URL.createObjectURL(blob);

                        const downloadLink =
                            document.createElement("a");

                        downloadLink.href = downloadURL;

                        downloadLink.download =
                            "AI-Astra-Chat-History.json";

                        document.body.appendChild(downloadLink);

                        downloadLink.click();

                        downloadLink.remove();

                        URL.revokeObjectURL(downloadURL);

                        statusMessage(
                            "Your chat history was exported successfully."
                        );

                    } catch (error) {

                        console.error(
                            "History export error:",
                            error
                        );

                        statusMessage(
                            "Could not export chat history."
                        );

                    }

                });


            // =====================================
            // CLEAR GUEST HISTORY
            // =====================================

            document.getElementById("clearGuestHistoryBtn")
                .addEventListener("click", () => {

                    const confirmed = confirm(
                        "Are you sure? This permanently deletes guest chat history from this browser."
                    );

                    if (!confirmed) return;

                    localStorage.removeItem(guestHistoryKey);

                    localStorage.removeItem(guestActiveKey);

                    guestChats = [];

                    displayHistoryStats(
                        "guestHistoryStats",
                        guestChats
                    );

                    statusMessage(
                        "Guest chat history cleared successfully."
                    );

                });


            // =====================================
            // CLEAR SIGNED-IN HISTORY
            // =====================================

            document.getElementById("clearAccountHistoryBtn")
                .addEventListener("click", async () => {

                    const user = auth.currentUser;

                    if (!user) {

                        statusMessage(
                            "Please sign in to manage account history."
                        );

                        return;
                    }

                    const confirmed = confirm(
                        "Are you sure? This permanently deletes ALL conversations from your signed-in account. Export your data first if you want a copy."
                    );

                    if (!confirmed) return;

                    try {

                        const chatsRef = collection(
                            db,
                            "users",
                            user.uid,
                            "chats"
                        );

                        const snapshot = await getDocs(chatsRef);

                        await Promise.all(
                            snapshot.docs.map(chatDoc =>
                                deleteDoc(
                                    doc(
                                        db,
                                        "users",
                                        user.uid,
                                        "chats",
                                        chatDoc.id
                                    )
                                )
                            )
                        );

                        accountChats = [];

                        displayHistoryStats(
                            "accountHistoryStats",
                            accountChats
                        );

                        statusMessage(
                            "Account chat history cleared successfully."
                        );

                    } catch (error) {

                        console.error(
                            "Could not clear account history:",
                            error
                        );

                        statusMessage(
                            "Could not clear account history. Please try again."
                        );

                    }

                });


            // Load initial data
            refreshHistoryData();
            
                } else if (settingName === "Privacy center") {

            const privacySections = [
                {
                    id: "archived",
                    icon: "📁",
                    title: "Archived Chats",
                    description: "View, restore and manage your private archived conversations."
                },
                {
                    id: "lock",
                    icon: "🔐",
                    title: "App Lock",
                    description: "Set a private password and manage automatic locking."
                },
                {
                    id: "chat",
                    icon: "💬",
                    title: "Chat Privacy",
                    description: "Manage your conversations and chat history preferences."
                },
                {
                    id: "data",
                    icon: "🗂️",
                    title: "Data Management",
                    description: "Review, export and manage your saved data."
                },
                {
                    id: "account",
                    icon: "👤",
                    title: "Account Data",
                    description: "Review information associated with your AI Astra account."
                },
                {
                    id: "security",
                    icon: "🛡️",
                    title: "Security & Encryption",
                    description: "Learn how private archives will be protected."
                },
                {
                    id: "information",
                    icon: "ℹ️",
                    title: "Privacy Information",
                    description: "Understand how AI Astra handles your information."
                }
            ];

            settingPage.innerHTML = `
                <div class="privacy-center-page">

                    <div class="privacy-center-header">

                        <button id="settingBackBtn"
                            class="privacy-back-btn">
                            ←
                        </button>

                        <h2>Privacy Center</h2>

                    </div>

                    <div class="privacy-center-intro">

                        <div class="privacy-center-shield">
                            🛡️
                        </div>

                        <h3>Your privacy matters</h3>

                        <p>
                            Manage your privacy, conversations,
                            archived chats and security settings
                            in one place.
                        </p>

                    </div>

                    <div class="privacy-center-list">

                        ${privacySections.map(section => `
                            <button
                                type="button"
                                class="privacy-section-card"
                                data-privacy-section="${section.id}">

                                <span class="privacy-section-icon">
                                    ${section.icon}
                                </span>

                                <span class="privacy-section-text">
                                    <strong>${section.title}</strong>
                                    <small>${section.description}</small>
                                </span>

                                <span class="privacy-section-arrow">›</span>

                            </button>
                        `).join("")}

                    </div>

                    <p class="privacy-center-footer">
                        AI Astra · Privacy Center
                    </p>

                </div>
            `;

            document.body.appendChild(settingPage);

            const privacyDetails = {

                archived: {
                    title: "Archived Chats",
                    description: "Keep conversations out of your normal chat history.",
                    items: [
                        "View archived conversations",
                        "Restore conversations to chat history",
                        "Permanently delete archived conversations",
                        "Search your archived conversations"
                    ]
                },

                lock: {
                    title: "App Lock",
                    description: "Protect access to your private archive.",
                    items: [
                        "Create a private vault password",
                        "Change your vault password",
                        "Automatically lock the Privacy Center",
                        "Manually lock your private archive"
                    ]
                },

                chat: {
                    title: "Chat Privacy",
                    description: "Manage how your conversations are stored.",
                    items: [
                        "Manage individual conversations",
                        "Copy complete conversations",
                        "Clear chat history",
                        "Manage chat history preferences"
                    ]
                },

                data: {
                    title: "Data Management",
                    description: "Understand and manage your saved information.",
                    items: [
                        "View saved conversation counts",
                        "Check estimated browser storage",
                        "Export chat history",
                        "Manage guest browser data"
                    ]
                },

                account: {
                    title: "Account Data",
                    description: "Review information associated with your account.",
                    items: [
                        "View account information",
                        "Review saved profile information",
                        "Export account conversation data",
                        "Review account deletion options"
                    ]
                },

                security: {
                    title: "Security & Encryption",
                    description: "Understand the protection used for private archives.",
                    items: [
                        "Learn about AES-GCM encryption",
                        "Understand password-based key protection",
                        "Review archive security information",
                        "Understand what happens if a password is lost"
                    ]
                },

                information: {
                    title: "Privacy Information",
                    description: "Learn how AI Astra handles your information.",
                    items: [
                        "Browser storage information",
                        "Firebase account storage information",
                        "Image and attachment handling",
                        "Privacy and data-retention information"
                    ]
                }

            };

            settingPage.querySelectorAll("[data-privacy-section]")
                .forEach(button => {

                    button.addEventListener("click", () => {

                        const section =
                            privacyDetails[button.dataset.privacySection];

                        if (!section) return;

                        const detailPage = document.createElement("div");

                        detailPage.className = "privacy-detail-page";

                        detailPage.innerHTML = `
                            <div class="privacy-center-header">

                                <button type="button"
                                    class="privacy-detail-back">
                                    ←
                                </button>

                                <h2>${section.title}</h2>

                            </div>

                            <div class="privacy-detail-intro">
                                <p>${section.description}</p>
                            </div>

                            <div class="privacy-detail-list">

                                ${section.items.map(item => `
                                    <div class="privacy-detail-item">
                                        <span>•</span>
                                        <p>${item}</p>
                                    </div>
                                `).join("")}

                            </div>

                            <div class="privacy-coming-soon">
                                <strong>Feature integration in progress</strong>
                                <p>
                                    These controls will be connected
                                    to the actual privacy and storage
                                    functions in the next implementation stage.
                                </p>
                            </div>
                        `;

                        settingPage.appendChild(detailPage);

                        detailPage.querySelector(".privacy-detail-back")
                            .addEventListener("click", () => {
                                detailPage.remove();
                            });

                    });

                });


        } else {

            // OTHER SETTINGS - TEMPORARY PLACEHOLDER

            settingPage.innerHTML = `
                <div style="max-width:700px;margin:auto;">

                    <button id="settingBackBtn"
                        style="padding:10px 16px;border-radius:10px;
                        border:1px solid var(--astra-border);
                        background:var(--astra-panel);
                        color:var(--astra-text);cursor:pointer;">
                        ← Back to Profile
                    </button>

                    <h2 style="margin-top:30px;">
                        ${settingName}
                    </h2>

                    <p style="color:var(--astra-muted);">
                        These settings will be implemented next.
                    </p>

                </div>
            `;

            document.body.appendChild(settingPage);
        }
        document.getElementById("settingBackBtn")
            .addEventListener("click", () => {
                settingPage.remove();
            });

    });

});

console.log("AI Astra Profile initialized successfully.");
