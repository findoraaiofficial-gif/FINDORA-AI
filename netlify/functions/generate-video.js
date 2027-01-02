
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
    return reply(500, { error: "Video API key is not configured" });
  }

  let input;

  try {
    input = JSON.parse(event.body || "{}");
  } catch {
    return reply(400, { error: "Invalid JSON body" });
  }

  const prompt = input.prompt;
  const duration = Number(input.duration || 5);
  const action = input.action || "estimate";

  if (
    typeof prompt !== "string" ||
    prompt.trim().length < 3 ||
    prompt.trim().length > 1000
  ) {
    return reply(400, {
      error: "Prompt must contain 3 to 1000 characters"
    });
  }

  if (
    !Number.isInteger(duration) ||
    duration < 1 ||
    duration > 10
  ) {
    return reply(400, {
      error: "Duration must be between 1 and 10 seconds"
    });
  }

  if (!["estimate", "generate"].includes(action)) {
    return reply(400, { error: "Invalid action" });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25000);

  try {
    const accountResponse = await fetch(
      "https://api.magichour.ai/v1/account",
      {
        headers: {
          "Authorization": `Bearer ${apiKey}`,
          "Accept": "application/json"
        },
        signal: controller.signal
      }
    );

    const account = await accountResponse.json();

    if (!accountResponse.ok) {
      return reply(accountResponse.status, {
        error: "Unable to check Magic Hour account"
      });
    }

    const balance = Number(account.credits);

    if (!Number.isFinite(balance)) {
      return reply(502, {
        error: "Could not read account credit balance"
      });
    }

    const estimateUrl = new URL(
      "https://api.magichour.ai/v1/estimate/video"
    );

    estimateUrl.searchParams.set("tool", "text-to-video");
    estimateUrl.searchParams.set("model", "ltx-2.5");
    estimateUrl.searchParams.set("resolution", "480p");
    estimateUrl.searchParams.set("end_seconds", String(duration));
    estimateUrl.searchParams.set("audio", "false");

    const estimateResponse = await fetch(estimateUrl, {
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Accept": "application/json"
      },
      signal: controller.signal
    });

    const estimateData = await estimateResponse.json();

    if (!estimateResponse.ok) {
      return reply(estimateResponse.status, {
        error: "Unable to estimate video credits"
      });
    }

    const estimatedCredits = Number(
      estimateData.estimated_credits
    );

    if (
      !Number.isFinite(estimatedCredits) ||
      estimatedCredits <= 0
    ) {
      return reply(502, {
        error: "Invalid credit estimate received"
      });
    }

    if (action === "estimate") {
      return reply(200, {
        success: true,
        action: "estimate",
        estimated_credits: estimatedCredits,
        available_credits: balance,
        duration: duration,
        generation_started: false
      });
    }

    const maxCredits = Number(
      process.env.MAX_VIDEO_CREDITS_PER_JOB || 0
    );

    if (
      !Number.isFinite(maxCredits) ||
      maxCredits <= 0
    ) {
      return reply(403, {
        error: "Video generation is disabled until its credit limit is configured"
      });
    }

    if (estimatedCredits > maxCredits) {
      return reply(403, {
        error: "Estimated cost exceeds the allowed video limit"
      });
    }

    if (balance < estimatedCredits) {
      return reply(402, {
        error: "Insufficient Magic Hour credits",
        estimated_credits: estimatedCredits,
        available_credits: balance
      });
    }

    if (
      input.confirm_cost !== true ||
      Number(input.confirmed_estimated_credits) !== estimatedCredits
    ) {
      return reply(400, {
        error: "Explicit cost confirmation is required",
        estimated_credits: estimatedCredits
      });
    }

    const generateResponse = await fetch(
      "https://api.magichour.ai/v1/text-to-video",
      {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          "Accept": "application/json"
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

    const result = await generateResponse.json();

    if (!generateResponse.ok) {
      return reply(generateResponse.status, {
        error: result.message || "Video generation request failed"
      });
    }

    if (!result.id) {
      return reply(502, {
        error: "Video provider did not return a project ID"
      });
    }

    return reply(200, {
      success: true,
      action: "generate",
      message: "Video generation started",
      id: result.id,
      estimated_credits: estimatedCredits,
      credits_charged: result.credits_charged ?? null
    });

  } catch (error) {
    return reply(
      error.name === "AbortError" ? 504 : 502,
      {
        error: error.name === "AbortError"
          ? "Request timed out. Check the original project before retrying."
          : "Unable to connect to Magic Hour"
      }
    );
  } finally {
    clearTimeout(timeout);
  }
};
