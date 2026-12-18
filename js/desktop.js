(function () {
  const DIGESTS = window.DIGESTS || [];
  const desktop = document.getElementById("desktop");
  const windowsRoot = document.getElementById("windows");
  const iconsRoot = document.getElementById("icons");
  const tasksRoot = document.getElementById("tasks");
  const startButton = document.getElementById("start-button");
  const startMenu = document.getElementById("start-menu");
  const contextMenu = document.getElementById("context-menu");
  const shutdown = document.getElementById("shutdown");
  const shutdownTitle = document.getElementById("shutdown-title");
  const shutdownText = document.getElementById("shutdown-text");
  const shutdownBack = document.getElementById("shutdown-back");
  const clock = document.getElementById("clock");

  const windows = new Map();
  let zTop = 1;
  let activeId = null;
  let cascade = 0;
  let shutdownTimer = 0;

  const HANDLES = ["n", "s", "e", "w", "ne", "nw", "se", "sw"]
    .map((dir) => `<div class="resize ${dir}" data-dir="${dir}"></div>`)
    .join("");

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (char) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    }[char]));
  }

  function recycleSvg(className) {
    const cls = className ? ` class="${className}"` : "";
    return `<img${cls} src="assets/recycle.png" alt="" draggable="false">`;
  }

  function tickClock() {
    const now = new Date();
    const time = now.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
    const date = now.toLocaleDateString("ru-RU", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    });
    clock.textContent = time;
    clock.dateTime = now.toISOString();
    clock.title = date;
    clock.setAttribute("aria-label", `${date}, ${time}`);
  }

  function selectIcon(id) {
    document.querySelectorAll(".desktop-icon").forEach((el) => {
      el.classList.toggle("selected", el.dataset.id === id);
    });
  }

  function clearSelection() {
    document.querySelectorAll(".desktop-icon.selected").forEach((el) => {
      el.classList.remove("selected");
    });
  }

  function renderIcons() {
    iconsRoot.innerHTML = "";
    DIGESTS.forEach((digest) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "desktop-icon";
      button.dataset.id = digest.id;
      button.title = `${digest.blurb}, ${digest.period}`;
      button.innerHTML = `<img class="icon-art" draggable="false" alt="" src="${digest.thumb}"><span class="icon-label">${escapeHtml(digest.title)}</span>`;
      button.addEventListener("click", () => openDigest(digest.id));
      iconsRoot.append(button);
    });
  }

  function renderStart() {
    const left = document.getElementById("start-digests");
    const right = document.getElementById("start-places");
    left.innerHTML = "";
    DIGESTS.forEach((digest) => {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.id = digest.id;
      button.innerHTML = `<img src="${digest.thumb}" alt="" draggable="false"><span><b>${escapeHtml(digest.title)}</b><small>${escapeHtml(digest.period)}</small></span>`;
      left.append(button);
    });
    right.innerHTML = "";
    [
      ["help", "Справка"],
      ["recycle", "Корзина"],
      ["props", "Свойства экрана"],
      ["show-desktop", "Свернуть всё"],
    ].forEach(([action, label]) => {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.action = action;
      button.textContent = label;
      right.append(button);
    });
  }

  function closeTransient() {
    startMenu.hidden = true;
    startButton.classList.remove("pressed");
    startButton.setAttribute("aria-expanded", "false");
    contextMenu.hidden = true;
  }

  function renderTasks() {
    tasksRoot.innerHTML = "";
    windows.forEach((state) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "task-button" + (!state.minimized && state.id === activeId ? " active" : "");
      button.innerHTML = `${state.taskIcon}<span>${escapeHtml(state.taskLabel)}</span>`;
      button.addEventListener("click", () => {
        if (!state.minimized && activeId === state.id) minimize(state.id);
        else {
          state.minimized = false;
          state.el.classList.remove("minimized");
          focusWindow(state.id);
        }
      });
      tasksRoot.append(button);
    });
  }

  function focusWindow(id) {
    const state = windows.get(id);
    if (!state || state.minimized) return;
    activeId = id;
    zTop += 1;
    state.el.style.zIndex = String(zTop);
    windows.forEach((item, itemId) => {
      item.el.classList.toggle("inactive", itemId !== id);
    });
    renderTasks();
  }

  function closeWindow(id) {
    const state = windows.get(id);
    if (!state) return;
    if (state.ro) state.ro.disconnect();
    state.el.remove();
    windows.delete(id);
    if (activeId === id) {
      activeId = null;
      let next = null;
      let nextZ = -1;
      windows.forEach((item) => {
        if (item.minimized) return;
        const z = Number(item.el.style.zIndex || 0);
        if (z >= nextZ) {
          nextZ = z;
          next = item;
        }
      });
      if (next) focusWindow(next.id);
      else renderTasks();
    } else {
      renderTasks();
    }
  }

  function topmostOpen(exceptId) {
    let next = null;
    let nextZ = -1;
    windows.forEach((item) => {
      if (item.minimized || item.id === exceptId) return;
      const z = Number(item.el.style.zIndex || 0);
      if (z >= nextZ) {
        nextZ = z;
        next = item;
      }
    });
    return next;
  }

  function minimize(id) {
    const state = windows.get(id);
    if (!state || state.minimized) return;
    state.minimized = true;
    state.el.classList.add("minimized");
    state.el.classList.add("inactive");
    if (activeId === id) {
      activeId = null;
      const next = topmostOpen(id);
      if (next) {
        focusWindow(next.id);
        return;
      }
    }
    renderTasks();
  }

  function toggleMax(state) {
    const button = state.el.querySelector('[aria-label="Maximize"]');
    if (state.maximized) {
      const rect = state.restoreRect;
      state.maximized = false;
      state.el.classList.remove("maximized");
      if (rect) {
        state.el.style.left = rect.x + "px";
        state.el.style.top = rect.y + "px";
        state.el.style.width = rect.w + "px";
        state.el.style.height = rect.h + "px";
      }
      if (button) button.title = "Развернуть";
      return;
    }
    const desk = desktop.getBoundingClientRect();
    const rect = state.el.getBoundingClientRect();
    state.restoreRect = {
      x: rect.left - desk.left,
      y: rect.top - desk.top,
      w: rect.width,
      h: rect.height,
    };
    state.maximized = true;
    state.el.classList.add("maximized");
    state.el.style.left = "0px";
    state.el.style.top = "0px";
    state.el.style.width = "100%";
    state.el.style.height = "100%";
    if (button) button.title = "Восстановить";
  }

  function resizeMove(state, start, event) {
    const desk = desktop.getBoundingClientRect();
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    const dir = start.dir;
    let { x, y, w, h } = start.rect;
    if (dir.includes("e")) w += dx;
    if (dir.includes("s")) h += dy;
    if (dir.includes("w")) {
      w -= dx;
      x += dx;
    }
    if (dir.includes("n")) {
      h -= dy;
      y += dy;
    }
    const minW = Math.min(320, desk.width);
    const minH = Math.min(200, desk.height);
    if (w < minW) {
      if (dir.includes("w")) x -= minW - w;
      w = minW;
    }
    if (h < minH) {
      if (dir.includes("n")) y -= minH - h;
      h = minH;
    }
    if (x < 0) {
      w += x;
      x = 0;
    }
    if (y < 0) {
      h += y;
      y = 0;
    }
    if (x + w > desk.width) w = desk.width - x;
    if (y + h > desk.height) h = desk.height - y;
    state.el.style.left = x + "px";
    state.el.style.top = y + "px";
    state.el.style.width = Math.max(160, w) + "px";
    state.el.style.height = Math.max(120, h) + "px";
  }

  function bindResize(state) {
    state.el.querySelectorAll(".resize").forEach((handle) => {
      handle.addEventListener("pointerdown", (event) => {
        if (event.button !== 0 || state.maximized) return;
        event.stopPropagation();
        event.preventDefault();
        focusWindow(state.id);
        const desk = desktop.getBoundingClientRect();
        const rect = state.el.getBoundingClientRect();
        const start = {
          x: event.clientX,
          y: event.clientY,
          dir: handle.dataset.dir,
          rect: {
            x: rect.left - desk.left,
            y: rect.top - desk.top,
            w: rect.width,
            h: rect.height,
          },
        };
        handle.setPointerCapture(event.pointerId);
        const move = (ev) => resizeMove(state, start, ev);
        state.resizing = true;
        const up = () => {
          state.resizing = false;
          handle.removeEventListener("pointermove", move);
          handle.removeEventListener("pointerup", up);
          if (state.zoomMode === "fit") {
            const extraW = state.el.offsetWidth - state.scroller.clientWidth;
            fitWindowToImage(state, state.el.offsetWidth - extraW);
          }
        };
        handle.addEventListener("pointermove", move);
        handle.addEventListener("pointerup", up);
      });
    });
  }

  function bindDrag(state) {
    const title = state.el.querySelector(".title-bar");
    title.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      if (event.target.closest(".title-bar-controls")) return;
      focusWindow(state.id);
      if (state.maximized) return;
      event.preventDefault();
      const desk = desktop.getBoundingClientRect();
      const rect = state.el.getBoundingClientRect();
      const start = {
        x: event.clientX,
        y: event.clientY,
        left: rect.left - desk.left,
        top: rect.top - desk.top,
      };
      title.setPointerCapture(event.pointerId);
      const move = (ev) => {
        const bounds = desktop.getBoundingClientRect();
        const width = state.el.offsetWidth;
        let x = start.left + ev.clientX - start.x;
        let y = start.top + ev.clientY - start.y;
        x = Math.min(Math.max(-width + 120, x), bounds.width - 48);
        y = Math.min(Math.max(0, y), Math.max(0, bounds.height - 32));
        state.el.style.left = x + "px";
        state.el.style.top = y + "px";
      };
      const up = () => {
        title.removeEventListener("pointermove", move);
        title.removeEventListener("pointerup", up);
      };
      title.addEventListener("pointermove", move);
      title.addEventListener("pointerup", up);
    });
    title.addEventListener("dblclick", (event) => {
      if (event.target.closest(".title-bar-controls")) return;
      toggleMax(state);
    });
  }

  function placeWindow(el, width, height) {
    const desk = desktop.getBoundingClientRect();
    const w = Math.max(240, Math.min(width, desk.width - 28));
    const h = Math.max(180, Math.min(height, desk.height - 28));
    const offset = (cascade++ % 6) * 26;
    let left = (desk.width - w) / 2 - 34 + offset;
    let top = (desk.height - h) / 2 - 16 + offset;
    left = Math.max(8, Math.min(left, Math.max(8, desk.width - w - 8)));
    top = Math.max(8, Math.min(top, Math.max(8, desk.height - h - 8)));
    el.style.width = w + "px";
    el.style.height = h + "px";
    el.style.left = left + "px";
    el.style.top = top + "px";
  }

  function createWindow(options) {
    const state = {
      id: options.id,
      minimized: false,
      maximized: false,
      restoreRect: null,
      zoomMode: "fit",
      taskLabel: options.taskLabel || options.title,
      taskIcon: options.taskIcon || "",
      ro: null,
      el: document.createElement("div"),
    };
    const el = state.el;
    el.className = "window digest-window";
    el.dataset.id = options.id;
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-label", options.title);
    el.innerHTML = `
      <div class="title-bar">
        <div class="title-bar-text">${options.headingIcon || ""}<span class="title-caption">${escapeHtml(options.title)}</span></div>
        <div class="title-bar-controls">
          <button type="button" aria-label="Minimize" title="Свернуть"></button>
          <button type="button" aria-label="Maximize" title="Развернуть"></button>
          <button type="button" aria-label="Close" title="Закрыть"></button>
        </div>
      </div>
      <div class="window-content"></div>
      ${HANDLES}`;
    el.addEventListener("pointerdown", () => focusWindow(options.id));
    el.querySelector('[aria-label="Minimize"]').addEventListener("click", (event) => {
      event.stopPropagation();
      minimize(options.id);
    });
    el.querySelector('[aria-label="Maximize"]').addEventListener("click", (event) => {
      event.stopPropagation();
      toggleMax(state);
    });
    el.querySelector('[aria-label="Close"]').addEventListener("click", (event) => {
      event.stopPropagation();
      closeWindow(options.id);
    });
    bindDrag(state);
    bindResize(state);
    options.build(el.querySelector(".window-content"), state);
    windows.set(options.id, state);
    windowsRoot.append(el);
    placeWindow(el, options.width, options.height);
    focusWindow(options.id);
    if (options.onMount) options.onMount(state);
    return state;
  }

  function openOrFocus(id, factory) {
    closeTransient();
    if (windows.has(id)) {
      const state = windows.get(id);
      state.minimized = false;
      state.el.classList.remove("minimized");
      focusWindow(id);
      return;
    }
    factory();
  }

  function updateZoomLabel(state) {
    const img = state.img;
    if (!img || !img.naturalWidth) return;
    const pct = Math.max(1, Math.round((img.clientWidth / img.naturalWidth) * 100));
    state.zoomEl.textContent = pct + "%";
    state.dimEl.textContent = img.naturalWidth + "×" + img.naturalHeight;
    state.content.querySelectorAll("[data-zoom]").forEach((button) => {
      const mode = button.dataset.zoom;
      const on =
        (mode === "fit" && state.zoomMode === "fit") ||
        (mode === "actual" && state.zoomMode === "actual");
      button.classList.toggle("active", on);
    });
  }

  function setManual(state, width) {
    state.zoomMode = "manual";
    state.scroller.classList.remove("fit-mode");
    state.scroller.classList.add("zoom-mode");
    state.img.classList.remove("fit");
    state.img.classList.add("zoomed");
    state.img.style.width = Math.round(width) + "px";
    requestAnimationFrame(() => updateZoomLabel(state));
  }

  function setFit(state) {
    state.zoomMode = "fit";
    state.scroller.classList.add("fit-mode");
    state.scroller.classList.remove("zoom-mode");
    state.img.classList.add("fit");
    state.img.classList.remove("zoomed");
    state.img.style.width = "";
    requestAnimationFrame(() => fitWindowToImage(state));
  }

  function fitWindowToImage(state, preferredContentWidth) {
    const img = state.img;
    if (!img || !img.naturalWidth || !state.scroller || !state.el.isConnected) return;
    if (state.maximized || state.zoomMode !== "fit" || state.fitting || state.resizing) return;

    const desk = desktop.getBoundingClientRect();
    const extraW = state.el.offsetWidth - state.scroller.clientWidth;
    const extraH = state.el.offsetHeight - state.scroller.clientHeight;
    const margin = 28;
    const maxW = Math.max(240, desk.width - margin - extraW);
    const maxH = Math.max(160, desk.height - margin - extraH);
    const aspect = img.naturalHeight / img.naturalWidth;
    let contentW;
    let contentH;
    if (preferredContentWidth) {
      contentW = Math.max(240, Math.min(preferredContentWidth, maxW, img.naturalWidth));
      contentH = contentW * aspect;
      if (contentH > maxH) {
        contentH = maxH;
        contentW = contentH / aspect;
      }
    } else {
      const scale = Math.min(maxW / img.naturalWidth, maxH / img.naturalHeight, 1);
      contentW = img.naturalWidth * scale;
      contentH = img.naturalHeight * scale;
    }
    contentW = Math.round(contentW);
    contentH = Math.round(contentH);
    const winW = contentW + extraW;
    const winH = contentH + extraH;
    if (Math.abs(state.el.offsetWidth - winW) <= 1 && Math.abs(state.el.offsetHeight - winH) <= 1) {
      updateZoomLabel(state);
      return;
    }

    let left = parseFloat(state.el.style.left);
    let top = parseFloat(state.el.style.top);
    if (!state.hugged || Number.isNaN(left) || Number.isNaN(top)) {
      left = (desk.width - winW) / 2;
      top = (desk.height - winH) / 2;
    }
    left = Math.max(8, Math.min(left, Math.max(8, desk.width - winW - 8)));
    top = Math.max(8, Math.min(top, Math.max(8, desk.height - winH - 8)));

    state.fitting = true;
    state.hugged = true;
    state.el.style.width = winW + "px";
    state.el.style.height = winH + "px";
    state.el.style.left = Math.round(left) + "px";
    state.el.style.top = Math.round(top) + "px";
    state.fitting = false;
    updateZoomLabel(state);
  }

  function setActual(state) {
    if (!state.img.naturalWidth) return;
    setManual(state, state.img.naturalWidth);
    state.zoomMode = "actual";
  }

  function zoomBy(state, factor) {
    if (!state.img || !state.img.naturalWidth) return;
    const next = Math.max(160, Math.min(state.img.naturalWidth * 4, state.img.clientWidth * factor));
    setManual(state, next);
  }

  function settleZoom(state) {
    const img = state.img;
    if (!img || !img.naturalWidth || !state.scroller) {
      state.el.style.visibility = "";
      return;
    }
    state.zoomPicked = true;
    if (state.zoomMode === "fit") fitWindowToImage(state);
    else updateZoomLabel(state);
    state.el.style.visibility = "";
  }

  function openDigest(id) {
    const digest = DIGESTS.find((item) => item.id === id);
    if (!digest) return;
    selectIcon(id);
    const desk = desktop.getBoundingClientRect();
    openOrFocus(id, () => {
      createWindow({
        id,
        title: `${digest.blurb} — ${digest.title}`,
        taskLabel: digest.title,
        taskIcon: `<img src="${digest.thumb}" alt="" draggable="false">`,
        headingIcon: `<img class="title-icon" src="${digest.thumb}" alt="" draggable="false">`,
        width: Math.round(Math.min(1100, Math.max(480, desk.width * 0.66))),
        height: Math.round(Math.min(760, Math.max(380, desk.height * 0.72))),
        build(content, state) {
          state.content = content;
          content.innerHTML = `
            <div class="viewer-toolbar">
              <button type="button" data-zoom="out">Мельче</button>
              <button type="button" data-zoom="in">Крупнее</button>
              <button type="button" data-zoom="fit">По ширине</button>
              <button type="button" data-zoom="actual">100%</button>
            </div>
            <div class="viewer-scroll fit-mode">
              <img class="fit" alt="${escapeHtml(digest.blurb + ", " + digest.title + ", " + digest.period)}" draggable="false">
            </div>
            <div class="status-bar">
              <p class="status-bar-field grow">${escapeHtml(digest.period)}</p>
              <p class="status-bar-field dims"></p>
              <p class="status-bar-field zoom">…</p>
            </div>`;
          state.img = content.querySelector("img");
          state.scroller = content.querySelector(".viewer-scroll");
          state.zoomEl = content.querySelector(".zoom");
          state.dimEl = content.querySelector(".dims");
          content.querySelector(".viewer-toolbar").addEventListener("click", (event) => {
            const button = event.target.closest("[data-zoom]");
            if (!button) return;
            if (button.dataset.zoom === "in") zoomBy(state, 1.25);
            else if (button.dataset.zoom === "out") zoomBy(state, 0.8);
            else if (button.dataset.zoom === "fit") setFit(state);
            else setActual(state);
          });
          state.img.addEventListener("load", () => {
            if (state.el.isConnected) settleZoom(state);
          });
          state.img.addEventListener("error", () => {
            state.dimEl.textContent = "Не удалось открыть файл";
            state.el.style.visibility = "";
          });
          state.img.src = digest.file;
        },
        onMount(state) {
          state.el.style.visibility = "hidden";
          state.ro = new ResizeObserver(() => {
            if (state.fitting || state.zoomMode !== "fit") return;
            updateZoomLabel(state);
          });
          state.ro.observe(state.scroller);
          if (state.img.complete && state.img.naturalWidth) settleZoom(state);
        },
      });
    });
  }

  function openRecycle() {
    selectIcon("recycle");
    openOrFocus("recycle", () => {
      createWindow({
        id: "recycle",
        title: "Корзина",
        taskLabel: "Корзина",
        taskIcon: recycleSvg("title-icon"),
        headingIcon: recycleSvg("title-icon"),
        width: 380,
        height: 280,
        build(content) {
          content.innerHTML = `
            <div class="dialog-pad"><div class="bin-empty">${recycleSvg("")}<p>Корзина пуста</p></div></div>
            <div class="status-bar"><p class="status-bar-field">0 объектов</p></div>`;
        },
      });
    });
  }

  function openHelp() {
    openOrFocus("help", () => {
      createWindow({
        id: "help",
        title: "Справка",
        taskLabel: "Справка",
        taskIcon: "",
        width: 440,
        height: 280,
        build(content) {
          content.innerHTML = `
            <div class="dialog-pad">
              <div>
                <p>Щёлкните значок дайджеста на рабочем столе — он откроется в окне.</p>
                <p>Окно можно перетащить за синюю полосу и растянуть за край. «Крупнее» и «Мельче» меняют масштаб, если текст мелкий.</p>
                <p>Меню «Пуск» открывает любой дайджест списком.</p>
              </div>
              <div class="dialog-buttons"><button type="button" class="js-ok">OK</button></div>
            </div>`;
          content.querySelector(".js-ok").addEventListener("click", () => closeWindow("help"));
        },
      });
    });
  }

  function openProps() {
    openOrFocus("props", () => {
      createWindow({
        id: "props",
        title: "Свойства: Экран",
        taskLabel: "Свойства: Экран",
        taskIcon: "",
        width: 460,
        height: 250,
        build(content) {
          content.innerHTML = `
            <div class="dialog-pad">
              <div class="props">
                <img src="assets/bliss.jpg" alt="">
                <div>
                  <p><b>Фоновый рисунок:</b> Безмятежность</p>
                  <p>Тема: Windows XP</p>
                </div>
              </div>
              <div class="dialog-buttons"><button type="button" class="js-ok">OK</button></div>
            </div>`;
          content.querySelector(".js-ok").addEventListener("click", () => closeWindow("props"));
        },
      });
    });
  }

  function openPower() {
    openOrFocus("power", () => {
      createWindow({
        id: "power",
        title: "Выключить компьютер",
        taskLabel: "Выключить компьютер",
        taskIcon: "",
        width: 520,
        height: 250,
        build(content) {
          content.innerHTML = `
            <div class="dialog-pad">
              <div class="power-grid">
                <button type="button" data-power="sleep">
                  <svg viewBox="0 0 32 32" aria-hidden="true"><path fill="#f0c14a" d="M20 4a11 11 0 1 0 8 18 9 9 0 1 1-8-18z"/></svg>
                  Ждущий режим
                </button>
                <button type="button" data-power="off">
                  <svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="10" fill="none" stroke="#d23b2e" stroke-width="3"/><path d="M16 6v8" stroke="#d23b2e" stroke-width="3"/></svg>
                  Выключение
                </button>
                <button type="button" data-power="restart">
                  <svg viewBox="0 0 32 32" aria-hidden="true"><path fill="#3c9a32" d="M16 6a10 10 0 1 0 9.2 6h-3.1A7 7 0 1 1 16 9V6z"/><path fill="#3c9a32" d="M18 3h8v8l-3-3"/></svg>
                  Перезагрузка
                </button>
              </div>
              <div class="dialog-buttons"><button type="button" data-power="cancel">Отмена</button></div>
            </div>`;
          content.addEventListener("click", (event) => {
            const button = event.target.closest("[data-power]");
            if (!button) return;
            const action = button.dataset.power;
            if (action === "cancel") closeWindow("power");
            else if (action === "sleep") {
              closeWindow("power");
              showDesktop();
            }
            else if (action === "restart") location.reload();
            else if (action === "off") {
              closeWindow("power");
              shutDown();
            }
          });
        },
      });
    });
  }

  function showDesktop() {
    closeTransient();
    const list = [...windows.values()];
    if (!list.length) return;
    if (list.some((item) => !item.minimized)) {
      list.forEach((item) => {
        if (!item.minimized) minimize(item.id);
      });
      return;
    }
    list.forEach((item) => {
      item.minimized = false;
      item.el.classList.remove("minimized");
    });
    focusWindow(list[list.length - 1].id);
  }

  function showShutdown(title, text, auto) {
    clearTimeout(shutdownTimer);
    shutdownTitle.textContent = title;
    shutdownText.textContent = text;
    shutdownBack.hidden = auto;
    shutdown.hidden = false;
    if (auto) shutdownTimer = setTimeout(() => hideShutdown(), 800);
  }

  function hideShutdown() {
    clearTimeout(shutdownTimer);
    shutdown.hidden = true;
    shutdownBack.hidden = false;
  }

  function shutDown() {
    closeTransient();
    showShutdown("Завершение работы", "Компьютер выключается.", false);
  }

  function logOff() {
    closeTransient();
    [...windows.keys()].forEach(closeWindow);
    clearSelection();
    showShutdown("Выход из системы", "Завершение сеанса…", true);
  }

  function openContext(x, y, id) {
    startMenu.hidden = true;
    startButton.classList.remove("pressed");
    startButton.setAttribute("aria-expanded", "false");
    contextMenu.innerHTML = "";
    const addButton = (label, run) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = label;
      button.addEventListener("click", () => {
        contextMenu.hidden = true;
        run();
      });
      contextMenu.append(button);
    };
    const addSep = () => {
      const sep = document.createElement("div");
      sep.className = "menu-sep";
      contextMenu.append(sep);
    };
    if (id) {
      addButton("Открыть", () => (id === "recycle" ? openRecycle() : openDigest(id)));
      addSep();
    }
    addButton("Обновить", () => renderIcons());
    addSep();
    addButton("Свойства", () => openProps());
    contextMenu.hidden = false;
    const rect = contextMenu.getBoundingClientRect();
    const maxX = window.innerWidth - rect.width - 4;
    const maxY = window.innerHeight - rect.height - 8;
    contextMenu.style.left = Math.max(2, Math.min(x, maxX)) + "px";
    contextMenu.style.top = Math.max(2, Math.min(y, maxY)) + "px";
  }

  function onStartAction(action, id) {
    if (id) openDigest(id);
    else if (action === "logoff") logOff();
    else if (action === "shutdown") openPower();
    else if (action === "help") openHelp();
    else if (action === "recycle") openRecycle();
    else if (action === "props") openProps();
    else if (action === "show-desktop") showDesktop();
  }

  document.getElementById("recycle-art").innerHTML = recycleSvg("");
  renderIcons();
  renderStart();
  tickClock();
  setInterval(tickClock, 1000);

  document.getElementById("recycle").addEventListener("click", () => openRecycle());
  document.getElementById("show-desktop").addEventListener("click", () => showDesktop());
  shutdownBack.addEventListener("click", hideShutdown);

  startButton.addEventListener("click", () => {
    const wasHidden = startMenu.hidden;
    closeTransient();
    if (wasHidden) {
      startMenu.hidden = false;
      startButton.classList.add("pressed");
      startButton.setAttribute("aria-expanded", "true");
    }
  });

  startMenu.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    onStartAction(button.dataset.action, button.dataset.id);
  });

  desktop.addEventListener("pointerdown", (event) => {
    if (event.target.closest(".digest-window") || event.target.closest(".desktop-icon")) return;
    clearSelection();
  });

  desktop.addEventListener("contextmenu", (event) => {
    if (event.target.closest(".digest-window")) return;
    event.preventDefault();
    const icon = event.target.closest(".desktop-icon");
    openContext(event.clientX, event.clientY, icon ? icon.dataset.id : null);
  });

  document.getElementById("taskbar").addEventListener("contextmenu", (event) => event.preventDefault());
  startMenu.addEventListener("contextmenu", (event) => event.preventDefault());

  document.addEventListener("pointerdown", (event) => {
    if (!startMenu.hidden && !startMenu.contains(event.target) && !startButton.contains(event.target)) {
      startMenu.hidden = true;
      startButton.classList.remove("pressed");
      startButton.setAttribute("aria-expanded", "false");
    }
    if (!contextMenu.hidden && !contextMenu.contains(event.target)) contextMenu.hidden = true;
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      if (!shutdown.hidden) {
        hideShutdown();
        return;
      }
      if (!contextMenu.hidden) {
        contextMenu.hidden = true;
        return;
      }
      if (!startMenu.hidden) {
        closeTransient();
        return;
      }
      if (activeId) closeWindow(activeId);
      return;
    }
    const state = windows.get(activeId);
    if (!state || !state.img || state.minimized) return;
    if (event.key === "+" || event.key === "=") {
      event.preventDefault();
      zoomBy(state, 1.25);
    } else if (event.key === "-" || event.key === "_") {
      event.preventDefault();
      zoomBy(state, 0.8);
    } else if (event.key === "0" && !event.metaKey && !event.ctrlKey) {
      event.preventDefault();
      setFit(state);
    }
  });

  window.addEventListener("resize", () => {
    const desk = desktop.getBoundingClientRect();
    windows.forEach((state) => {
      if (state.maximized || state.minimized) return;
      let x = parseFloat(state.el.style.left) || 0;
      let y = parseFloat(state.el.style.top) || 0;
      let w = parseFloat(state.el.style.width) || state.el.offsetWidth;
      let h = parseFloat(state.el.style.height) || state.el.offsetHeight;
      w = Math.min(w, Math.max(160, desk.width - 16));
      h = Math.min(h, Math.max(120, desk.height - 16));
      x = Math.min(Math.max(0, x), Math.max(0, desk.width - 80));
      y = Math.min(Math.max(0, y), Math.max(0, desk.height - 36));
      state.el.style.width = w + "px";
      state.el.style.height = h + "px";
      state.el.style.left = x + "px";
      state.el.style.top = y + "px";
    });
  });
})();
