import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { GET } from "../api/plate.js";

const ID = "2d484387-2509-5e8e-2c43-22f9981972eb";
const realFetch = globalThis.fetch;
const ask = (image, more = "") => GET(new Request(`http://localhost/api/plate/?image=${encodeURIComponent(image)}${more}`));
afterEach(() => {
  globalThis.fetch = realFetch;
});

test("a picture is passed on and cached", async () => {
  let asked;
  globalThis.fetch = async (url) => {
    asked = url;
    return new Response("jpeg", { headers: { "content-type": "image/jpeg" } });
  };
  const answer = await ask(ID);
  assert.equal(asked, `https://www.artic.edu/iiif/2/${ID}/full/843,/0/default.jpg`);
  assert.equal(await answer.text(), "jpeg");
  assert.match(answer.headers.get("cache-control"), /s-maxage=\d+/);
});

test("a picture narrower than the usual width is asked for smaller", async () => {
  globalThis.fetch = async (url) =>
    url.includes("/full/400,/")
      ? new Response("small", { headers: { "content-type": "image/jpeg" } })
      : new Response("refused", { status: 403, headers: { "content-type": "image/jpeg" } });
  const answer = await ask(ID);
  assert.equal(answer.status, 200);
  assert.equal(await answer.text(), "small");
});

test("the light picture is asked for at its own width, and no other width is allowed", async () => {
  const asked = [];
  globalThis.fetch = async (url) => {
    asked.push(url);
    return new Response("light", { headers: { "content-type": "image/jpeg" } });
  };
  assert.equal((await ask(ID, "&width=400")).status, 200);
  assert.deepEqual(asked, [`https://www.artic.edu/iiif/2/${ID}/full/400,/0/default.jpg`]);
  for (const width of ["", "401", "5000", "full"]) assert.equal((await ask(ID, `&width=${width}`)).status, 400);
  assert.equal(asked.length, 1);
});

test("only a museum image id is ever fetched", async () => {
  globalThis.fetch = () => assert.fail("nothing should be fetched");
  for (const image of ["", "../../secret", `${ID}/../x`, "https://example.com/"]) {
    assert.equal((await ask(image)).status, 400);
  }
});

test("a bot check or a failure is not passed on as a picture, nor cached", async () => {
  const failures = [
    async () => new Response("<html>", { headers: { "content-type": "text/html" } }),
    async () => new Response("", { status: 403 }),
    async () => {
      throw new Error("offline");
    },
  ];
  for (const failure of failures) {
    globalThis.fetch = failure;
    const answer = await ask(ID);
    assert.equal(answer.status, 502);
    assert.equal(answer.headers.get("cache-control"), "no-store");
  }
});
