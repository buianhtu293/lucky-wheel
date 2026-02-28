// script.js - modular Lucky Wheel implementation

// State Module: single source of truth
const State = (function() {
    const participants = [];
    let currentRotation = 0; // in degrees
    let spinning = false;

    function addParticipant(name) {
        participants.push(name);
    }
    function removeParticipant(index) {
        participants.splice(index, 1);
    }
    function getParticipants() {
        return participants.slice(); // return copy
    }
    function setRotation(deg) {
        currentRotation = deg % 360;
        if (currentRotation < 0) currentRotation += 360;
    }
    function getRotation() {
        return currentRotation;
    }
    function isSpinning() {
        return spinning;
    }
    function setSpinning(val) {
        spinning = !!val;
    }

    return {
        addParticipant,
        removeParticipant,
        getParticipants,
        setRotation,
        getRotation,
        isSpinning,
        setSpinning
    };
})();

// Wheel Renderer Module
const WheelRenderer = (function() {
    const canvas = document.getElementById('wheel');
    const ctx = canvas.getContext('2d');

    function resize() {
        // make canvas square based on container width
        const container = document.getElementById('wheel-container');
        const size = Math.min(container.clientWidth, window.innerHeight * 0.5);
        canvas.width = size;
        canvas.height = size;
        draw();
    }

    function draw() {
        const parts = State.getParticipants();
        const n = parts.length;
        const radius = canvas.width / 2;

        // clear
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        if (n === 0) {
            // nothing to draw
            ctx.save();
            ctx.fillStyle = '#999';
            ctx.font = '16px sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.restore();
            return;
        }

        const anglePer = 2 * Math.PI / n;

        // rotation expressed in degrees (clockwise) stored in state
        const currentRot = State.getRotation() * Math.PI / 180;
        // offset positions segment centers so index0 is at pointer at rotation=0
        const offset = -Math.PI / 2 - anglePer / 2;

        parts.forEach((name, i) => {
            const startAngle = offset + currentRot + i * anglePer;
            const endAngle = startAngle + anglePer;

            // fill
            ctx.beginPath();
            ctx.moveTo(radius, radius);
            ctx.arc(radius, radius, radius, startAngle, endAngle);
            ctx.closePath();
            ctx.fillStyle = colorForIndex(i, n);
            ctx.fill();

            // text
            ctx.save();
            ctx.translate(radius, radius);
            ctx.rotate(startAngle + anglePer / 2);
            ctx.fillStyle = '#000';
            ctx.font = '14px sans-serif';
            ctx.textAlign = 'right';
            ctx.textBaseline = 'middle';
            ctx.fillText(name, radius - 10, 0);
            ctx.restore();
        });
    }

    function colorForIndex(i, total) {
        const hue = Math.round((360 / total) * i);
        return `hsl(${hue},70%,60%)`;
    }

    return {
        draw,
        resize
    };
})();

