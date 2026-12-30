
"use strict";

/* =====================================
   NOIR MUSIC — CINEMA MODE 2.0
===================================== */

const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];

const STORE = {
    favorites: "noir_cinema_favorites",
    playlists: "noir_cinema_playlists",
    profile: "noir_cinema_profile",
    shuffle: "noir_cinema_shuffle",
    repeat: "noir_cinema_repeat"
};

function read(key, fallback) {
    try {
        return JSON.parse(localStorage.getItem(key)) ?? fallback;
    } catch {
        return fallback;
    }
}

const state = {
    page: "home",
    tracks: [],
    homeTracks: [],
    allTracks: new Map(),

    currentTrack: null,
    currentList: [],
    currentIndex: -1,

    favorites: read(STORE.favorites, []),
    playlists: read(STORE.playlists, []),
    profile: read(STORE.profile, { name: "NOIR USER", avatar: "" }),

    shuffle: read(STORE.shuffle, false),
    repeat: read(STORE.repeat, "off"),

    libraryMode: "liked",
    currentPlaylist: null,

    ytPlayer: null,
    ytReady: false,
    playerReady: false,
    apiLoading: false,

    progressTimer: null,
    lyricsTimer: null,
    noticeTimer: null,

    lyrics: [],
    activeLyricIndex: -1,

    history: ["home"],
    historyIndex: 0
};

/* =====================================
   HELPERS
===================================== */

function save(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
}

function escapeHTML(value = "") {
    return String(value).replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char]);
}

