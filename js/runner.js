/* =========================================
   ANAMIR WEB RUNNER
   Beep Boop Productions
========================================= */

document.addEventListener("DOMContentLoaded", () => {
    "use strict";

    // -----------------------------
    // CONFIGURATION
    // -----------------------------

    const CONFIG = {
        assets: {
            idle: "images/Runner/Poppet_Idle.png",
            run: "images/Runner/Poppet_Run.png",
            jump: "images/Runner/Poppet_Jump.png",
            slide: "images/Runner/Poppet_Slide.png",
            blackhole: "images/Runner/Blackhole.png",

            obstacles: [
            {
                name: "pig",
                path: "images/runner/obstacles/Pig.png",
                kind: "jump",
                width: 104,
                height: 58
            },
            {
                name: "grape",
                path: "images/runner/obstacles/Grape.png",
                kind: "slide",
                width: 58,
                height: 88
            },
            {
                name: "cheese",
                path: "images/runner/obstacles/Cheese.png",
                kind: "jump",
                width: 58,
                height: 42
            }
        ]
        },

        supabaseUrl: "https://bpgfighykymdjmttswdx.supabase.co",
        supabaseAnonKey: "sb_publishable_Oj100YfIsO7GZekMJmAFjQ_DAkW9N75",
        leaderboardTable: "runner_scores",

        localBestKey: "anamirRunnerPersonalBest",

        width: 1000,
        height: 360
    };

    // -----------------------------
    // PAGE ELEMENTS
    // -----------------------------

    const canvas = document.getElementById("runnerCanvas");
    const startButton = document.getElementById("startButton");
    const restartButton = document.getElementById("restartButton");

    const startOverlay = document.getElementById("startOverlay");
    const gameOverOverlay = document.getElementById("gameOverOverlay");

    const scoreValue = document.getElementById("scoreValue");
    const bestValue = document.getElementById("bestValue");
    const finalScore = document.getElementById("finalScore");
    const statusText = document.getElementById("gameStatus");

    const scoreForm = document.getElementById("scoreForm");
    const initialsInput = document.getElementById("initialsInput");
    const scoreMessage = document.getElementById("scoreMessage");
    const submitScoreButton = document.getElementById("submitScoreButton");

    const leaderboardList = document.getElementById("leaderboardList");
    const leaderboardNote = document.getElementById("leaderboardNote");

    const shareButton = document.getElementById("shareButton");

    // Stop safely if the essential game elements are missing.
    if (!canvas || !startButton || !startOverlay) {
        console.error("Runner setup error: Required HTML elements could not be found.");
        return;
    }

    const ctx = canvas.getContext("2d");

    if (!ctx) {
        console.error("Runner setup error: Canvas could not be started.");
        return;
    }

    // -----------------------------
    // GAME VARIABLES
    // -----------------------------

    const images = {};
    let obstacleImages = [];
    let supabaseClient = null;

    let gameState = "ready";
    let animationId = null;
    let lastTime = 0;

    let elapsed = 0;
    let score = 0;
    let speed = 360;
    let spawnTimer = 0;

    let obstacles = [];

    let groundOffset = 0;
    let blackHolePulse = 0;
    let scoreSubmitted = false;

    const groundY = 300;

    const player = {
        x: 175,
        y: groundY,
        size: 96,
        jumpVelocity: 0,
        gravity: 1750,
        onGround: true,
        slideTimer: 0,
        mode: "run"
    };

    // -----------------------------
    // PERSONAL BEST
    // -----------------------------

    function getPersonalBest() {
        try {
            return Number(localStorage.getItem(CONFIG.localBestKey)) || 0;
        } catch (error) {
            return 0;
        }
    }

    function savePersonalBest(value) {
        try {
            localStorage.setItem(CONFIG.localBestKey, String(value));
        } catch (error) {
            console.warn("Could not save personal best.");
        }
    }

    function formatScore(value) {
        return String(Math.floor(value)).padStart(5, "0");
    }

    let personalBest = getPersonalBest();

    if (bestValue) {
        bestValue.textContent = formatScore(personalBest);
    }

    // -----------------------------
    // IMAGE LOADING
    // -----------------------------

    function loadImage(name, path) {
        return new Promise(resolve => {
            const image = new Image();

            image.onload = () => {
                images[name] = image;
                resolve(image);
            };

            image.onerror = () => {
                console.warn("Image not found:", path);
                images[name] = null;
                resolve(null);
            };

            image.src = path;
        });
    }

    async function loadAssets() 
    {
        await Promise.all([
            loadImage("idle", CONFIG.assets.idle),
            loadImage("run", CONFIG.assets.run),
            loadImage("jump", CONFIG.assets.jump),
            loadImage("slide", CONFIG.assets.slide),
            loadImage("blackhole", CONFIG.assets.blackhole)
        ]);

        obstacleImages = await Promise.all(
            CONFIG.assets.obstacles.map(async obstacle => ({
                ...obstacle,
                image: await loadImage(
                    "obstacle-" + obstacle.name,
                    obstacle.path
                )
            }))
        );
    }

    // -----------------------------
    // SUPABASE
    // -----------------------------

    function setupLeaderboard() {
        if (!CONFIG.supabaseUrl || !CONFIG.supabaseAnonKey) {
            if (leaderboardNote) {
                leaderboardNote.textContent =
                    "Global leaderboard connection has not been configured yet.";
            }
            return;
        }

        if (!window.supabase || !window.supabase.createClient) {
            if (leaderboardNote) {
                leaderboardNote.textContent =
                    "Leaderboard service could not be loaded.";
            }
            return;
        }

        supabaseClient = window.supabase.createClient(
            CONFIG.supabaseUrl,
            CONFIG.supabaseAnonKey
        );

        loadLeaderboard();
    }

    async function loadLeaderboard() {
        if (!supabaseClient || !leaderboardList) return;

        try {
            const { data, error } = await supabaseClient
                .from(CONFIG.leaderboardTable)
                .select("initials, score")
                .order("score", { ascending: false })
                .limit(10);

            if (error) throw error;

            leaderboardList.innerHTML = "";

            if (!data || data.length === 0) {
                leaderboardList.innerHTML =
                    '<li class="leaderboard-empty">No scores yet. Be the first!</li>';
                return;
            }

            data.forEach((entry, index) => {
                const item = document.createElement("li");

                const rank = document.createElement("span");
                rank.className = "leaderboard-rank";
                rank.textContent = String(index + 1).padStart(2, "0");

                const name = document.createElement("span");
                name.className = "leaderboard-name";
                name.textContent = entry.initials;

                const points = document.createElement("span");
                points.className = "leaderboard-score";
                points.textContent = formatScore(entry.score);

                item.append(rank, name, points);
                leaderboardList.appendChild(item);
            });

            if (leaderboardNote) {
                leaderboardNote.textContent =
                    "The ten highest scores from Anamir Web Runner players.";
            }

        } catch (error) {
            console.error("Leaderboard error:", error);

            if (leaderboardNote) {
                leaderboardNote.textContent =
                    "Leaderboard temporarily unavailable.";
            }
        }
    }

    // -----------------------------
    // BACKGROUND
    // -----------------------------

    function drawBackground() {
        const w = CONFIG.width;
        const h = CONFIG.height;

        const gradient = ctx.createLinearGradient(0, 0, 0, h);
        gradient.addColorStop(0, "#100b1b");
        gradient.addColorStop(1, "#171027");

        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, w, h);

        // Background stars.
        for (let i = 0; i < 30; i++) {
            const x = (i * 97 + 35) % w;
            const y = 35 + ((i * 53) % 155);

            ctx.fillStyle = "rgba(192,132,252,0.3)";
            ctx.fillRect(x, y, 2, 2);
        }

        // Black hole on the left.
        blackHolePulse += 0.035;

        const pulse = 1 + Math.sin(blackHolePulse) * 0.035;

        if (images.blackhole) {
            const size = 178 * pulse;

            ctx.save();
            ctx.shadowColor = "rgba(168,85,247,0.6)";
            ctx.shadowBlur = 28;

            ctx.drawImage(
                images.blackhole,
                -42,
                groundY - size + 22,
                size,
                size
            );

            ctx.restore();

        } else {
            const glow = ctx.createRadialGradient(
                25, 222, 8,
                25, 222, 115
            );

            glow.addColorStop(0, "#030207");
            glow.addColorStop(0.4, "#160a25");
            glow.addColorStop(0.7, "rgba(168,85,247,0.4)");
            glow.addColorStop(1, "rgba(168,85,247,0)");

            ctx.fillStyle = glow;
            ctx.beginPath();
            ctx.arc(25, 222, 115, 0, Math.PI * 2);
            ctx.fill();
        }

        // Wooden tabletop.
        const wood = ctx.createLinearGradient(0, groundY, 0, h);
        wood.addColorStop(0, "#8b542f");
        wood.addColorStop(0.18, "#704124");
        wood.addColorStop(1, "#4a291b");
        ctx.fillStyle = wood;
        ctx.fillRect(0, groundY, w, h - groundY);

        // Subtle wood grain, scrolling beneath the player.
        ctx.save();
        ctx.globalAlpha = 0.24;
        ctx.strokeStyle = "#d49a62";
        ctx.lineWidth = 2;
        for (let i = 0; i < 13; i++) {
            const y = groundY + 9 + i * 5;
            const offset = (groundOffset * (0.25 + (i % 3) * 0.08)) % 150;
            ctx.beginPath();
            ctx.moveTo(-150 - offset, y);
            ctx.bezierCurveTo(80 - offset, y - 3, 170 - offset, y + 3, 330 - offset, y);
            ctx.bezierCurveTo(500 - offset, y - 2, 650 - offset, y + 2, 850 - offset, y);
            ctx.stroke();
        }
        ctx.restore();

        // Long red table runner across the tabletop.
        const runner = ctx.createLinearGradient(0, groundY + 12, 0, groundY + 72);
        runner.addColorStop(0, "#9f2637");
        runner.addColorStop(0.5, "#7d1729");
        runner.addColorStop(1, "#54101e");
        ctx.fillStyle = runner;
        ctx.fillRect(0, groundY + 12, w, 60);

        // Stitched runner edges.
        ctx.save();
        ctx.strokeStyle = "rgba(238, 180, 157, 0.55)";
        ctx.lineWidth = 1;
        ctx.setLineDash([5, 7]);
        ctx.beginPath();
        ctx.moveTo(0, groundY + 17);
        ctx.lineTo(w, groundY + 17);
        ctx.moveTo(0, groundY + 67);
        ctx.lineTo(w, groundY + 67);
        ctx.stroke();
        ctx.restore();

        // Front edge of the tabletop.
        ctx.strokeStyle = "#d19a65";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(0, groundY + 1);
        ctx.lineTo(w, groundY + 1);
        ctx.stroke();
    }

    // -----------------------------
    // PLAYER
    // -----------------------------

    function drawPlayer() {
        let image = images[player.mode] || images.run || images.idle;

        let width = player.size;
        let height = player.size;
        let y = player.y - height;

        if (player.mode === "slide") {
            width = 105;
            height = 64;
            y = groundY - height + 2;
        }

        if (image) {
            ctx.drawImage(
                image,
                player.x - 8,
                y,
                width,
                height
            );
        } 
    }

    // -----------------------------
    // OBSTACLES
    // -----------------------------

    function spawnObstacle() 
    {
        const available = obstacleImages.filter(o => o.image);

        const selected = available.length
            ? available[Math.floor(Math.random() * available.length)]
            : null;

        // Every object has an independent 50/50 chance
        // of appearing on the floor or in the air.
        const kind = Math.random() < 0.5 ? "jump" : "slide";

        let width = selected ? selected.width : 54;
        let height = selected ? selected.height : 58;

        if (kind === "slide") {
            // Scale airborne objects down to leave room underneath.
            const scale = Math.min(1, 38 / height);

            width *= scale;
            height *= scale;
        }

        obstacles.push({
            x: CONFIG.width + 30,
            y: kind === "jump"
                ? groundY - height
                : groundY - 88 - height,
            width,
            height,
            kind,
            image: selected ? selected.image : null
        });
    }

    function drawObstacle(obstacle) {
        if (obstacle.image) {
            ctx.drawImage(
                obstacle.image,
                obstacle.x,
                obstacle.y,
                obstacle.width,
                obstacle.height
            );
            return;
        }
    }

    // -----------------------------
    // COLLISION
    // -----------------------------

    function rectanglesOverlap(a, b) {
        return (
            a.x < b.x + b.width &&
            a.x + a.width > b.x &&
            a.y < b.y + b.height &&
            a.y + a.height > b.y
        );
    }

    function checkCollision() {
        const playerBox = player.mode === "slide"
            ? {
                x: player.x + 12,
                y: groundY - 43,
                width: 68,
                height: 38
            }
            : {
                x: player.x + 18,
                y: player.y - 67,
                width: 48,
                height: 62
            };

        return obstacles.some(obstacle => {
            const obstacleBox = {
                x: obstacle.x + 5,
                y: obstacle.y + 4,
                width: obstacle.width - 10,
                height: obstacle.height - 8
            };

            return rectanglesOverlap(playerBox, obstacleBox);
        });
    }

    // -----------------------------
    // PLAYER ACTIONS
    // -----------------------------

    function jump() {
        if (gameState !== "playing") return;

        if (player.onGround && player.slideTimer <= 0) {
            player.jumpVelocity = -690;
            player.onGround = false;
            player.mode = "jump";
        }
    }

    function slide() {
        if (gameState !== "playing") return;

        if (player.onGround) {
            player.slideTimer = 0.65;
            player.mode = "slide";
        }
    }

    // -----------------------------
    // GAME UPDATE
    // -----------------------------

    function update(dt) {
        if (gameState !== "playing") return;

        elapsed += dt;

        score = Math.floor(elapsed * 10);
        speed = Math.min(1050, 360 + elapsed * 18 + Math.pow(elapsed, 1.5) * 2.2);

        scoreValue.textContent = formatScore(score);

        groundOffset = (groundOffset + speed * dt) % 90;

        // Jump physics.
        if (!player.onGround) {
            player.jumpVelocity += player.gravity * dt;
            player.y += player.jumpVelocity * dt;

            if (player.y >= groundY) {
                player.y = groundY;
                player.jumpVelocity = 0;
                player.onGround = true;
                player.mode = "run";
            }
        }

        // Slide timer.
        if (player.slideTimer > 0) {
            player.slideTimer -= dt;

            if (player.slideTimer <= 0 && player.onGround) {
                player.mode = "run";
            }
        }

        // Spawn obstacles.
        spawnTimer -= dt;

        if (spawnTimer <= 0) {
            spawnObstacle();

            spawnTimer =
                Math.max(0.62, 1.38 - elapsed * 0.012) +
                Math.random() * 0.28;
        }

        // Move obstacles.
        obstacles.forEach(obstacle => {
            obstacle.x -= speed * dt;
        });

        obstacles = obstacles.filter(
            obstacle => obstacle.x + obstacle.width > -10
        );

        if (checkCollision()) {
            endGame();
        }
    }

    // -----------------------------
    // DRAW EVERYTHING
    // -----------------------------

    function drawScene() {
        drawBackground();

        obstacles.forEach(drawObstacle);

        drawPlayer();

    }

    // -----------------------------
    // GAME LOOP
    // -----------------------------

    function gameLoop(timestamp) {
        if (gameState !== "playing") return;

        if (!lastTime) {
            lastTime = timestamp;
        }

        const dt = Math.min(
            (timestamp - lastTime) / 1000,
            0.035
        );

        lastTime = timestamp;

        update(dt);
        drawScene();

        if (gameState === "playing") {
            animationId = requestAnimationFrame(gameLoop);
        }
    }

    // -----------------------------
    // START GAME
    // -----------------------------

    function startGame() {
        console.log("Anamir Runner: Starting game.");

        if (animationId !== null) {
            cancelAnimationFrame(animationId);
        }

        gameState = "playing";

        elapsed = 0;
        score = 0;
        speed = 360;
        spawnTimer = 1.1;

        obstacles = [];

        player.y = groundY;
        player.jumpVelocity = 0;
        player.onGround = true;
        player.slideTimer = 0;
        player.mode = "run";

        scoreSubmitted = false;

        scoreValue.textContent = formatScore(0);
        if (statusText) statusText.textContent = "";

        startOverlay.classList.add("runner-overlay-hidden");
        gameOverOverlay.classList.add("runner-overlay-hidden");

        if (scoreMessage) scoreMessage.textContent = "";
        if (initialsInput) initialsInput.value = "";
        if (submitScoreButton) submitScoreButton.disabled = false;

        lastTime = 0;

        animationId = requestAnimationFrame(gameLoop);
    }

    // -----------------------------
    // END GAME
    // -----------------------------

    function endGame() {
        if (gameState !== "playing") return;

        gameState = "over";
        player.mode = "idle";

        if (animationId !== null) {
            cancelAnimationFrame(animationId);
        }

        const previousBest = getPersonalBest();

        if (score > previousBest) {
            savePersonalBest(score);
            personalBest = score;
            bestValue.textContent = formatScore(score);
        }

        finalScore.textContent = formatScore(score);
        if (statusText) statusText.textContent = "GAME OVER";
        const gameOverHeading = gameOverOverlay.querySelector("h2");
        if (gameOverHeading) gameOverHeading.textContent = "GAME OVER";

        gameOverOverlay.classList.remove("runner-overlay-hidden");

        if (initialsInput) {
            initialsInput.focus();
        }

        drawScene();
    }

    // -----------------------------
    // SCORE SUBMISSION
    // -----------------------------

    async function submitScore(event) {
        event.preventDefault();

        if (scoreSubmitted) return;

        const initials = initialsInput.value
            .trim()
            .toUpperCase();

        if (!/^[A-Z]{3}$/.test(initials)) {
            scoreMessage.textContent =
                "Please enter exactly three letters.";
            return;
        }

        if (!supabaseClient) {
            scoreMessage.textContent =
                "Your personal best has been saved on this device. Global scores aren't connected yet.";

            scoreSubmitted = true;
            submitScoreButton.disabled = true;
            return;
        }

        submitScoreButton.disabled = true;
        scoreMessage.textContent = "Submitting score...";

        try {
            const { error } = await supabaseClient
                .from(CONFIG.leaderboardTable)
                .insert([{
                    initials: initials,
                    score: score
                }]);

            if (error) throw error;

            scoreSubmitted = true;
            scoreMessage.textContent =
                "Score submitted! Nice escape.";

            await loadLeaderboard();

        } catch (error) {
            console.error("Score submission failed:", error);

            scoreMessage.textContent =
                "Couldn't submit your score. Please try again.";

            submitScoreButton.disabled = false;
        }
    }

    // -----------------------------
    // SHARE CHALLENGE
    // -----------------------------

    async function shareChallenge() {
        const best = getPersonalBest();
        const url = window.location.href;

        const message = best
            ? `I scored ${best} in Anamir Web Runner! Can you beat me? ${url}`
            : `Can you escape the black hole in Anamir Web Runner? ${url}`;

        try {
            if (navigator.share) {
                await navigator.share({
                    title: "Anamir Web Runner",
                    text: message,
                    url: url
                });
            } else if (navigator.clipboard) {
                await navigator.clipboard.writeText(message);

                shareButton.textContent = "CHALLENGE COPIED!";

                setTimeout(() => {
                    shareButton.textContent = "SHARE THE CHALLENGE ↗";
                }, 2000);
            } else {
                window.prompt("Copy your challenge:", message);
            }
        } catch (error) {
            console.log("Sharing cancelled or unavailable.");
        }
    }

    // -----------------------------
    // BUTTON LISTENERS
    // -----------------------------

    startButton.addEventListener("click", startGame);

    if (restartButton) {
        restartButton.addEventListener("click", startGame);
    }

    if (scoreForm) {
        scoreForm.addEventListener("submit", submitScore);
    }

    if (shareButton) {
        shareButton.addEventListener("click", shareChallenge);
    }

    // -----------------------------
    // KEYBOARD CONTROLS
    // -----------------------------

    window.addEventListener("keydown", event => {
        if (
            event.code === "Space" ||
            event.code === "ArrowUp" ||
            event.code === "KeyW"
        ) {
            if (gameState === "playing") {
                event.preventDefault();
                jump();
            } else if (gameState === "ready" && event.code === "Space") {
                event.preventDefault();
                startGame();
            }
        }

        if (
            event.code === "ArrowDown" ||
            event.code === "KeyS"
        ) {
            if (gameState === "playing") {
                event.preventDefault();
                slide();
            }
        }
    });

    // -----------------------------
    // MOBILE CONTROLS
    // -----------------------------

    const touchJump = document.getElementById("touchJump");
    const touchSlide = document.getElementById("touchSlide");

    if (touchJump) {
        touchJump.addEventListener("pointerdown", event => {
            event.preventDefault();
            jump();
        });
    }

    if (touchSlide) {
        touchSlide.addEventListener("pointerdown", event => {
            event.preventDefault();
            slide();
        });
    }

    canvas.addEventListener("pointerdown", event => {
        if (gameState !== "playing") return;

        const bounds = canvas.getBoundingClientRect();
        const x = event.clientX - bounds.left;

        if (x < bounds.width / 2) {
            jump();
        } else {
            slide();
        }
    });

    // -----------------------------
    // INITIALS INPUT
    // -----------------------------

    if (initialsInput) {
        initialsInput.addEventListener("input", () => {
            initialsInput.value = initialsInput.value
                .replace(/[^a-z]/gi, "")
                .slice(0, 3)
                .toUpperCase();
        });
    }

    // -----------------------------
    // INITIALISE
    // -----------------------------

    async function initialiseGame() {
        console.log("Anamir Runner: Initialising...");

        if (statusText) statusText.textContent = "";
        drawScene();

        await loadAssets();

        drawScene();

        setupLeaderboard();

        console.log("Anamir Runner: Ready!");
    }

    initialiseGame();

});