// Spin Engine Module
const SpinEngine = (function() {
    let animationFrameId = null;
    let startTime = null;
    let startRot = 0;
    let targetRot = 0; // in degrees
    // configurable total animation duration (ms)
    let duration = 4000;
    let resolveSpin;

    function easeOutCubic(t) {
        return 1 - Math.pow(1 - t, 3);
    }

    function spinTo(absDeg, spins = 5) {
        if (State.isSpinning()) return Promise.reject('Already spinning');
        State.setSpinning(true);
        startTime = null;
        startRot = State.getRotation();
        // absDeg is the absolute wheel rotation (0‑360) we want to end on
        // compute minimal positive delta from startRot
        const delta = ((absDeg - startRot) % 360 + 360) % 360;
        // final rotation equals startRot + full rotations + delta
        targetRot = startRot + spins * 360 + delta;
        duration = SpinEngine.duration;

        return new Promise((resolve) => {
            resolveSpin = resolve;
            animationFrameId = requestAnimationFrame(step);
        });
    }

    function step(timestamp) {
        if (!startTime) startTime = timestamp;
        const elapsed = timestamp - startTime;
        let t = Math.min(elapsed / duration, 1);
        const eased = easeOutCubic(t);
        const current = startRot + (targetRot - startRot) * eased;
        State.setRotation(current);
        WheelRenderer.draw();

        if (t < 1) {
            animationFrameId = requestAnimationFrame(step);
        } else {
            State.setSpinning(false);
            animationFrameId = null;
            resolveSpin();
        }
    }

    function randomSpin() {
        const parts = State.getParticipants();
        const n = parts.length;
        if (n === 0) return Promise.resolve(null);

        const randomIndex = Math.floor(Math.random() * n);
        const anglePer = 360 / n;
        // add random offset within the segment (0 to anglePer)
        const offset = Math.random() * anglePer;
        // compute absolute rotation so the chosen slice lands under the pointer.
        // inversion of the click-to-index formula yields:
        //   rotation = (-idx*anglePer + anglePer/2 - delta) mod 360
        // where delta ∈ [0,anglePer).  previous implementation used +offset,
        // which could push the wheel into the wrong slice for small n.
        const targetAngle = ((-randomIndex * anglePer + anglePer / 2 - offset) % 360 + 360) % 360;
        return spinTo(targetAngle, 4 + Math.random() * 3 | 0).then(() => randomIndex);
    }

    function targetSpin(index) {
        const parts = State.getParticipants();
        const n = parts.length;
        if (n === 0 || index < 0 || index >= n) return Promise.resolve(null);

        const anglePer = 360 / n;
        // add random offset within the segment (0 to anglePer)
        const offset = Math.random() * anglePer;
        const targetAngle = ((-index * anglePer + anglePer / 2 - offset) % 360 + 360) % 360;
        return spinTo(targetAngle, 4 + Math.random() * 3 | 0).then(() => index);
    }

    return {
        randomSpin,
        targetSpin,
        // expose duration to allow configuration
        duration
    };
})();

