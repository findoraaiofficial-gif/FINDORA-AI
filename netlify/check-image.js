
exports.handler = async function (event) {
  if (event.httpMethod !== "POST") {
    return {
      statusCode: 405,
      body: JSON.stringify({ error: "POST method required" })
    };
  }

  try {
    const { id } = JSON.parse(event.body || "{}");

    if (!id) {
      return {
        statusCode: 400,
        body: JSON.stringify({ error: "Image ID is required" })
      };
    }

    const checkResponse = await fetch(
      `https://aihorde.net/api/v2/generate/check/${encodeURIComponent(id)}`
    );

    const check = await checkResponse.json();

    if (!checkResponse.ok) {
      return {
        statusCode: checkResponse.status,
        body: JSON.stringify({ error: "Status check failed" })
      };
    }

    if (check.faulted) {
      return {
        statusCode: 500,
        body: JSON.stringify({ error: "Image generation failed" })
      };
    }

    if (!check.done) {
      return {
        statusCode: 200,
        body: JSON.stringify({
          done: false,
          waiting: check.waiting,
          processing: check.processing
        })
      };
    }

    const resultResponse = await fetch(
      `https://aihorde.net/api/v2/generate/status/${encodeURIComponent(id)}`
    );

    const result = await resultResponse.json();

    if (!resultResponse.ok || !result.generations?.length) {
      return {
        statusCode: 500,
        body: JSON.stringify({ error: "Image result unavailable" })
      };
    }

    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        done: true,
        image: result.generations[0].img
      })
    };

  } catch (error) {
    return {
      statusCode: 500,
      body: JSON.stringify({ error: "Image check failed" })
    };
  }
};
