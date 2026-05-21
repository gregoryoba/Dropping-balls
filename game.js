
'use strict';

/* ── Konstanty ── */
const DIFFICULTY_SETTINGS = {
    easy:   { speedMin: 1.5, speedMax: 2.8,  spawnMs: 1800, multiplier: 1   },
    normal: { speedMin: 2.5, speedMax: 4.2,  spawnMs: 1300, multiplier: 1.5 },
    hard:   { speedMin: 4.0, speedMax: 6.5,  spawnMs: 900,  multiplier: 2   }
};

const BALL_TYPES = [
    {color: '#4fc3f7', points: 10, radius: 18 },
    { color: '#81c784', points: 15, radius: 16 },
    { color: '#ffb74d', points: 25, radius: 14 },
    { color: '#ce93d8', points: 20, radius: 16 },
    { color: '#ffd54f', points: 40, radius: 13 }
];

const MAX_MISSED   = 3;
const PLAYER_W     = 100;
const PLAYER_H     = 14;
const PLATFORM_H   = 10;
const PLAYER_SPEED = 5.5;

/* ── Stav hry ── */
let canvas, ctx;
let animId        = null;
let spawnTimer    = null;
let running       = false;
let playerX       = 0;
let balls         = [];
let score         = 0;
let caught        = 0;
let missed        = 0;
let startTime     = null;
let keys          = { left: false, right: false };
let playerName    = 'Hráč';
let difficulty    = 'normal';
let particles     = [];

/* ── Float-bezpečné zaokrouhlení ── */
function r(v) { return Math.round(v * 100) / 100; }

/* ── DOM reference ── */
function el(id) {
    const e = document.getElementById(id);
    if (!e) throw new Error('Element nenalezen: ' + id);
    return e;
}

/* ── Inicializace canvasu ── */
function initCanvas() {
    try {
        canvas = el('game-canvas');
        ctx    = canvas.getContext('2d');
        resizeCanvas();
        window.addEventListener('resize', resizeCanvas);
    } catch (err) {
        console.error('Chyba inicializace canvasu:', err);
        alert('Nepodařilo se inicializovat canvas. Zkus obnovit stránku.');
    }
}

function resizeCanvas() {
    if (!canvas) return;
    const maxW = Math.min(window.innerWidth - 32, 1000);
    const maxH = Math.min(window.innerHeight - 120, 520);
    canvas.width  = maxW;
    canvas.height = maxH;
    playerX = canvas.width / 2;
}

/* ── Validace vstupu ── */
function validatePlayerName(name) {
    if (typeof name !== 'string') throw new TypeError('Jméno musí být text.');
    const trimmed = name.trim();
    if (trimmed.length === 0) throw new RangeError('Jméno nesmí být prázdné.');
    if (trimmed.length > 20)  throw new RangeError('Jméno je příliš dlouhé (max 20 znaků).');
    const allowed = /^[a-zA-Z0-9áčďéěíňóřšťúůýžÁČĎÉĚÍŇÓŘŠŤÚŮÝŽ _-]+$/;
    if (!allowed.test(trimmed)) throw new Error('Jméno obsahuje nedovolené znaky.');
    return trimmed;
}

/* ── Start hry ── */
function startGame() {
    try {
        const nameInput = el('player-name');
        const errorSpan = el('name-error');
        errorSpan.textContent = '';

        try {
            playerName = validatePlayerName(nameInput.value || 'Hráč');
        } catch (err) {
            errorSpan.textContent = err.message;
            nameInput.focus();
            return;
        }

        const diffSelect = el('difficulty');
        const diffVal    = diffSelect ? diffSelect.value : 'normal';
        if (!DIFFICULTY_SETTINGS[diffVal]) throw new RangeError('Neplatná obtížnost: ' + diffVal);
        difficulty = diffVal;

        el('menu-box').classList.add('hidden');
        el('gameover-box').classList.add('hidden');
        el('overlay').style.display  = 'none';
        el('hud').classList.remove('hidden');
        el('hud-name').textContent   = playerName;

        resetState();
        startTime = Date.now();
        running   = true;
        scheduleSpawn();
        requestAnimationFrame(loop);

    } catch (err) {
        console.error('Chyba spuštění hry:', err);
        alert('Nepodařilo se spustit hru: ' + err.message);
    }
}

