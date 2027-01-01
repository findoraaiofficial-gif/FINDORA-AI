exports.handler = async function (event) {
  const headers = {
    "Content-Type": "application/json",
    "Cache-Control": "no-store"
  };

  const reply = (statusCode, data) => ({
    statusCode,
    headers,
    body: JSON.stringify(data)
  });

  if (event.httpMethod !== "POST") {
    return reply(405, { error: "POST method required" });
  }

  let body;

  try {
    body = JSON.parse(event.body || "{}");
  } catch {
    return reply(400, { error: "Invalid JSON request" });
  }

  const id = body.id;

  if (
    typeof id !== "string" ||
    id.length < 1 ||
    id.length > 128 ||
    !/^[a-zA-Z0-9_-]+$/.test(id)
  ) {
    return reply(400, { error: "Invalid image job ID" });
  }

  try {
    const checkController = new AbortController();
    const checkTimeout = setTimeout(
      () => checkController.abort(),
      15000
    );

    let checkResponse;

    try {
      checkResponse = await fetch(
        `https://aihorde.net/api/v2/generate/check/${encodeURIComponent(id)}`,
        {
          method: "GET",
          headers: { Accept: "application/json" },
          signal: checkController.signal
        }
      );
    } finally {
      clearTimeout(checkTimeout);
    }

    if (!checkResponse.ok) {
      return reply(502, {
        error: "Image status provider error"
      });
    }

    const check = await checkResponse.json();

    if (check.faulted) {
      return reply(500, {
        error: "Image generation failed"
      });
    }

    if (!check.done) {
      return reply(200, {
        done: false,
        waiting: Number(check.waiting) || 0,
        processing: Number(check.processing) || 0
      });
    }

    const resultController = new AbortController();
    const resultTimeout = setTimeout(
      () => resultController.abort(),
      15000
    );

    let resultResponse;

    try {
      resultResponse = await fetch(
        `https://aihorde.net/api/v2/generate/status/${encodeURIComponent(id)}`,
        {
          method: "GET",
          headers: { Accept: "application/json" },
          signal: resultController.signal
        }
      );
    } finally {
      clearTimeout(resultTimeout);
    }

    if (!resultResponse.ok) {
      return reply(502, {
        error: "Image result provider error"
      });
    }

    const result = await resultResponse.json();
    const image = result.generations?.[0]?.img;

    if (typeof image !== "string" || !image.trim()) {
      return reply(500, {
        error: "Image result unavailable"
      });
    }

    return reply(200, {
      done: true,
      image: image
    });

  } catch (error) {
    console.error("FINDORA image status error:", error);

    return reply(502, {
      error: "Could not check image status. Please try again."
    });
  }
};