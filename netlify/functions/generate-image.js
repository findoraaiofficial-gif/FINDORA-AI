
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

  const prompt = body.prompt;

  if (typeof prompt !== "string") {
    return reply(400, { error: "Image prompt is required" });
  }

  const cleanPrompt = prompt.trim();

  if (cleanPrompt.length < 3 || cleanPrompt.length > 1000) {
    return reply(400, {
      error: "Prompt must be between 3 and 1000 characters"
    });
  }

  const apiKey = process.env.FINDORA_AI;

  if (!apiKey) {
    console.error("FINDORA_AI environment variable is missing");

    return reply(503, {
      error: "Image generation is temporarily unavailable"
    });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);

  try {
    const response = await fetch(
      "https://aihorde.net/api/v2/generate/async",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Accept": "application/json",
          "apikey": apiKey,
          "Client-Agent": "FINDORA-AI:1.0:contact"
        },
        body: JSON.stringify({
          prompt: cleanPrompt,
          params: {
            n: 1,
            width: 512,
            height: 512,
            steps: 20
          },
          nsfw: false,
          censor_nsfw: true
        }),
        signal: controller.signal
      }
    );

    if (!response.ok) {
      console.error("AI Horde request failed:", response.status);

      return reply(502, {
        error: "Image provider is unavailable. Please try again."
      });
    }

    const data = await response.json();

    if (
      typeof data.id !== "string" ||
      !data.id.trim()
    ) {
      return reply(502, {
        error: "Image provider returned an invalid job ID"
      });
    }

    return reply(200, {
      id: data.id,
      message: "Image generation started"
    });

  } catch (error) {
    console.error("FINDORA image generation error:", error);

    return reply(502, {
      error: "Image generation request failed. Please try again."
    });

  } finally {
    clearTimeout(timeout);
  }
};
