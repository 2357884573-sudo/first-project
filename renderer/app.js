// ============ State ============
const STATE = {
  pomodoro: 25 * 60,
  shortBreak: 5 * 60,
  longBreak: 15 * 60,
  currentMode: 'pomodoro',
  timeRemaining: 25 * 60,
  totalTime: 25 * 60,
  isRunning: false,
  completedSessionsInCycle: 0,
  totalCompleted: 0,
  timerId: null,
  longBreakInterval: 4,
  autoBreak: true,
  autoFocus: false,
};

// Load today's focus data
let todayData = JSON.parse(localStorage.getItem('pomodoro_today') || '{"date":"","focus":0,"completed":0}');

// Ensure today data is fresh
const today = new Date().toLocaleDateString('zh-CN');
if (todayData.date !== today) {
  todayData = { date: today, focus: 0, completed: 0 };
  saveTodayData();
}

// ============ DOM Refs ============
const $ = (s) => document.querySelector(s);
const $$ = (s) => document.querySelectorAll(s);

const timerMin = $('#timer-minutes');
const timerSec = $('#timer-seconds');
const phaseLabel = $('#phase-label');
const progressRing = $('.ring-progress');
const progressContainer = $('.timer-container');
const timerDisplay = $('.timer-display');
const btnStart = $('#btn-start');
const btnReset = $('#btn-reset');
const tabs = $$('.mode-tab');
const completedCount = $('#completed-count');
const todayFocus = $('#today-focus');
const sessionProgress = $('#session-progress');

const taskList = $('#task-list');
const taskInput = $('#task-input');
const btnAddTask = $('#btn-add-task');
const btnTaskToggle = $('#btn-task-toggle');
const taskBody = $('#task-body');

const btnSettings = $('#btn-settings');
const settingsModal = $('#settings-modal');
const btnSettingsClose = $('#btn-settings-close');
const btnSettingsSave = $('#btn-settings-save');

const ringCircumference = 2 * Math.PI * 88; // ~553.1

// ============ Sound ============
function playBeep() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.type = 'sine';
    osc.frequency.value = 660;
    gain.gain.setValueAtTime(0.4, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.5);
    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + 0.5);

    // Second beep
    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.connect(gain2);
    gain2.connect(ctx.destination);
    osc2.type = 'sine';
    osc2.frequency.value = 880;
    gain2.gain.setValueAtTime(0.4, ctx.currentTime + 0.15);
    gain2.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.65);
    osc2.start(ctx.currentTime + 0.15);
    osc2.stop(ctx.currentTime + 0.65);
  } catch (e) {
    // Audio not available
  }
}

// ============ Notifications ============
function notifyTimerEnd(mode) {
  const labels = { pomodoro: '专注时间到！休息一下吧 🎉', shortBreak: '休息结束，继续专注！', longBreak: '长休息结束，继续专注！' };
  const title = '🍅 番茄钟';
  const body = labels[mode] || labels.pomodoro;

  playBeep();
  flashTimer();

  if (window.electronAPI) {
    window.electronAPI.showNotification(title, body);
  }
}

function flashTimer() {
  progressContainer.classList.add('flash');
  setTimeout(() => progressContainer.classList.remove('flash'), 600);
}

// ============ Timer Logic ============
function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return { m: String(m).padStart(2, '0'), s: String(s).padStart(2, '0') };
}

function updateDisplay() {
  const { m, s } = formatTime(STATE.timeRemaining);
  timerMin.textContent = m;
  timerSec.textContent = s;

  const progress = STATE.totalTime > 0 ? 1 - STATE.timeRemaining / STATE.totalTime : 0;
  const offset = ringCircumference * (1 - progress);
  progressRing.style.strokeDashoffset = offset;

  document.querySelector('.timer-container').className = 'timer-container ' + STATE.currentMode;

  // Update window title
  const prefix = STATE.isRunning ? '▶ ' : '';
  document.title = `${prefix}${m}:${s} - 番茄钟`;
}

function updatePhaseLabel() {
  const labels = {
    pomodoro: STATE.isRunning ? '专注中...' : '准备开始',
    shortBreak: STATE.isRunning ? '休息中...' : '短休息',
    longBreak: STATE.isRunning ? '长休息中...' : '长休息',
  };
  phaseLabel.textContent = labels[STATE.currentMode];
}