function resetState() {
    score     = 0;
    caught    = 0;
    missed    = 0;
    balls     = [];
    particles = [];
    keys      = { left: false, right: false };
    playerX   = canvas.width / 2;
    updateHUD();
    if (spawnTimer) { clearTimeout(spawnTimer); spawnTimer = null; }
    if (animId)     { cancelAnimationFrame(animId); animId = null; }
}

/* ── Spawn koulí ── */
function scheduleSpawn() {
    if (!running) return;
    try {
        const cfg = DIFFICULTY_SETTINGS[difficulty];
        spawnBall(cfg);
        spawnTimer = setTimeout(scheduleSpawn, cfg.spawnMs + Math.random() * 300);
    } catch (err) {
        console.error('Chyba spawnu:', err);
    }
}

function spawnBall(cfg) {
    const type   = BALL_TYPES[Math.floor(Math.random() * BALL_TYPES.length)];
    const radius = type.radius;
    const x      = r(radius + Math.random() * (canvas.width - radius * 2));
    const speed  = r(cfg.speedMin + Math.random() * (cfg.speedMax - cfg.speedMin));
    balls.push({ x, y: -radius, radius, speed, color: type.color, points: type.points });
}

/* ── Herní smyčka ── */
function loop() {
    if (!running) return;
    try {
        update();
        draw();
        animId = requestAnimationFrame(loop);
    } catch (err) {
        running = false;
        console.error('Chyba herní smyčky:', err);
    }
}

function update() {
    /* pohyb hráče */
    if (keys.left)  playerX = Math.max(PLAYER_W / 2, playerX - PLAYER_SPEED);
    if (keys.right) playerX = Math.min(canvas.width - PLAYER_W / 2, playerX + PLAYER_SPEED);

    const platformY = canvas.height - PLATFORM_H;
    const playerTop = platformY - PLAYER_H;

    /* pohyb + kolize koulí */
    for (let i = balls.length - 1; i >= 0; i--) {
        const b = balls[i];
        b.y = r(b.y + b.speed);

        /* zachycení */
        const hitX  = Math.abs(b.x - playerX) < (PLAYER_W / 2 + b.radius * 0.6);
        const hitY  = b.y + b.radius >= playerTop && b.y + b.radius <= playerTop + PLAYER_H + b.speed + 2;

        if (hitX && hitY) {
            const pts = Math.round(b.points * DIFFICULTY_SETTINGS[difficulty].multiplier);
            score    += pts;
            caught   += 1;
           // spawnParticles(b.x, playerTop, b.color, '+' + pts);
            balls.splice(i, 1);
            updateHUD();
            continue;
        }

        /* zmeškání */
        if (b.y - b.radius > canvas.height) {
            missed += 1;
            spawnParticles(b.x, canvas.height - 30, '#e57373', '✕');
            balls.splice(i, 1);
            updateHUD();
            if (missed >= MAX_MISSED) { endGame(); return; }
        }
    }

    /* částice */
    for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.y  -= 1.2;
        p.life -= 1;
        if (p.life <= 0) particles.splice(i, 1);
    }
}

/* ── Vykreslení ── */
function draw() {
    const W = canvas.width;
    const H = canvas.height;

    /* pozadí */
    ctx.fillStyle = '#0a0a1a';
    ctx.fillRect(0, 0, W, H);

    /* hvězdičky (statické, seed z indexu) */
    drawStars(W, H);

    /* platforma */
    const platformY = H - PLATFORM_H;
    ctx.fillStyle = '#2a2a4a';
    ctx.fillRect(0, platformY, W, PLATFORM_H);
    ctx.fillStyle = '#4fc3f7';
    ctx.fillRect(0, platformY, W, 2);

    /* hráč */
    ctx.fillStyle = '#4fc3f7';
    ctx.shadowColor = '#4fc3f7';
    ctx.shadowBlur  = 10;
    ctx.beginPath();
    ctx.roundRect(playerX - PLAYER_W / 2, platformY - PLAYER_H, PLAYER_W, PLAYER_H, 5);
    ctx.fill();
    ctx.shadowBlur = 0;

    /* koule */
    balls.forEach(function(b) {
        ctx.fillStyle   = b.color;
        ctx.shadowColor = b.color;
        ctx.shadowBlur  = 12;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
    });

    /* částice */
    particles.forEach(function(p) {
        const alpha = Math.max(0, p.life / 40);
        ctx.fillStyle   = p.color;
        ctx.globalAlpha = alpha;
        ctx.font        = 'bold 14px "Segoe UI", sans-serif';
        ctx.fillText(p.text, p.x, p.y);
        ctx.globalAlpha = 1;
    });
}

