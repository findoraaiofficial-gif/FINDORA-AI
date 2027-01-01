
exports.handler = async function (event) {
  if (event.httpMethod !== "POST") {
    return {
      statusCode: 405,
      body: JSON.stringify({ error: "POST method required" })
    };
  }

  try {
    const { prompt } = JSON.parse(event.body || "{}");

    if (!prompt || typeof prompt !== "string") {
      return {
        statusCode: 400,
        body: JSON.stringify({ error: "Image prompt is required" })
      };
    }

    const apiKey = process.env.FINDORA_AI;

    if (!apiKey) {
      return {
        statusCode: 500,
        body: JSON.stringify({ error: "API key is missing" })
      };
    }

    const response = await fetch(
      "https://aihorde.net/api/v2/generate/async",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: apiKey,
          "Client-Agent": "FINDORA-AI:1.0:contact"
        },
        body: JSON.stringify({
          prompt: prompt,
          params: {
            n: 1,
            width: 512,
            height: 512,
            steps: 20
          },
          nsfw: false,
          censor_nsfw: true
        })
      }
    );

    const data = await response.json();

    return {
      statusCode: response.status,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data)
    };

  } catch (error) {
    return {
      statusCode: 500,
      body: JSON.stringify({ error: "Image generation request failed" })
    };
  }
};
