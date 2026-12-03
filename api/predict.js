// Vercel serverless function (Node runtime, zero dependencies).
// Receives the raw image bytes from the browser, forwards them to the
// Ultralytics prediction endpoint as multipart/form-data, and returns
// normalized detections. The API key never leaves the server.

const DEFAULTS = {
  conf: 0.25,
  iou: 0.5,
  imgsz: 640,
};

function pickNumber(value, fallback) {
  if (value === undefined || value === null || value === "") return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function extFromType(type) {
  if (!type) return "jpg";
  if (type.includes("png")) return "png";
  if (type.includes("webp")) return "webp";
  if (type.includes("bmp")) return "bmp";
  return "jpg";
}

function buildMultipart(fileBuffer, filename, contentType, fields) {
  const boundary =
    "----WebKitFormBoundary" + Math.random().toString(16).slice(2) + Date.now().toString(16);
  const chunks = [];

  for (const [key, val] of Object.entries(fields)) {
    chunks.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${key}"\r\n\r\n${val}\r\n`
      )
    );
  }

  chunks.push(
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\n` +
        `Content-Type: ${contentType}\r\n\r\n`
    )
  );
  chunks.push(fileBuffer);
  chunks.push(Buffer.from(`\r\n--${boundary}--\r\n`));

  return {
    body: Buffer.concat(chunks),
    contentType: `multipart/form-data; boundary=${boundary}`,
  };
}

async function readBody(req) {
  const parts = [];
  for await (const chunk of req) {
    parts.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(parts);
}

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.statusCode = 405;
    res.setHeader("Allow", "POST");
    return res.end(JSON.stringify({ error: "Method not allowed." }));
  }

  const endpoint = process.env.ULTRALYTICS_ENDPOINT_URL;
  const apiKey = process.env.ULTRALYTICS_API_KEY;

  if (!endpoint || !apiKey) {
    res.statusCode = 500;
    return res.end(
      JSON.stringify({
        error:
          "Server is missing ULTRALYTICS_ENDPOINT_URL or ULTRALYTICS_API_KEY. Set them in your Vercel project settings.",
      })
    );
  }

  let fileBuffer;
  try {
    fileBuffer = await readBody(req);
  } catch (err) {
    res.statusCode = 400;
    return res.end(JSON.stringify({ error: "Could not read request body.", detail: String(err) }));
  }

  if (!fileBuffer || fileBuffer.length === 0) {
    res.statusCode = 400;
    return res.end(JSON.stringify({ error: "No image data received." }));
  }

  const q = req.query || {};
  const fields = {
    conf: String(pickNumber(q.conf, process.env.ULTRALYTICS_CONF ?? DEFAULTS.conf)),
    iou: String(pickNumber(q.iou, process.env.ULTRALYTICS_IOU ?? DEFAULTS.iou)),
    imgsz: String(pickNumber(q.imgsz, process.env.ULTRALYTICS_IMGSZ ?? DEFAULTS.imgsz)),
  };

  const contentType = req.headers["content-type"] || "image/jpeg";
  const filename = "image." + extFromType(contentType);
  const { body, contentType: multipartType } = buildMultipart(
    fileBuffer,
    filename,
    contentType,
    fields
  );

  let upstream;
  try {
    upstream = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": multipartType,
      },
      body,
    });
  } catch (err) {
    res.statusCode = 502;
    return res.end(
      JSON.stringify({ error: "Failed to reach the inference endpoint.", detail: String(err) })
    );
  }

  const text = await upstream.text();
  let data;
  try {
    data = text ? JSON.parse(text) : undefined;
  } catch {
    data = undefined;
  }

  if (!upstream.ok) {
    const message =
      (data && typeof data === "object" && data.error) ||
      `Inference endpoint returned ${upstream.status}.`;
    res.statusCode = upstream.status;
    return res.end(
      JSON.stringify({ error: message, status: upstream.status, detail: text.slice(0, 500) })
    );
  }

  if (!data || !Array.isArray(data.images) || !data.images.length) {
    res.statusCode = 502;
    return res.end(
      JSON.stringify({
        error: "Unexpected response from inference endpoint.",
        detail: text.slice(0, 500),
      })
    );
  }

  const result = data.images[0];
  const shape = Array.isArray(result.shape) ? result.shape : [0, 0];
  const height = shape[0] || 0;
  const width = shape[1] || 0;

  const detections = (result.results || []).map((d) => {
    const box = d.box || { x1: 0, y1: 0, x2: 0, y2: 0 };
    return {
      class: d.class,
      name: d.name,
      confidence: d.confidence,
      box,
      nx1: width ? box.x1 / width : 0,
      ny1: height ? box.y1 / height : 0,
      nx2: width ? box.x2 / width : 0,
      ny2: height ? box.y2 / height : 0,
    };
  });

  res.statusCode = 200;
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify({ width, height, detections }));
};