// UI Controller Module
const UIController = (function() {
    const nameInput = document.getElementById('name-input');
    const addBtn = document.getElementById('add-btn');
    const listEl = document.getElementById('participant-list');
    const spinBtn = document.getElementById('spin-btn');
    const modal = document.getElementById('result-modal');
    const resultText = document.getElementById('result-text');
    const keepBtn = document.getElementById('keep-btn');
    const removeBtn = document.getElementById('remove-btn');

    function init() {
        addBtn.addEventListener('click', onAdd);
        nameInput.addEventListener('keydown', e => {
            if (e.key === 'Enter') onAdd();
        });
        spinBtn.addEventListener('click', onSpin);
        document.getElementById('wheel').addEventListener('click', onWheelClick);
        listEl.addEventListener('click', onListClick);
        listEl.addEventListener('keydown', onListKeydown);
        keepBtn.addEventListener('click', hideModal);
        removeBtn.addEventListener('click', onRemoveWinner);
        document.addEventListener('keydown', e => {
            if (e.key === 'Escape' && modal.classList.contains('visible')) {
                hideModal();
            }
        });
        renderList();
        WheelRenderer.resize();
        window.addEventListener('resize', WheelRenderer.resize);
    }

    function onAdd() {
        const raw = nameInput.value.trim();
        if (!raw) return;
        const parts = State.getParticipants();
        if (parts.some(p => p.toLowerCase() === raw.toLowerCase())) {
            alert('Duplicate participant');
            return;
        }
        State.addParticipant(raw);
        nameInput.value = '';
        renderList();
        WheelRenderer.draw();
    }

    function renderList() {
        const parts = State.getParticipants();
        listEl.innerHTML = '';
        parts.forEach((name, idx) => {
            const li = document.createElement('li');
            li.className = 'participant-item';
            const span = document.createElement('span');
            span.className = 'name';
            span.setAttribute('tabindex', '0');
            span.textContent = name;
            span.dataset.index = idx;
            const btn = document.createElement('button');
            btn.className = 'remove-btn';
            btn.textContent = 'Remove';
            btn.dataset.index = idx;
            li.appendChild(span);
            li.appendChild(btn);
            listEl.appendChild(li);
        });
        // disable spin button if not enough participants
        spinBtn.disabled = parts.length === 0 || State.isSpinning();
    }

    function onListClick(e) {
        if (State.isSpinning()) return; // ignore clicks while spinning
        if (e.target.classList.contains('remove-btn')) {
            const idx = parseInt(e.target.dataset.index,10);
            State.removeParticipant(idx);
            renderList();
            WheelRenderer.draw();
        } else if (e.target.classList.contains('name')) {
            const idx = parseInt(e.target.dataset.index,10);
            spinBtn.disabled = true;
            // state will be set by engine
            SpinEngine.targetSpin(idx).then(winIdx => {
                spinBtn.disabled = false;
                showModal(winIdx);
            });
        }
    }

    function onListKeydown(e) {
        if (State.isSpinning()) return;
        if ((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('name')) {
            e.preventDefault();
            const idx = parseInt(e.target.dataset.index,10);
            spinBtn.disabled = true;
            SpinEngine.targetSpin(idx).then(winIdx => {
                spinBtn.disabled = false;
                showModal(winIdx);
            });
        }
    }

    function onWheelClick(e) {
        if (State.isSpinning()) return;
        const parts = State.getParticipants();
        const n = parts.length;
        if (n === 0) return;
        const canvas = e.currentTarget;
        const rect = canvas.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const x = e.clientX - cx;
        const y = e.clientY - cy;
        let ang = Math.atan2(y, x) * 180 / Math.PI; // 0° at +x
        ang = (ang + 90 + 360) % 360; // convert to 0° at top
        ang = (ang - State.getRotation() + 360) % 360; // remove current rotation
        const anglePer = 360 / n;
        // include half‑segment offset so clicks fall into correct slice
        ang = (ang + anglePer / 2) % 360;
        const idx = Math.floor(ang / anglePer) % n;
        if (idx >= 0 && idx < n) {
            spinBtn.disabled = true;
            SpinEngine.targetSpin(idx).then(winIdx => {
                spinBtn.disabled = false;
                showModal(winIdx);
            });
        }
    }

    function onSpin() {
        spinBtn.disabled = true;
        addBtn.disabled = true;
        nameInput.disabled = true;
        SpinEngine.randomSpin().then(winIdx => {
            spinBtn.disabled = false;
            addBtn.disabled = false;
            nameInput.disabled = false;
            showModal(winIdx);
        });
    }

    function showModal(idx) {
        if (idx === null) return;
        const parts = State.getParticipants();
        resultText.textContent = `Winner: ${parts[idx]}`;
        modal.classList.add('visible');
        modal.dataset.winnerIndex = idx;
        // focus for accessibility
        keepBtn.focus();
        Confetti.start();
        Sound.playWin();
    }

    function hideModal() {
        modal.classList.remove('visible');
    }

    function onRemoveWinner() {
        const idx = parseInt(modal.dataset.winnerIndex,10);
        State.removeParticipant(idx);
        renderList();
        WheelRenderer.draw();
        hideModal();
    }

    return {
        init
    };
})();

// Confetti Module (simple DOM-based effect)
const Confetti = (function() {
    const colors = ['#EF5350','#AB47BC','#5C6BC0','#29B6F6','#26A69A','#9CCC65','#FFCA28','#FF7043'];
    let intervalId;

    function start() {
        stop();
        const duration = 3000;
        const end = Date.now() + duration;
        intervalId = setInterval(() => {
            if (Date.now() > end) {
                stop();
                return;
            }
            createPiece();
        }, 100);
    }

    function stop() {
        clearInterval(intervalId);
    }

    function createPiece() {
        const piece = document.createElement('div');
        piece.className = 'confetti-piece';
        document.body.appendChild(piece);
        const size = Math.random() * 8 + 4;
        piece.style.width = `${size}px`;
        piece.style.height = `${size * 0.4}px`;
        piece.style.background = colors[Math.floor(Math.random() * colors.length)];
        piece.style.position = 'fixed';
        piece.style.top = '0';
        piece.style.left = `${Math.random() * 100}vw`;
        piece.style.opacity = '1';
        piece.style.transform = `rotate(${Math.random() * 360}deg)`;
        piece.style.zIndex = '9999';
        const fall = piece.animate([
            { transform: piece.style.transform, top: '0', opacity: 1 },
            { transform: piece.style.transform, top: '100vh', opacity: 0 }
        ], {
            duration: 2000 + Math.random() * 1000,
            easing: 'ease-out'
        });
        fall.onfinish = () => piece.remove();
    }

    return {
        start,
        stop
    };
})();

// Sound module: small click/tada effect using Web Audio
const Sound = (function() {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    function playTone(freq, duration) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.type = 'sine';
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.2, ctx.currentTime);
        osc.start();
        osc.stop(ctx.currentTime + duration);
    }
    function playWin() {
        playTone(440, 0.2);
        setTimeout(() => playTone(660, 0.15), 220);
    }
    return { playWin };
})();

// initialize
UIController.init();
