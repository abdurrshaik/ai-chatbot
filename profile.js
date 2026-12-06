// =====================================
// AI ASTRA PROFILE PAGE
// =====================================

import { auth } from "./firebase.js";

import {
    onAuthStateChanged,
    signOut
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