function switchMode(mode) {
  if (STATE.isRunning) {
    stopTimer();
  }
  STATE.currentMode = mode;
  STATE.totalTime = STATE[mode];
  STATE.timeRemaining = STATE[mode];

  tabs.forEach(t => t.classList.toggle('active', t.dataset.mode === mode));

  btnStart.textContent = '开始';
  btnStart.className = 'ctrl-btn primary';
  timerDisplay.classList.remove('running');

  updateDisplay();
  updatePhaseLabel();
}

function tick() {
  STATE.timeRemaining--;
  updateDisplay();

  if (STATE.timeRemaining <= 0) {
    stopTimer();
    notifyTimerEnd(STATE.currentMode);
    handleTimerComplete();
    return;
  }

  STATE.timerId = setTimeout(tick, 1000);
}

function handleTimerComplete() {
  if (STATE.currentMode === 'pomodoro') {
    STATE.totalCompleted++;
    STATE.completedSessionsInCycle++;
    todayData.completed++;
    todayData.focus += Math.round(STATE.pomodoro / 60);
    saveTodayData();
    updateStats();

    if (STATE.completedSessionsInCycle >= STATE.longBreakInterval) {
      STATE.completedSessionsInCycle = 0;
      if (STATE.autoBreak) {
        setTimeout(() => switchMode('longBreak'), 1500);
        setTimeout(() => startTimer(), STATE.autoFocus ? 1600 : 3000);
      } else {
        switchMode('longBreak');
      }
    } else {
      if (STATE.autoBreak) {
        setTimeout(() => switchMode('shortBreak'), 1500);
        setTimeout(() => startTimer(), STATE.autoFocus ? 1600 : 3000);
      } else {
        switchMode('shortBreak');
      }
    }
  } else {
    // Break finished — switch to pomodoro
    if (STATE.autoFocus) {
      setTimeout(() => switchMode('pomodoro'), 1500);
      setTimeout(() => startTimer(), 3000);
    } else {
      switchMode('pomodoro');
    }
  }
}

function startTimer() {
  if (STATE.isRunning) return;
  STATE.isRunning = true;
  btnStart.textContent = '暂停';
  btnStart.className = 'ctrl-btn primary running';
  timerDisplay.classList.add('running');
  updatePhaseLabel();
  tick();
}

function pauseTimer() {
  if (!STATE.isRunning) return;
  STATE.isRunning = false;
  clearTimeout(STATE.timerId);
  STATE.timerId = null;
  btnStart.textContent = '继续';
  btnStart.className = 'ctrl-btn primary';
  timerDisplay.classList.remove('running');
  updatePhaseLabel();
}

function stopTimer() {
  STATE.isRunning = false;
  clearTimeout(STATE.timerId);
  STATE.timerId = null;
  btnStart.textContent = '开始';
  btnStart.className = 'ctrl-btn primary';
  timerDisplay.classList.remove('running');
  updatePhaseLabel();
}

function resetTimer() {
  if (STATE.isRunning) {
    pauseTimer();
  }
  STATE.timeRemaining = STATE[STATE.currentMode];
  STATE.totalTime = STATE[STATE.currentMode];
  btnStart.textContent = '开始';
  updateDisplay();
  updatePhaseLabel();
}

// ============ Stats ============
function updateStats() {
  completedCount.textContent = STATE.totalCompleted;
  todayFocus.textContent = todayData.focus;
  sessionProgress.textContent = `${STATE.completedSessionsInCycle}/${STATE.longBreakInterval}`;
}

// ============ Settings ============
function loadSettings() {
  const saved = localStorage.getItem('pomodoro_settings');
  if (saved) {
    try {
      const s = JSON.parse(saved);
      STATE.pomodoro = (s.pomodoro || 25) * 60;
      STATE.shortBreak = (s.short || 5) * 60;
      STATE.longBreak = (s.long || 15) * 60;
      STATE.longBreakInterval = s.longInterval || 4;
      STATE.autoBreak = s.autoBreak !== false;
      STATE.autoFocus = s.autoFocus || false;

      STATE.timeRemaining = STATE[STATE.currentMode];
      STATE.totalTime = STATE[STATE.currentMode];

      $('#setting-pomodoro').value = s.pomodoro || 25;
      $('#setting-short').value = s.short || 5;
      $('#setting-long').value = s.long || 15;
      $('#setting-long-interval').value = s.longInterval || 4;
      $('#setting-auto-break').checked = s.autoBreak !== false;
      $('#setting-auto-focus').checked = s.autoFocus || false;
    } catch (e) { /* ignore */ }
  }
}

