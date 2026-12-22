// Serves a work's picture from the Art Institute of Chicago. The museum's own host answers a picture
// embedded in another site with a bot check that an <img> cannot pass. Its guidelines welcome requests
// from applications, prefer the first of these widths, and ask that the answers are cached.
const IMAGE_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const WIDTHS = [843, 600, 400, 200]; // the museum refuses to enlarge a picture past its own width
const YEAR = 31536000;

export async function GET(request) {
  const id = new URL(request.url, "http://localhost").searchParams.get("image") ?? "";
  if (!IMAGE_ID.test(id)) return refuse(400);

  let answer;
  try {
    const signal = AbortSignal.timeout(9000);
    for (const width of WIDTHS) {
      answer = await fetch(`https://www.artic.edu/iiif/2/${id}/full/${width},/0/default.jpg`, {
        headers: { "AIC-User-Agent": "artwork-viewer" },
        signal,
      });
      if (answer.status !== 403) break;
    }
  } catch {
    return refuse(502);
  }
  if (!answer.ok || !answer.headers.get("content-type")?.startsWith("image/")) return refuse(502);
  return new Response(answer.body, {
    headers: {
      "Content-Type": "image/jpeg",
      "Cache-Control": `public, max-age=${YEAR}, s-maxage=${YEAR}, immutable`,
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function refuse(status) {
  return new Response(null, { status, headers: { "Cache-Control": "no-store" } });
}