function formatTime(value) {
    if (!Number.isFinite(value)) return "0:00";
    const minutes = Math.floor(value / 60);
    const seconds = Math.floor(value % 60);
    return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

function rememberTracks(tracks) {
    tracks.forEach(track => {
        if (track?.id) state.allTracks.set(String(track.id), track);
    });
}

function getTrack(id) {
    return state.allTracks.get(String(id));
}

function getImage(track) {
    return track?.thumbnail ||
        `https://i.ytimg.com/vi/${encodeURIComponent(track?.id || "")}/hqdefault.jpg`;
}

function showNotice(message) {
    const notice = $("#notice");
    if (!notice) return;

    notice.textContent = message;
    notice.classList.add("show");

    clearTimeout(state.noticeTimer);

    state.noticeTimer = setTimeout(() => {
        notice.classList.remove("show");
    }, 2600);
}

function setCover(element, image) {
    if (!element) return;
    element.style.backgroundImage = image
        ? `url("${image.replace(/"/g, "")}")`
        : "";
    element.textContent = image ? "" : "♫";
}

/* =====================================
   SNOW ANIMATION
===================================== */

function createSnow() {
    const snow = $("#snow");
    if (!snow) return;

    snow.innerHTML = "";

    for (let i = 0; i < 65; i++) {
        const flake = document.createElement("span");
        flake.className = "snowflake";

        const size = Math.random() * 3 + 1;
        flake.style.left = `${Math.random() * 100}%`;
        flake.style.width = `${size}px`;
        flake.style.height = `${size}px`;
        flake.style.opacity = `${Math.random() * .55 + .15}`;
        flake.style.animationDuration = `${Math.random() * 13 + 9}s`;
        flake.style.animationDelay = `${Math.random() * -25}s`;

        snow.appendChild(flake);
    }
}

/* =====================================
   NAVIGATION
===================================== */

function navigate(page, addHistory = true) {
    const target = document.getElementById(page);
    if (!target || !target.classList.contains("page")) return;

    state.page = page;

    $$(".page").forEach(item => {
        item.classList.toggle("active", item.id === page);
    });

    $$(".nav-item[data-page]").forEach(item => {
        item.classList.toggle("active", item.dataset.page === page);
    });

    if (addHistory) {
        state.history = state.history.slice(0, state.historyIndex + 1);
        state.history.push(page);
        state.historyIndex = state.history.length - 1;
    }

    if (page === "library") renderLibrary();
    if (page === "karaoke") renderKaraoke();

    window.scrollTo({ top: 0, behavior: "smooth" });
}

$$("[data-page]").forEach(button => {
    button.addEventListener("click", () => navigate(button.dataset.page));
});

function goBack() {
    if (state.historyIndex <= 0) return;
    state.historyIndex--;
    navigate(state.history[state.historyIndex], false);
}

function goForward() {
    if (state.historyIndex >= state.history.length - 1) return;
    state.historyIndex++;
    navigate(state.history[state.historyIndex], false);
}

$("#backButton")?.addEventListener("click", goBack);
$("#forwardButton")?.addEventListener("click", goForward);

/* =====================================
   SEARCH
===================================== */

async function searchMusic(query, destination = "searchResults") {
    query = String(query || "").trim();

    if (!query) {
        showNotice("Введи название песни или исполнителя.");
        return [];
    }

    const container = document.getElementById(destination);

    if (container) {
        container.innerHTML = `<div class="loading-state">Ищем музыку</div>`;
    }

    if ($("#searchStatus") && destination === "searchResults") {
        $("#searchStatus").textContent = `Поиск: ${query}`;
    }

    try {
        const response = await fetch(`/api/search?q=${encodeURIComponent(query)}`);

        if (!response.ok) {
            throw new Error(`Сервер ответил: ${response.status}`);
        }

        const data = await response.json();

        if (!Array.isArray(data.results)) {
            throw new Error(data.error || "Некорректный ответ сервера");
        }

        const tracks = data.results.filter(track => track?.id);
        rememberTracks(tracks);

        if (destination === "homeResults") {
            state.homeTracks = tracks;
        } else {
            state.tracks = tracks;
        }

        renderTracks(tracks, destination);

        if ($("#searchStatus") && destination === "searchResults") {
            $("#searchStatus").textContent =
                tracks.length ? `Найдено: ${tracks.length}` : "Ничего не найдено.";
        }

        if (!tracks.length) showNotice("Ничего не найдено.");

        return tracks;

    } catch (error) {
        console.error("Search error:", error);

        if (container) {
            container.innerHTML = `
                <div class="empty-state">
                    Не удалось загрузить музыку.<br>
                    Проверь сервер и попробуй снова.
                </div>`;
        }

        if ($("#searchStatus")) {
            $("#searchStatus").textContent = error.message;
        }

        showNotice("Ошибка поиска.");
        return [];
    }
}

function performSearch(query) {
    query = String(query || "").trim();

    if (!query) {
        showNotice("Введи название песни.");
        return;
    }

    if ($("#searchInput")) $("#searchInput").value = query;
    if ($("#mainSearchInput")) $("#mainSearchInput").value = query;

    navigate("search");
    searchMusic(query, "searchResults");
}

$("#searchForm")?.addEventListener("submit", event => {
    event.preventDefault();
    performSearch($("#mainSearchInput")?.value);
});

$("#searchButton")?.addEventListener("click", () => {
    performSearch($("#searchInput")?.value);
});

$("#searchInput")?.addEventListener("keydown", event => {
    if (event.key === "Enter") performSearch(event.target.value);
});

$("#mainSearchInput")?.addEventListener("input", event => {
    if ($("#searchInput")) $("#searchInput").value = event.target.value;
});

$("#searchInput")?.addEventListener("input", event => {
    if ($("#mainSearchInput")) $("#mainSearchInput").value = event.target.value;
});

/* =====================================
   TRACK CARDS
===================================== */

function renderTracks(tracks, destination) {
    const container = document.getElementById(destination);
    if (!container) return;

    if (!tracks.length) {
        container.innerHTML = `<div class="empty-state">Здесь пока пусто.</div>`;
        return;
    }

    container.innerHTML = tracks.map((track, index) => {
        const liked = state.favorites.some(
            item => String(item.id) === String(track.id)
        );

        return `
            <article class="track-card" style="animation-delay:${Math.min(index * 45, 450)}ms">
                <div class="track-image">
                    <img src="${escapeHTML(getImage(track))}"
                        alt="${escapeHTML(track.title)}"
                        loading="lazy"
                        onerror="this.style.opacity='.15'">

                    <button class="track-play"
                        data-action="play"
                        data-track-id="${escapeHTML(track.id)}">▶</button>
                </div>

                <h3 title="${escapeHTML(track.title)}">
                    ${escapeHTML(track.title || "Без названия")}
                </h3>

                <p>${escapeHTML(track.artist || "Unknown artist")}</p>

                <button class="card-favorite ${liked ? "active" : ""}"
                    data-action="favorite"
                    data-track-id="${escapeHTML(track.id)}">
                    ${liked ? "♥" : "♡"}
                </button>
            </article>`;
    }).join("");
}

/* =====================================
   YOUTUBE IFRAME API
===================================== */

function loadYouTubeAPI() {
    if (state.ytReady || state.apiLoading) return;

    if (window.YT?.Player) {
        state.ytReady = true;
        return;
    }

    state.apiLoading = true;

    if (document.getElementById("noir-youtube-api")) return;

    const script = document.createElement("script");
    script.id = "noir-youtube-api";
    script.src = "https://www.youtube.com/iframe_api";
    script.onerror = () => {
        state.apiLoading = false;
        showNotice("Не удалось загрузить YouTube Player.");
    };

    document.head.appendChild(script);
}

window.onYouTubeIframeAPIReady = function () {
    state.ytReady = true;
    state.apiLoading = false;

    if (state.currentTrack) createYouTubePlayer();
};

function createYouTubePlayer() {
    if (!state.ytReady || !state.currentTrack || !window.YT?.Player) return;

    const container = $("#youtubePlayer");
    if (!container) return;

    if (state.ytPlayer) {
        try {
            state.ytPlayer.destroy();
        } catch {}
        state.ytPlayer = null;
    }

    container.innerHTML = '<div id="ytPlayerMount"></div>';
    state.playerReady = false;

    state.ytPlayer = new YT.Player("ytPlayerMount", {
        width: "200",
        height: "200",
        videoId: state.currentTrack.id,
        playerVars: {
            autoplay: 1,
            controls: 1,
            rel: 0,
            playsinline: 1,
            enablejsapi: 1
        },
        events: {
            onReady: event => {
                state.playerReady = true;
                event.target.setVolume(Number($("#volume")?.value || 70));
                event.target.playVideo();
                startProgressTimer();
            },

            onStateChange: event => {
                if (event.data === YT.PlayerState.PLAYING) {
                    document.body.classList.add("playing");
                    updatePlayButton(true);
                    startProgressTimer();
                    startLyricsSync();
                }

                if (event.data === YT.PlayerState.PAUSED) {
                    document.body.classList.remove("playing");
                    updatePlayButton(false);
                    stopProgressTimer();
                }

                if (event.data === YT.PlayerState.ENDED) {
                    document.body.classList.remove("playing");
                    updatePlayButton(false);
                    stopProgressTimer();
                    handleTrackEnded();
                }
            },

            onError: event => {
                console.error("YouTube player error:", event.data);
                showNotice("Видео недоступно. Попробуй другую версию песни.");
                updatePlayButton(false);
            }
        }
    });
}

/* =====================================
   PLAYBACK
===================================== */

function playTrack(track, list = null) {
    if (!track?.id) return;

    state.currentTrack = track;

    if (list?.length) {
        state.currentList = [...list];
    } else {
        state.currentList = [track];
    }

    state.currentIndex = state.currentList.findIndex(
        item => String(item.id) === String(track.id)
    );

    rememberTracks([track]);

    updateTrackInfo(track);
    updateFavoriteButton();

    $("#videoOverlay")?.classList.add("active");

    if ($("#cinemaTitle")) $("#cinemaTitle").textContent = track.title || "NOIR MUSIC";
    if ($("#cinemaArtist")) $("#cinemaArtist").textContent = track.artist || "Unknown artist";

    loadLyrics(track);

    if (state.ytReady) {
        createYouTubePlayer();
    } else {
        loadYouTubeAPI();
        showNotice("Подключаем музыкальный плеер...");
    }
}

function updateTrackInfo(track) {
    const title = track.title || "NOIR MUSIC";
    const artist = track.artist || "Unknown artist";
    const image = getImage(track);

    if ($("#playerTitle")) $("#playerTitle").textContent = title;
    if ($("#playerArtist")) $("#playerArtist").textContent = artist;

    setCover($("#playerCover"), image);
    setCover($("#largeCover"), image);
    setCover($("#karaokeCover"), image);

    if ($("#karaokeTitle")) $("#karaokeTitle").textContent = title;
    if ($("#karaokeArtist")) $("#karaokeArtist").textContent = artist;

    if ($("#vinylLabel")) {
        $("#vinylLabel").textContent = artist.charAt(0).toUpperCase() || "N";
    }
}

function updatePlayButton(playing) {
    const button = $("#playButton");
    if (!button) return;

    button.textContent = playing ? "Ⅱ" : "▶";
    button.classList.toggle("is-playing", playing);
}

function togglePlayback() {
    if (!state.currentTrack) {
        showNotice("Сначала выбери песню.");
        return;
    }

    if (!state.ytPlayer || !state.playerReady) {
        if (state.ytReady) createYouTubePlayer();
        else loadYouTubeAPI();
        return;
    }

    const status = state.ytPlayer.getPlayerState();

    if (status === YT.PlayerState.PLAYING) {
        state.ytPlayer.pauseVideo();
    } else {
        state.ytPlayer.playVideo();
    }
}

$("#playButton")?.addEventListener("click", togglePlayback);

function playNext() {
    if (!state.currentList.length) return;

    let nextIndex;

    if (state.shuffle && state.currentList.length > 1) {
        do {
            nextIndex = Math.floor(Math.random() * state.currentList.length);
        } while (nextIndex === state.currentIndex);
    } else {
        nextIndex = state.currentIndex + 1;

        if (nextIndex >= state.currentList.length) {
            nextIndex = 0;
        }
    }

    state.currentIndex = nextIndex;
    playTrack(state.currentList[nextIndex], state.currentList);
}

function playPrevious() {
    if (!state.currentList.length) return;

    if (state.ytPlayer && state.playerReady) {
        const current = state.ytPlayer.getCurrentTime();

        if (current > 3) {
            state.ytPlayer.seekTo(0, true);
            return;
        }
    }

    let previousIndex = state.currentIndex - 1;

    if (previousIndex < 0) {
        previousIndex = state.currentList.length - 1;
    }

    state.currentIndex = previousIndex;
    playTrack(state.currentList[previousIndex], state.currentList);
}

/* =====================================
   REPEAT / SHUFFLE
===================================== */

function updateModeButtons() {
    const shuffle = $("#shuffleButton");
    const repeat = $("#repeatButton");

    shuffle?.classList.toggle("active", state.shuffle);

    if (repeat) {
        repeat.classList.toggle("active", state.repeat !== "off");

        const labels = {
            off: "Повтор выключен",
            all: "Повтор всего плейлиста",
            one: "Повтор одного трека"
        };

        repeat.title = labels[state.repeat];
        repeat.querySelector("sup").textContent =
            state.repeat === "one" ? "1" : "";
    }
}

$("#shuffleButton")?.addEventListener("click", () => {
    state.shuffle = !state.shuffle;
    save(STORE.shuffle, state.shuffle);
    updateModeButtons();

    showNotice(state.shuffle
        ? "Перемешивание включено."
        : "Перемешивание выключено.");
});

$("#repeatButton")?.addEventListener("click", () => {
    const modes = ["off", "all", "one"];
    const index = modes.indexOf(state.repeat);

    state.repeat = modes[(index + 1) % modes.length];

    save(STORE.repeat, state.repeat);
    updateModeButtons();

    const messages = {
        off: "Повтор выключен. После песни воспроизведение остановится.",
        all: "Повтор всего плейлиста включён.",
        one: "Повтор одного трека включён."
    };

    showNotice(messages[state.repeat]);
});

function handleTrackEnded() {
    if (state.repeat === "one") {
        if (state.ytPlayer && state.playerReady) {
            state.ytPlayer.seekTo(0, true);
            state.ytPlayer.playVideo();
        }
        return;
    }

    if (state.repeat === "all") {
        playNext();
        return;
    }

    // По умолчанию ничего не запускаем после завершения трека.
    updatePlayButton(false);
    stopProgressTimer();
    showNotice("Песня закончилась.");
}

$("#previous")?.addEventListener("click", playPrevious);
$("#next")?.addEventListener("click", playNext);

/* =====================================
   PROGRESS / VOLUME
===================================== */

function startProgressTimer() {
    stopProgressTimer();

    state.progressTimer = setInterval(() => {
        if (!state.ytPlayer || !state.playerReady) return;

        try {
            const current = state.ytPlayer.getCurrentTime() || 0;
            const duration = state.ytPlayer.getDuration() || 0;
            const percent = duration ? current / duration * 100 : 0;

            if ($("#currentTime")) $("#currentTime").textContent = formatTime(current);
            if ($("#duration")) $("#duration").textContent = formatTime(duration);
            if ($("#progress")) $("#progress").style.width = `${percent}%`;
            if ($("#progressKnob")) $("#progressKnob").style.left = `${percent}%`;
        } catch {}
    }, 400);
}

function stopProgressTimer() {
    clearInterval(state.progressTimer);
    state.progressTimer = null;
}

$("#progressTrack")?.addEventListener("click", event => {
    if (!state.ytPlayer || !state.playerReady) return;

    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    const duration = state.ytPlayer.getDuration();

    if (duration > 0) state.ytPlayer.seekTo(duration * ratio, true);
});

$("#volume")?.addEventListener("input", event => {
    if (state.ytPlayer && state.playerReady) {
        state.ytPlayer.setVolume(Number(event.target.value));
    }
});

/* =====================================
   FAVORITES
===================================== */

function isFavorite(id) {
    return state.favorites.some(item => String(item.id) === String(id));
}

function toggleFavorite(id) {
    const track = getTrack(id);
    if (!track) return;

    if (isFavorite(id)) {
        state.favorites = state.favorites.filter(
            item => String(item.id) !== String(id)
        );
        showNotice("Удалено из избранного.");
    } else {
        state.favorites.unshift(track);
        showNotice("Добавлено в избранное ♥");
    }

    save(STORE.favorites, state.favorites);
    updateFavoriteButton();
    updateFavoriteCount();

    if (state.page === "library" && state.libraryMode === "liked") {
        renderLibrary();
    }

    if (state.page === "home") renderTracks(state.homeTracks, "homeResults");
    if (state.page === "search") renderTracks(state.tracks, "searchResults");
}

function updateFavoriteButton() {
    const button = $("#favoriteButton");
    if (!button) return;

    const liked = state.currentTrack && isFavorite(state.currentTrack.id);

    button.textContent = liked ? "♥" : "♡";
    button.classList.toggle("active", Boolean(liked));
}

function updateFavoriteCount() {
    if ($("#favoriteCount")) {
        $("#favoriteCount").textContent = state.favorites.length;
    }
}

$("#favoriteButton")?.addEventListener("click", () => {
    if (!state.currentTrack) {
        showNotice("Сначала выбери песню.");
        return;
    }

    toggleFavorite(state.currentTrack.id);
});

/* =====================================
   LIBRARY / PLAYLISTS
===================================== */

function renderLibrary() {
    const container = $("#libraryResults");
    if (!container) return;

    $$(".library-tab").forEach(tab => {
        tab.classList.toggle("active", tab.dataset.library === state.libraryMode);
    });

    if (state.libraryMode === "liked") {
        renderTracks(state.favorites, "libraryResults");
        return;
    }

    if (state.currentPlaylist) {
        const playlist = state.playlists.find(
            item => item.id === state.currentPlaylist
        );

        if (!playlist) {
            state.currentPlaylist = null;
            renderLibrary();
            return;
        }

        rememberTracks(playlist.tracks);

        container.innerHTML = `
            <div class="playlist-heading">
                <h2>${escapeHTML(playlist.name)}</h2>
                <button class="subtle-button" data-action="back-playlists">
                    ← Все плейлисты
                </button>
            </div>`;

        if (!playlist.tracks.length) {
            container.innerHTML += `<div class="empty-state">В плейлисте пока нет песен.</div>`;
            return;
        }

        container.innerHTML += playlist.tracks.map((track, index) => `
            <article class="track-card" style="animation-delay:${index * 40}ms">
                <div class="track-image">
                    <img src="${escapeHTML(getImage(track))}" alt="">
                    <button class="track-play"
                        data-action="play"
                        data-track-id="${escapeHTML(track.id)}">▶</button>
                </div>
                <h3>${escapeHTML(track.title)}</h3>
                <p>${escapeHTML(track.artist || "Unknown")}</p>
                <button class="subtle-button"
                    data-action="remove-playlist-track"
                    data-track-id="${escapeHTML(track.id)}">
                    Удалить из списка
                </button>
            </article>
        `).join("");

        return;
    }

    if (!state.playlists.length) {
        container.innerHTML = `<div class="empty-state">Плейлистов пока нет. Создай первый!</div>`;
        return;
    }

    container.innerHTML = state.playlists.map((playlist, index) => `
        <article class="playlist-card"
            data-action="open-playlist"
            data-playlist-id="${escapeHTML(playlist.id)}"
            style="animation-delay:${index * 50}ms">
            <div class="playlist-art">♫</div>
            <h3>${escapeHTML(playlist.name)}</h3>
            <p>${playlist.tracks.length} треков</p>
            <button class="subtle-button"
                data-action="delete-playlist"
                data-playlist-id="${escapeHTML(playlist.id)}">
                Удалить плейлист
            </button>
        </article>
    `).join("");
}

$$("[data-library]").forEach(tab => {
    tab.addEventListener("click", () => {
        state.libraryMode = tab.dataset.library;
        state.currentPlaylist = null;
        renderLibrary();
    });
});

$("#createPlaylist")?.addEventListener("click", () => {
    const name = prompt("Как назовём плейлист?");
    if (!name?.trim()) return;

    const playlist = {
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        name: name.trim(),
        tracks: []
    };

    state.playlists.push(playlist);
    save(STORE.playlists, state.playlists);

    state.libraryMode = "playlists";
    state.currentPlaylist = playlist.id;

    renderPlaylistNavigation();
    navigate("library");
    renderLibrary();

    showNotice("Плейлист создан.");
});

function renderPlaylistNavigation() {
    const nav = $("#playlistNav");
    if (!nav) return;

    nav.innerHTML = state.playlists.map(playlist => `
        <button class="nav-item"
            data-action="open-playlist"
            data-playlist-id="${escapeHTML(playlist.id)}">
            <span>♫</span>${escapeHTML(playlist.name)}
        </button>
    `).join("");
}

/* =====================================
   PROFILE
===================================== */

function updateProfileUI() {
    const name = state.profile.name || "NOIR USER";
    const avatar = state.profile.avatar || "";

    if ($("#username")) $("#username").textContent = name;
    if ($("#topUsername")) $("#topUsername").textContent = name;

    ["#avatar", "#topAvatar"].forEach(selector => {
        const element = $(selector);
        if (!element) return;

        if (avatar) {
            element.style.backgroundImage = `url("${avatar.replace(/"/g, "")}")`;
            element.textContent = "";
        } else {
            element.style.backgroundImage = "";
            element.textContent = name.charAt(0).toUpperCase();
        }
    });
}

function openProfile() {
    if ($("#nameInput")) $("#nameInput").value = state.profile.name || "";
    if ($("#avatarInput")) $("#avatarInput").value = state.profile.avatar || "";
    $("#profileModal")?.classList.add("active");
}

function closeProfile() {
    $("#profileModal")?.classList.remove("active");
}

$("#profileButton")?.addEventListener("click", openProfile);
$("#profileTop")?.addEventListener("click", openProfile);
$("#closeModal")?.addEventListener("click", closeProfile);

$("#profileModal")?.addEventListener("click", event => {
    if (event.target.id === "profileModal") closeProfile();
});

$("#profileForm")?.addEventListener("submit", event => {
    event.preventDefault();

    const name = $("#nameInput")?.value.trim();
    const avatar = $("#avatarInput")?.value.trim();

    if (!name) {
        showNotice("Введи имя.");
        return;
    }

    if (avatar && !/^https?:\/\//i.test(avatar)) {
        showNotice("Ссылка на аватар должна начинаться с http:// или https://");
        return;
    }

    state.profile = { name, avatar };
    save(STORE.profile, state.profile);

    updateProfileUI();
    closeProfile();

    showNotice("Профиль сохранён.");
});

/* =====================================
   LYRICS — LRCLIB
===================================== */

async function loadLyrics(track) {
    state.lyrics = [];
    state.activeLyricIndex = -1;

    const placeholder = `
        <div class="lyrics-placeholder">
            <span>♫</span><p>Ищем текст песни...</p>
        </div>`;

    if ($("#lyrics")) $("#lyrics").innerHTML = placeholder;
    if ($("#cinemaLyrics")) $("#cinemaLyrics").innerHTML = placeholder;
    if ($("#lyricsStatus")) $("#lyricsStatus").textContent = "Поиск текста...";

    try {
        const url = new URL("https://lrclib.net/api/search");
        url.searchParams.set("track_name", track.title || "");
        if (track.artist) url.searchParams.set("artist_name", track.artist);

        const response = await fetch(url);
        if (!response.ok) throw new Error("Lyrics request failed");

        const results = await response.json();
        if (!Array.isArray(results) || !results.length) throw new Error("No lyrics");

        const match = results.find(item => item.syncedLyrics) ||
            results.find(item => item.plainLyrics);

        if (!match) throw new Error("No lyrics");

        if (match.syncedLyrics) {
            state.lyrics = parseLRC(match.syncedLyrics);
            renderLyrics();
            if ($("#lyricsStatus")) {
                $("#lyricsStatus").textContent = "Синхронизированный текст";
            }
        } else {
            const plain = escapeHTML(match.plainLyrics || "").replace(/\n/g, "<br>");

            const html = `<div class="plain-lyrics">${plain}</div>`;
            if ($("#lyrics")) $("#lyrics").innerHTML = html;
            if ($("#cinemaLyrics")) $("#cinemaLyrics").innerHTML = html;

            if ($("#lyricsStatus")) {
                $("#lyricsStatus").textContent = "Текст без таймкодов";
            }
        }
    } catch (error) {
        console.warn("Lyrics:", error);

        const missing = `
            <div class="lyrics-placeholder">
                <span>♫</span>
                <p>Текст этой версии песни не найден.</p>
            </div>`;

        if ($("#lyrics")) $("#lyrics").innerHTML = missing;
        if ($("#cinemaLyrics")) $("#cinemaLyrics").innerHTML = missing;
        if ($("#lyricsStatus")) $("#lyricsStatus").textContent = "Текст недоступен";
    }
}

function parseLRC(text) {
    const result = [];

    text.split(/\r?\n/).forEach(line => {
        const tags = [...line.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
        const content = line.replace(/(?:\[\d+:\d+(?:\.\d+)?\])+/g, "").trim();

        if (!content) return;

        tags.forEach(tag => {
            result.push({
                time: Number(tag[1]) * 60 + Number(tag[2]),
                text: content
            });
        });
    });

    return result.sort((a, b) => a.time - b.time);
}

function renderLyrics() {
    const html = state.lyrics.map((line, index) => `
        <div class="lyrics-line" data-lyric-index="${index}">
            ${escapeHTML(line.text)}
        </div>
    `).join("");

    if ($("#lyrics")) $("#lyrics").innerHTML = html;
    if ($("#cinemaLyrics")) $("#cinemaLyrics").innerHTML = html;
}

function startLyricsSync() {
    stopLyricsSync();

    state.lyricsTimer = setInterval(() => {
        if (!state.ytPlayer || !state.playerReady || !state.lyrics.length) return;

        let currentTime;

        try {
            currentTime = state.ytPlayer.getCurrentTime();
        } catch {
            return;
        }

        let activeIndex = -1;

        for (let i = 0; i < state.lyrics.length; i++) {
            if (currentTime >= state.lyrics[i].time) activeIndex = i;
            else break;
        }

        if (activeIndex === state.activeLyricIndex) return;
        state.activeLyricIndex = activeIndex;

        $$("[data-lyric-index]").forEach(line => {
            const active = Number(line.dataset.lyricIndex) === activeIndex;
            line.classList.toggle("active", active);

            if (active) {
                line.scrollIntoView({
                    behavior: "smooth",
                    block: "center"
                });
            }
        });
    }, 180);
}

function stopLyricsSync() {
    clearInterval(state.lyricsTimer);
    state.lyricsTimer = null;
}

function renderKaraoke() {
    if (state.currentTrack) updateTrackInfo(state.currentTrack);
}

$("#karaokePlay")?.addEventListener("click", () => {
    if (!state.currentTrack) {
        showNotice("Сначала выбери песню.");
        return;
    }
    $("#videoOverlay")?.classList.add("active");
});

/* =====================================
   CINEMA WINDOW
===================================== */

function closeCinema() {
    $("#videoOverlay")?.classList.remove("active");
}

$("#closeVideo")?.addEventListener("click", closeCinema);

$("#videoOverlay")?.addEventListener("click", event => {
    if (event.target.id === "videoOverlay") closeCinema();
});

$("#openPlayer")?.addEventListener("click", () => {
    if (!state.currentTrack) {
        showNotice("Сначала выбери песню.");
        return;
    }

    $("#videoOverlay")?.classList.add("active");
});

/* =====================================
   GLOBAL ACTIONS
===================================== */

document.addEventListener("click", event => {
    const button = event.target.closest("[data-action]");
    if (!button) return;

    const action = button.dataset.action;
    const id = button.dataset.trackId;
    const playlistId = button.dataset.playlistId;

    if (action === "play") {
        const track = getTrack(id);
        if (!track) return;

        let list = state.tracks;

        if (state.page === "home") list = state.homeTracks;

        if (state.page === "library" && state.libraryMode === "liked") {
            list = state.favorites;
        }

        if (state.currentPlaylist) {
            const playlist = state.playlists.find(
                item => item.id === state.currentPlaylist
            );
            if (playlist) list = playlist.tracks;
        }

        playTrack(track, list);
    }

    if (action === "favorite") {
        toggleFavorite(id);
    }

    if (action === "open-playlist") {
        state.currentPlaylist = playlistId;
        state.libraryMode = "playlists";
        navigate("library");
        renderLibrary();
    }

    if (action === "back-playlists") {
        state.currentPlaylist = null;
        renderLibrary();
    }

    if (action === "delete-playlist") {
        event.stopPropagation();

        if (!confirm("Удалить плейлист?")) return;

        state.playlists = state.playlists.filter(
            item => item.id !== playlistId
        );

        state.currentPlaylist = null;
        save(STORE.playlists, state.playlists);

        renderPlaylistNavigation();
        renderLibrary();

        showNotice("Плейлист удалён.");
    }

    if (action === "remove-playlist-track") {
        event.stopPropagation();

        const playlist = state.playlists.find(
            item => item.id === state.currentPlaylist
        );

        if (!playlist) return;

        playlist.tracks = playlist.tracks.filter(
            item => String(item.id) !== String(id)
        );

        save(STORE.playlists, state.playlists);
        renderLibrary();

        showNotice("Трек удалён из плейлиста.");
    }
});

/* =====================================
   KEYBOARD SHORTCUTS
===================================== */

document.addEventListener("keydown", event => {
    const tag = document.activeElement?.tagName;
    const typing = ["INPUT", "TEXTAREA"].includes(tag);

    if (event.key === "Escape") {
        closeCinema();
        closeProfile();
    }

    if (typing) return;

    if (event.code === "Space") {
        event.preventDefault();
        togglePlayback();
    }

    if (event.code === "ArrowRight" && event.altKey) playNext();
    if (event.code === "ArrowLeft" && event.altKey) playPrevious();
});

/* =====================================
   INITIALIZE
===================================== */

function initialize() {
    createSnow();

    updateProfileUI();
    updateFavoriteCount();
    updateFavoriteButton();
    updateModeButtons();
    renderPlaylistNavigation();

    loadYouTubeAPI();

    searchMusic("The Weeknd official music video", "homeResults");

    console.log("%c NOIR MUSIC — CINEMA MODE ", `
        background:#eee;
        color:#080808;
        padding:10px 18px;
        font-weight:900;
        letter-spacing:2px;
    `);
}

initialize();
