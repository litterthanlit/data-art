// Serves a work's picture from the Art Institute of Chicago. The museum's own host answers a picture
// embedded in another site with a bot check that an <img> cannot pass. Its guidelines welcome requests
// from applications, prefer the first of these widths, and ask that the answers are cached.
const IMAGE_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const WIDTHS = [843, 600, 400, 200]; // the museum refuses to enlarge a picture past its own width
const LIGHT = "400"; // the one other width a page may ask for, to show something sooner
const YEAR = 31536000;

export async function GET(request) {
  const asked = new URL(request.url, "http://localhost").searchParams;
  const id = asked.get("image") ?? "";
  const most = asked.get("width");
  if (!IMAGE_ID.test(id) || (most !== null && most !== LIGHT)) return refuse(400);

  let answer;
  try {
    const signal = AbortSignal.timeout(9000);
    for (const width of WIDTHS.filter((w) => most === null || w <= Number(most))) {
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
