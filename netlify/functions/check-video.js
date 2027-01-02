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

  const apiKey = process.env.MAGIC_HOUR_API_KEY;

  if (!apiKey) {
    return reply(500, {
      error: "Video API key is not configured"
    });
  }

  let input;

  try {
    input = JSON.parse(event.body || "{}");
  } catch {
    return reply(400, { error: "Invalid JSON body" });
  }

  const id = input.id;

  if (
    typeof id !== "string" ||
    id.length < 1 ||
    id.length > 128 ||
    !/^[a-zA-Z0-9_-]+$/.test(id)
  ) {
    return reply(400, { error: "Invalid video project ID" });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);

  try {
    const response = await fetch(
      `https://api.magichour.ai/v1/video-projects/${encodeURIComponent(id)}`,
      {
        method: "GET",
        headers: {
          "Authorization": `Bearer ${apiKey}`,
          "Accept": "application/json"
        },
        signal: controller.signal
      }
    );

    const data = await response.json();

    if (!response.ok) {
      return reply(response.status, {
        error: data.message || "Unable to check video status"
      });
    }

    return reply(200, {
      success: true,
      id: data.id,
      status: data.status,
      error: data.error || null,
      video_url: data.downloads?.[0]?.url || null,
      credits_charged: data.credits_charged ?? null
    });

  } catch (error) {
    return reply(
      error.name === "AbortError" ? 504 : 502,
      {
        error: "Unable to check video project"
      }
    );
  } finally {
    clearTimeout(timeout);
  }
};

