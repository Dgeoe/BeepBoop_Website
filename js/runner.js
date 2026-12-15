document.addEventListener("DOMContentLoaded", () => {
    "use strict";

    // CONFIGURE all images and game settings 

    const CONFIG = {
        assets: {
            idle: "images/runner/Poppet_Idle.png",
            run: "images/runner/Poppet_Run.png",
            jump: "images/runner/Poppet_Jump.png",
            slide: "images/runner/Poppet_Slide.png",
            blackhole: "images/runner/Blackhole.png",
            table: "images/runner/Table.png",
            obstacles: [
                { name: "jump-grape", file: "images/runner/obstacles/grape.png", kind: "jump", width: 58, height: 58 },
                { name: "jump-cheese", file: "images/runner/obstacles/cheese.png", kind: "jump", width: 58, height: 58 },
                { name: "slide-pig", file: "images/runner/obstacles/pig.png", kind: "slide", width: 104, height: 104 },
            ]
        },

        supabaseUrl: "https://bpgfighykymdjmttswdx.supabase.co", 
        supabaseAnonKey: "sb_publishable_Oj100YfIsO7GZekMJmAFjQ_DAkW9N75",
        leaderboardTable: "runner_scores",

        localBestKey: "anamirRunnerPersonalBest",

        width: 1000,
        height: 360
    };

    // PAGE ELEMENTS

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

    // **** Stop if the essential game elements are missing
    if (!canvas || !startButton || !startOverlay) {
        console.error("Runner setup error: Required HTML elements could not be found.");
        return;
    }

    const ctx = canvas.getContext("2d");

    if (!ctx) {return;}

    // GAME VARIABLES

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
    let windStreaks = [];

    let groundOffset = 0;
    let blackHolePulse = 0;
    let scoreSubmitted = false;

    const groundY = 300;

    const player = 
    {
        x: 175,
        y: groundY,
        size: 96,
        jumpVelocity: 0,
        gravity: 1750,
        onGround: true,
        slideTimer: 0,
        mode: "run"
    };

    // PERSONAL BEST

    function getPersonalBest() {
        try 
        { 
            return Number(localStorage.getItem(CONFIG.localBestKey)) || 0;
        } 
        catch (error) 
        {
            return 0;
        }
    }

    function savePersonalBest(value) {
        try 
        {
            localStorage.setItem(CONFIG.localBestKey, String(value));
        } 
        catch (error) 
        {
            console.warn("Could not save personal best.");
        }
    }

    function formatScore(value) 
    {
        return String(Math.floor(value)).padStart(5, "0");
    }

    let personalBest = getPersonalBest();

    if (bestValue) 
    {
        bestValue.textContent = formatScore(personalBest);
    }

    // LOAD all images

    function loadImage(name, path) {
        return new Promise(resolve => {
            const image = new Image();

            image.onload = () => 
            {
                images[name] = image;
                resolve(image);
            };

            image.onerror = () => 
            {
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
            loadImage("blackhole", CONFIG.assets.blackhole),
            loadImage("table", CONFIG.assets.table)
        ]);

        // Obstacle assets are listed directly in CONFIG above. Browsers cannot
        // enumerate a server folder, so add new obstacles by adding one config entry.
        obstacleImages = (await Promise.all(CONFIG.assets.obstacles.map(async obstacle => {
            if (!obstacle.file || !["jump", "slide"].includes(obstacle.kind)) {
                console.warn("Skipping invalid obstacle configuration:", obstacle);
                return null;
            }
            const image = await loadImage("obstacle-" + obstacle.name, obstacle.file);
            if (!image) return null;
            return {
                name: obstacle.name,
                kind: obstacle.kind,
                width: obstacle.width || image.naturalWidth,
                height: obstacle.height || image.naturalHeight,
                image
            };
        }))).filter(Boolean);
    }

    // SUPABASE Leaderboard

    function setupLeaderboard() 
    {
        if (!CONFIG.supabaseUrl || !CONFIG.supabaseAnonKey) 
            {
                if (leaderboardNote) {leaderboardNote.textContent = "Global leaderboard connection not on";}
                return;
            }

        if (!window.supabase || !window.supabase.createClient) {
            if (leaderboardNote) { leaderboardNote.textContent = "Leaderboard not on";}
            return;
        }

        supabaseClient = window.supabase.createClient(CONFIG.supabaseUrl, CONFIG.supabaseAnonKey);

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

    function createWindStreaks() {
        windStreaks = Array.from({ length: 12 }, () => ({
            x: Math.random() * CONFIG.width,
            y: 18 + Math.random() * (groundY - 35),
            length: 12 + Math.random() * 48,
            alpha: 0.12 + Math.random() * 0.32,
            width: 0.7 + Math.random() * 1.4
        }));
    }

    function updateWindStreaks(dt) {
        const windSpeed = speed * 1.35;
        windStreaks.forEach(streak => {
            streak.x -= windSpeed * dt;
            if (streak.x + streak.length < 0) {
                streak.x = CONFIG.width + Math.random() * 100;
                streak.y = 18 + Math.random() * (groundY - 35);
                streak.length = 12 + Math.random() * 48;
                streak.alpha = 0.12 + Math.random() * 0.32;
            }
        });
    }

    function drawBackground() {
        const w = CONFIG.width;
        const h = CONFIG.height;

        // Preserve the scene above the tabletop; draw the table only in its
        // lower ground strip instead of stretching it over the whole canvas.
        const tableTop = 240;
        const sky = ctx.createLinearGradient(0, 0, 0, tableTop);
        sky.addColorStop(0, "#100b1b");
        sky.addColorStop(1, "#171027");
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, w, tableTop);

        if (images.table) {
            ctx.drawImage(images.table, 0, tableTop, w, h - tableTop);
        }

        // Wind streaks 
        ctx.save();
        windStreaks.forEach(streak => {
            ctx.beginPath();
            ctx.moveTo(streak.x, streak.y);
            ctx.lineTo(streak.x + streak.length, streak.y);
            ctx.strokeStyle = `rgba(224, 214, 255, ${streak.alpha})`;
            ctx.lineWidth = streak.width;
            ctx.stroke();
        });
        ctx.restore();

        // Black hole on the left
        blackHolePulse += 0.035;
        const pulse = 1 + Math.sin(blackHolePulse) * 0.035;
        if (images.blackhole) {
            const size = 178 * pulse;
            ctx.save();
            ctx.shadowColor = "rgba(168,85,247,0.6)";
            ctx.shadowBlur = 28;
            ctx.drawImage(images.blackhole, -42, groundY - size - 22, size, size);
            ctx.restore();
        }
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

    function spawnObstacle() {
        const available = obstacleImages.filter(o => o.image);
        if (!available.length) return;

        const selected = available[Math.floor(Math.random() * available.length)];
        const kind = selected.kind;
        let width = selected.width;
        let height = selected.height;

        // Airborne hazards sit low enough to intersect a standing Poppet,
        // but high enough to pass over the crouched slide hitbox.

        obstacles.push({
            x: CONFIG.width + 30,
            y: kind === "jump"
                ? groundY - height
                : groundY - 48 - height,
            width,
            height,
            kind,
            image: selected.image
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
                y: groundY - 40,
                width: 68,
                height: 36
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

            // Overhead/slide hazards can only be cleared by sliding underneath;
            // jumping over them is deliberately not accepted.
            if (obstacle.kind === "slide") {
                const overlapsHorizontally =
                    playerBox.x < obstacleBox.x + obstacleBox.width &&
                    playerBox.x + playerBox.width > obstacleBox.x;
                return player.mode !== "slide" && overlapsHorizontally;
            }

            // Ground hazards are cleared by jumping, not by crouching.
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
        updateWindStreaks(dt);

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

        // Obstacles are consumed only when they reach the black-hole mouth.
        // Its visible right edge is approximately x=136 in the canvas.
        const blackHoleCaptureX = 132;
        obstacles = obstacles.filter(
            obstacle => obstacle.x + obstacle.width > blackHoleCaptureX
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
        createWindStreaks();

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
        createWindStreaks();
        drawScene();

        await loadAssets();

        drawScene();

        setupLeaderboard();

        console.log("Anamir Runner: Ready!");
    }

    initialiseGame();

});