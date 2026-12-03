(function () {
  "use strict";

  const COLORS = [
    "#4f8cff",
    "#2fbf71",
    "#ff9f43",
    "#ff5c8a",
    "#a06bff",
    "#1fc8db",
    "#ffd93d",
    "#ff6b6b",
  ];
  const colorFor = (i) => COLORS[i % COLORS.length];

  const $ = (id) => document.getElementById(id);
  const mediaWrap = $("mediaWrap");
  const preview = $("preview");
  const video = $("video");
  const placeholder = $("placeholder");
  const overlay = $("overlay");
  const statusEl = $("status");
  const emptyNote = $("emptyNote");
  const resultList = $("resultList");
  const confInput = $("conf");
  const confVal = $("confVal");
  const fileInput = $("fileInput");
  const chooseBtn = $("chooseBtn");
  const startCamBtn = $("startCamBtn");
  const captureBtn = $("captureBtn");
  const stopCamBtn = $("stopCamBtn");

  let mode = "upload";
  let detections = [];
  let busy = false;
  let stream = null;
  let cameraOn = false;
  let objectUrl = null;

  function setStatus(kind, text) {
    statusEl.className = "status" + (kind ? " " + kind : "");
    statusEl.textContent = text || "";
  }

  function renderResults() {
    if (!detections.length) {
      resultList.hidden = true;
      resultList.innerHTML = "";
      emptyNote.hidden = false;
      return;
    }
    emptyNote.hidden = true;
    resultList.hidden = false;
    resultList.innerHTML = "";
    detections.forEach((d, i) => {
      const li = document.createElement("li");
      li.className = "result-item";
      li.innerHTML =
        '<span class="swatch" style="background:' +
        colorFor(i) +
        '"></span>' +
        '<span class="name"></span>' +
        '<span class="conf"></span>';
      li.querySelector(".name").textContent = d.name;
      li.querySelector(".conf").textContent =
        (d.confidence * 100).toFixed(1) + "% · class " + d.class;
      resultList.appendChild(li);
    });
  }

  function drawBoxes() {
    const rect = mediaWrap.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    overlay.width = Math.round(rect.width * dpr);
    overlay.height = Math.round(rect.height * dpr);
    overlay.style.width = rect.width + "px";
    overlay.style.height = rect.height + "px";
    const ctx = overlay.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, rect.width, rect.height);
    ctx.lineWidth = 2;
    ctx.font = "600 13px ui-sans-serif, system-ui, sans-serif";
    ctx.textBaseline = "top";

    detections.forEach((d, i) => {
      const x = d.nx1 * rect.width;
      const y = d.ny1 * rect.height;
      const w = (d.nx2 - d.nx1) * rect.width;
      const h = (d.ny2 - d.ny1) * rect.height;
      const color = colorFor(i);
      ctx.strokeStyle = color;
      ctx.strokeRect(x, y, w, h);

      const label = d.name + " " + (d.confidence * 100).toFixed(0) + "%";
      const textW = ctx.measureText(label).width + 10;
      const textH = 18;
      const ly = y - textH >= 0 ? y - textH : y + h;
      ctx.fillStyle = color;
      ctx.fillRect(x, ly, textW, textH);
      ctx.fillStyle = "#08111f";
      ctx.fillText(label, x + 5, ly + 3);
    });
  }

  async function runDetection(file) {
    if (busy) return;
    busy = true;
    setStatus("", "Running inference...");
    detections = [];
    renderResults();
    drawBoxes();
    try {
      const conf = confInput.value || "0.25";
      const res = await fetch("/api/predict?conf=" + encodeURIComponent(conf), {
        method: "POST",
        headers: { "Content-Type": file.type || "image/jpeg" },
        body: file,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data && data.error ? data.error : "Request failed (" + res.status + ").");
      }
      detections = data.detections || [];
      renderResults();
      drawBoxes();
      const n = detections.length;
      setStatus(
        "ok",
        n
          ? "Found " + n + " detection" + (n > 1 ? "s" : "") + "."
          : "No detections above the confidence threshold."
      );
    } catch (err) {
      setStatus("error", err && err.message ? err.message : String(err));
    } finally {
      busy = false;
    }
  }

  function showImage(file) {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = URL.createObjectURL(file);
    preview.onload = drawBoxes;
    preview.src = objectUrl;
    preview.hidden = false;
    placeholder.hidden = true;
    detections = [];
    renderResults();
  }

  function setMode(next) {
    if (next === mode) return;
    stopCamera();
    mode = next;
    detections = [];
    renderResults();
    drawBoxes();
    setStatus("", "");
    document.querySelectorAll(".tab").forEach((t) => {
      t.classList.toggle("active", t.dataset.mode === mode);
    });

    if (mode === "upload") {
      preview.hidden = !objectUrl;
      video.hidden = true;
      placeholder.hidden = !!objectUrl;
      $("uploadControls").hidden = false;
      $("webcamControls").hidden = true;
    } else {
      preview.hidden = true;
      video.hidden = true;
      placeholder.hidden = false;
      placeholder.innerHTML = "Camera is off.<br />Start the camera to begin live detection.";
      $("uploadControls").hidden = true;
      $("webcamControls").hidden = false;
      startCamBtn.hidden = false;
      captureBtn.hidden = true;
      stopCamBtn.hidden = true;
    }
    drawBoxes();
  }

  function bindStatic() {
    $("chooseBtn").addEventListener("click", () => fileInput.click());
    fileInput.addEventListener("change", (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      showImage(file);
      runDetection(file);
    });
    startCamBtn.addEventListener("click", startCamera);
    captureBtn.addEventListener("click", captureAndDetect);
    stopCamBtn.addEventListener("click", () => {
      stopCamera();
      placeholder.hidden = false;
      placeholder.innerHTML = "Camera is off.<br />Start the camera to begin live detection.";
      startCamBtn.hidden = false;
      captureBtn.hidden = true;
      stopCamBtn.hidden = true;
      drawBoxes();
    });
    confInput.addEventListener("input", () => {
      confVal.textContent = Number(confInput.value).toFixed(2);
    });
    document.querySelectorAll(".tab").forEach((t) => {
      t.addEventListener("click", () => setMode(t.dataset.mode));
    });
    window.addEventListener("resize", drawBoxes);
  }

  async function startCamera() {
    setStatus("", "");
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user" },
        audio: false,
      });
      video.srcObject = stream;
      video.hidden = false;
      placeholder.hidden = true;
      await video.play();
      cameraOn = true;
      startCamBtn.hidden = true;
      captureBtn.hidden = false;
      stopCamBtn.hidden = false;
      drawBoxes();
    } catch (err) {
      setStatus(
        "error",
        "Camera error: " + (err && err.message ? err.message : "could not access the camera.")
      );
    }
  }

  function stopCamera() {
    if (stream) {
      stream.getTracks().forEach((t) => t.stop());
      stream = null;
    }
    if (video) video.srcObject = null;
    cameraOn = false;
  }

  function captureAndDetect() {
    if (!video || !video.videoWidth) return;
    const off = document.createElement("canvas");
    off.width = video.videoWidth;
    off.height = video.videoHeight;
    const ctx = off.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, off.width, off.height);
    off.toBlob(
      (blob) => {
        if (blob) runDetection(new File([blob], "frame.jpg", { type: "image/jpeg" }));
      },
      "image/jpeg",
      0.92
    );
  }

  bindStatic();
  setStatus("", "");
  renderResults();
})();