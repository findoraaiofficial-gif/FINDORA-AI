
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

  const prompt = input.prompt;

  if (
    typeof prompt !== "string" ||
    prompt.trim().length < 3 ||
    prompt.trim().length > 1000
  ) {
    return reply(400, {
      error: "Prompt must contain 3 to 1000 characters"
    });
  }

  const duration = Number(input.duration || 1);

  if (!Number.isInteger(duration) || duration < 1 || duration > 10) {
    return reply(400, {
      error: "Duration must be between 1 and 10 seconds"
    });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);

  try {
    const response = await fetch(
      "https://api.magichour.ai/v1/text-to-video",
      {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          "Accept": "application/json",
          "Idempotency-Key": crypto.randomUUID()
        },
        body: JSON.stringify({
          end_seconds: duration,
          aspect_ratio: "16:9",
          model: "ltx-2.5",
          resolution: "480p",
          audio: false,
          style: {
            prompt: prompt.trim()
          }
        }),
        signal: controller.signal
      }
    );

    const data = await response.json();

    if (!response.ok) {
      return reply(response.status, {
        error: data.message || "Video generation request failed"
      });
    }

    if (!data.id) {
      return reply(502, {
        error: "Video provider did not return a project ID"
      });
    }

    return reply(200, {
      success: true,
      message: "Video generation started",
      id: data.id,
      credits_charged: data.credits_charged ?? null
    });

  } catch (error) {
    return reply(
      error.name === "AbortError" ? 504 : 502,
      {
        error: error.name === "AbortError"
          ? "Video API request timed out"
          : "Unable to connect to video provider"
      }
    );
  } finally {
    clearTimeout(timeout);
  }
};