/* hvězdičky */
const STARS = (function() {
    const arr = [];
    for (let i = 0; i < 80; i++) {
        arr.push({
            x: Math.random(),
            y: Math.random(),
            r: Math.random() * 1.2 + 0.3,
            a: Math.random() * 0.7 + 0.2
        });
    }
    return arr;
}());

function drawStars(W, H) {
    STARS.forEach(function(s) {
        ctx.fillStyle   = '#ffffff';
        ctx.globalAlpha = s.a;
        ctx.beginPath();
        ctx.arc(s.x * W, s.y * (H - 30), s.r, 0, Math.PI * 2);
        ctx.fill();
    });
    ctx.globalAlpha = 1;
}

/* částice */
function spawnParticles(x, y, color, text) {
    particles.push({ x: x - 14, y: y, color: color, text: text, life: 40 });
}

/* ── HUD ── */
function updateHUD() {
    try {
        el('hud-score').textContent  = score;
        el('hud-missed').textContent = missed;
        const secs = startTime ? Math.floor((Date.now() - startTime) / 1000) : 0;
        el('hud-time').textContent   = secs + 's';
    } catch (err) {
        console.warn('Chyba aktualizace HUD:', err);
    }
}

/* živý čas v HUD */
setInterval(function() { if (running) updateHUD(); }, 1000);

/* ── Konec hry ── */
function endGame() {
    running = false;
    clearTimeout(spawnTimer);
    cancelAnimationFrame(animId);

    try {
        const elapsed = startTime ? Math.floor((Date.now() - startTime) / 1000) : 0;
        el('overlay').style.display = 'flex';
        el('gameover-box').classList.remove('hidden');
        el('go-name').textContent   = 'Hráč: ' + playerName;
        el('go-score').textContent  = score;
        el('go-caught').textContent = caught;
        el('go-missed').textContent = missed;
        el('go-time').textContent   = elapsed + 's';
    } catch (err) {
        console.error('Chyba zobrazení game over:', err);
    }
}

function restartGame() {
    try {
        el('gameover-box').classList.add('hidden');
        el('overlay').style.display = 'none';
        resetState();
        startTime = Date.now();
        running   = true;
        scheduleSpawn();
        requestAnimationFrame(loop);
    } catch (err) {
        console.error('Chyba restartu:', err);
        alert('Nepodařilo se restartovat hru: ' + err.message);
    }
}

function backToMenu() {
    try {
        running = false;
        clearTimeout(spawnTimer);
        cancelAnimationFrame(animId);
        el('gameover-box').classList.add('hidden');
        el('menu-box').classList.remove('hidden');
        el('overlay').style.display = 'flex';
        el('hud').classList.add('hidden');
    } catch (err) {
        console.error('Chyba návratu do menu:', err);
    }
}

/* ── Klávesnice ── */
document.addEventListener('keydown', function(e) {
    try {
        switch (e.key) {
            case 'a': case 'A': case 'ArrowLeft':  keys.left  = true; break;
            case 'd': case 'D': case 'ArrowRight': keys.right = true; break;
            case 'Escape': if (running) { endGame(); backToMenu(); } break;
        }
    } catch (err) {
        console.error('Chyba keydown:', err);
    }
});

document.addEventListener('keyup', function(e) {
    try {
        switch (e.key) {
            case 'a': case 'A': case 'ArrowLeft':  keys.left  = false; break;
            case 'd': case 'D': case 'ArrowRight': keys.right = false; break;
        }
    } catch (err) {
        console.error('Chyba keyup:', err);
    }
});

/* ── Detekce ztráty fokusu ── */
window.addEventListener('blur', function() { keys.left = false; keys.right = false; });

/* ── Spuštění ── */
(function init() {
    try {
        initCanvas();
    } catch (err) {
        console.error('Chyba inicializace:', err);
        alert('Chyba inicializace aplikace: ' + err.message);
    } finally {
        console.log('Ball Drop inicializován — ' + new Date().toLocaleString('cs-CZ'));
    }
}());