
"use strict";

const express = require("express");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;

// Правильный импорт youtube-sr
const YouTubeModule = require("youtube-sr");
const YouTube = YouTubeModule.default || YouTubeModule;

app.use(express.json());
app.use(express.static(__dirname));

// Проверка сервера
app.get("/api/health", (req, res) => {
    res.json({
        success: true,
        message: "NOIR MUSIC server is working"
    });
});

// Поиск музыки
app.get("/api/search", async (req, res) => {
    const query = String(req.query.q || "").trim();

    if (!query) {
        return res.status(400).json({
            success: false,
            error: "Введите название песни"
        });
    }

    try {
        console.log(`[SEARCH] ${query}`);

        const videos = await YouTube.search(query, {
            limit: 24,
            type: "video"
        });

        const results = videos
            .filter(video => video && video.id)
            .map(video => ({
                id: video.id,
                title: video.title || "Без названия",
                artist: video.channel?.name || "Неизвестный исполнитель",
                thumbnail:
                    video.thumbnail?.url ||
                    `https://i.ytimg.com/vi/${video.id}/hqdefault.jpg`,
                duration: video.durationFormatted || "",
                url: `https://www.youtube.com/watch?v=${video.id}`
            }));

        console.log(`[SUCCESS] Найдено: ${results.length}`);

        res.json({
            success: true,
            results
        });

    } catch (error) {
        console.error("[SEARCH ERROR]", error);

        res.status(500).json({
            success: false,
            error: error.message || "Ошибка поиска YouTube"
        });
    }
});

// Запуск
app.listen(PORT, () => {
    console.log("--------------------------------");
    console.log("       NOIR MUSIC");
    console.log("--------------------------------");
    console.log(`Server: http://localhost:${PORT}`);
    console.log("--------------------------------");
});
