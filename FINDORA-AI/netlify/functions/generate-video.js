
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
    return reply(503, {
      error: "Video service is not configured"
    });
  }

  let input;

  try {
    input = JSON.parse(event.body || "{}");
  } catch {
    return reply(400, { error: "Invalid JSON body" });
  }

  const prompt =
    typeof input.prompt === "string"
      ? input.prompt.trim()
      : "";

  if (prompt.length < 3 || prompt.length > 1000) {
    return reply(400, {
      error: "Prompt must contain 3 to 1000 characters"
    });
  }

  const duration = Number(input.duration || 5);

  if (
    !Number.isInteger(duration) ||
    duration < 1 ||
    duration > 10
  ) {
    return reply(400, {
      error: "Duration must be between 1 and 10 seconds"
    });
  }

  const model = "ltx-2.5";
  const resolution = "480p";
  const audio = false;

  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    25000
  );

  try {
    const estimateUrl = new URL(
      "https://api.magichour.ai/v1/estimate/video"
    );

    estimateUrl.searchParams.set(
      "tool",
      "text-to-video"
    );
    estimateUrl.searchParams.set(
      "end_seconds",
      String(duration)
    );
    estimateUrl.searchParams.set("model", model);
    estimateUrl.searchParams.set(
      "resolution",
      resolution
    );
    estimateUrl.searchParams.set(
      "audio",
      String(audio)
    );

    const estimateResponse = await fetch(
      estimateUrl.toString(),
      {
        method: "GET",
        headers: {
          "Authorization": `Bearer ${apiKey}`,
          "Accept": "application/json"
        },
        signal: controller.signal
      }
    );

    const estimateData =
      await estimateResponse.json().catch(() => ({}));

    if (
      !estimateResponse.ok ||
      !Number.isFinite(
        Number(estimateData.estimated_credits)
      )
    ) {
      return reply(502, {
        error:
          estimateData.message ||
          "Could not obtain a reliable video cost estimate"
      });
    }

    const estimatedCredits =
      Number(estimateData.estimated_credits);

    if (input.action === "estimate") {
      return reply(200, {
        success: true,
        action: "estimate",
        estimated_credits: estimatedCredits,
        model,
        resolution,
        duration,
        audio
      });
    }

    if (input.action !== "generate") {
      return reply(400, {
        error: "action must be estimate or generate"
      });
    }

    const maxCredits = Number(
      process.env.MAX_VIDEO_CREDITS_PER_JOB || 0
    );

    if (
      !Number.isInteger(maxCredits) ||
      maxCredits <= 0
    ) {
      return reply(503, {
        error:
          "Video generation is disabled. " +
          "Configure MAX_VIDEO_CREDITS_PER_JOB first."
      });
    }

    if (estimatedCredits > maxCredits) {
      return reply(402, {
        error: "Video exceeds the configured credit limit",
        estimated_credits: estimatedCredits,
        maximum_credits: maxCredits
      });
    }

    if (
      input.confirm_cost !== true ||
      Number(input.confirmed_estimated_credits) !==
        estimatedCredits
    ) {
      return reply(409, {
        error: "Explicit cost confirmation is required",
        estimated_credits: estimatedCredits
      });
    }

    const idempotencyKey =
      typeof input.idempotency_key === "string"
        ? input.idempotency_key.trim()
        : "";

    if (
      !/^[A-Za-z0-9._:-]{16,128}$/.test(
        idempotencyKey
      )
    ) {
      return reply(400, {
        error:
          "A unique idempotency_key is required"
      });
    }

    const response = await fetch(
      "https://api.magichour.ai/v1/text-to-video",
      {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          "Accept": "application/json",
          "Idempotency-Key": idempotencyKey
        },
        body: JSON.stringify({
          end_seconds: duration,
          aspect_ratio: "16:9",
          model,
          resolution,
          audio,
          style: {
            prompt
          }
        }),
        signal: controller.signal
      }
    );

    const data =
      await response.json().catch(() => ({}));

    if (!response.ok) {
      return reply(response.status, {
        error:
          data.message ||
          data.error ||
          "Video generation request failed"
      });
    }

    if (!data.id) {
      return reply(502, {
        error:
          "Provider did not return a project ID. " +
          "Check provider history before retrying."
      });
    }

    return reply(200, {
      success: true,
      action: "generate",
      message: "Video generation queued",
      id: data.id,
      estimated_credits: estimatedCredits,
      credits_charged:
        data.credits_charged ?? null,
      status: data.status || "queued"
    });

  } catch (error) {
    return reply(
      error.name === "AbortError" ? 504 : 502,
      {
        error:
          error.name === "AbortError"
            ? "Video API request timed out"
            : "Unable to connect to video provider"
      }
    );
  } finally {
    clearTimeout(timeout);
  }
};
