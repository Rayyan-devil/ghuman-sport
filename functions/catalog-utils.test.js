const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { validateSiteConfig } = require("./catalog-utils");

const starterConfig = JSON.parse(
  fs.readFileSync(path.join(__dirname, "..", "site-config.seed.json"), "utf8")
);

test("the starter catalog passes server validation", () => {
  const config = validateSiteConfig(starterConfig);
  assert.equal(config.courts["arena-5"].capacityPerSlot, 1);
  assert.equal(config.bookingTimes[0], "5:00 PM");
  assert.equal(config.bookingTimes.at(-1), "5:00 AM");
  assert.equal(config.pages.bookingReview.heading, "Request a booking");
});

test("the server requires copy for every managed page", () => {
  const missingCopy = structuredClone(starterConfig);
  delete missingCopy.pages.signIn.panelHeading;
  assert.throws(() => validateSiteConfig(missingCopy), { code: "invalid-argument" });
});

test("the server rejects unsafe images, invalid times, and excessive capacity", () => {
  const externalImage = structuredClone(starterConfig);
  externalImage.courts["arena-5"].imageUrl = "https://example.com/image.jpg";
  assert.throws(() => validateSiteConfig(externalImage), { code: "invalid-argument" });

  const invalidTime = structuredClone(starterConfig);
  invalidTime.bookingTimes.push("6:00 AM");
  assert.throws(() => validateSiteConfig(invalidTime), { code: "invalid-argument" });

  const excessiveCapacity = structuredClone(starterConfig);
  excessiveCapacity.courts["arena-5"].capacityPerSlot = 501;
  assert.throws(() => validateSiteConfig(excessiveCapacity), { code: "invalid-argument" });
});