function saveSettings() {
  const settings = {
    pomodoro: parseInt($('#setting-pomodoro').value) || 25,
    short: parseInt($('#setting-short').value) || 5,
    long: parseInt($('#setting-long').value) || 15,
    longInterval: parseInt($('#setting-long-interval').value) || 4,
    autoBreak: $('#setting-auto-break').checked,
    autoFocus: $('#setting-auto-focus').checked,
  };
  localStorage.setItem('pomodoro_settings', JSON.stringify(settings));
  loadSettings();
}

// ============ Today Data ============
function saveTodayData() {
  localStorage.setItem('pomodoro_today', JSON.stringify(todayData));
}

// ============ Tasks ============
function loadTasks() {
  const tasks = JSON.parse(localStorage.getItem('pomodoro_tasks') || '[]');
  renderTasks(tasks);
}

function getTasks() {
  return JSON.parse(localStorage.getItem('pomodoro_tasks') || '[]');
}

function saveTasks(tasks) {
  localStorage.setItem('pomodoro_tasks', JSON.stringify(tasks));
  renderTasks(tasks);
}

function renderTasks(tasks) {
  if (tasks.length === 0) {
    taskList.innerHTML = '<li class="task-empty">暂无任务，添加一个吧 ✨</li>';
    return;
  }
  taskList.innerHTML = tasks.map((t, i) => `
    <li class="task-item" data-index="${i}">
      <div class="task-checkbox ${t.done ? 'done' : ''}"></div>
      <span class="task-text ${t.done ? 'done' : ''}">${escapeHtml(t.text)}</span>
      <button class="task-delete" title="删除">✕</button>
    </li>
  `).join('');
}

function escapeHtml(str) {
  const d = document.createElement('div');
  d.textContent = str;
  return d.innerHTML;
}

function addTask() {
  const text = taskInput.value.trim();
  if (!text) return;
  const tasks = getTasks();
  tasks.push({ text, done: false });
  saveTasks(tasks);
  taskInput.value = '';
}

function toggleTask(index) {
  const tasks = getTasks();
  if (!tasks[index]) return;
  tasks[index].done = !tasks[index].done;
  saveTasks(tasks);
}

function deleteTask(index) {
  const tasks = getTasks();
  tasks.splice(index, 1);
  saveTasks(tasks);
}

// ============ Event Listeners ============

// Window controls
$('#btn-minimize').addEventListener('click', () => window.electronAPI?.minimize());
$('#btn-close').addEventListener('click', () => window.electronAPI?.close());

// Tabs
tabs.forEach(tab => tab.addEventListener('click', () => {
  switchMode(tab.dataset.mode);
}));

// Controls
btnStart.addEventListener('click', () => {
  if (STATE.isRunning) {
    pauseTimer();
  } else {
    startTimer();
  }
});

btnReset.addEventListener('click', resetTimer);

// Tasks
btnAddTask.addEventListener('click', addTask);
taskInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') addTask();
});

taskList.addEventListener('click', (e) => {
  const item = e.target.closest('.task-item');
  if (!item) return;
  const idx = parseInt(item.dataset.index);

  if (e.target.classList.contains('task-checkbox')) {
    toggleTask(idx);
  } else if (e.target.classList.contains('task-delete')) {
    deleteTask(idx);
  }
});

btnTaskToggle.addEventListener('click', () => {
  taskBody.classList.toggle('hidden');
  btnTaskToggle.classList.toggle('expanded');
});

// Settings
btnSettings.addEventListener('click', () => {
  settingsModal.classList.remove('hidden');
});

btnSettingsClose.addEventListener('click', () => {
  settingsModal.classList.add('hidden');
});

settingsModal.addEventListener('click', (e) => {
  if (e.target === settingsModal) {
    settingsModal.classList.add('hidden');
  }
});

btnSettingsSave.addEventListener('click', () => {
  saveSettings();
  settingsModal.classList.add('hidden');
});

// Keyboard shortcuts
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    settingsModal.classList.add('hidden');
  }
  if (e.key === ' ' && !settingsModal.matches(':not(.hidden)') && document.activeElement !== taskInput) {
    e.preventDefault();
    btnStart.click();
  }
});

// ============ Init ============
loadSettings();
updateStats();
updateDisplay();
updatePhaseLabel();
loadTasks();
