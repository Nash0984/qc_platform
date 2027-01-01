// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file Records the platform walkthroughs from the clip files in platform_video_clips: it narrates the captions, builds fresh sample data for each clip, signs the person in with a password and a virtual passkey, performs the steps and captures 3200x2000 frames with each caption's time and the close-up the export should show.
 * @module platform_video_recording.browser
 * @see https://chromedevtools.github.io/devtools-protocol/tot/WebAuthn/
 * @remarks
 * Data handled: invented accounts and cases in disposable storage, test passkeys held in the browser only, and recorded walkthroughs; no hosted data.
 * Access: developer-invoked browser recording through the application's actual sign-in and role checks.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";
import {
  chromium,
  type Browser,
  type Locator,
  type Page,
} from "playwright-core";
import { BASE_URL, WEB_ROOT } from "./support.js";
import { attachApplication } from "./browser_transport.js";
import { STAFF, emailOf, recordingFixture } from "./platform_video_fixture.js";
import { pdfBrowserOptions } from "../server/domain/letters_pdf.js";
import type { ClipData, Scene, Step } from "./platform_video_clips/scene.js";
import type { Person } from "./platform_video_fixture.js";
import { CUTS } from "./platform_video_clips/cuts.js";
import { rentVariance } from "./platform_video_clips/rent_variance.js";
import { ruleCheck } from "./platform_video_clips/rule_check.js";
import { supervisoryClearance } from "./platform_video_clips/supervisory_clearance.js";
import { monthlyRate } from "./platform_video_clips/monthly_rate.js";
import { errorActions } from "./platform_video_clips/error_actions.js";
import { reviewerAccess } from "./platform_video_clips/reviewer_access.js";
import { extraCheck } from "./platform_video_clips/extra_check.js";
import { training } from "./platform_video_clips/training.js";

const CLIPS: ClipData[] = [
  rentVariance,
  ruleCheck,
  supervisoryClearance,
  monthlyRate,
  errorActions,
  reviewerAccess,
  extraCheck,
  training,
  ...CUTS,
];
const out = "generated-artifacts/platform-videos";
const VIEWPORT = { width: 1280, height: 800 };
/** 1280x800 at 2.5 device pixels is 3200x2000, so a close-up 800 pixels wide still has a pixel for every pixel of the 1920 wide export. */
const SCALE = 2.5;
/** The picture above the caption band is 1920x864, so a close-up is 0.45 as high as it is wide. */
const SHAPE = 864 / 1920;
/** The narrowest close-up after a click, and on a figure being discussed, in page pixels. */
const CLICK_WIDTH = 960;
const LOOK_WIDTH = 900;

type Cookies = Awaited<
  ReturnType<import("playwright-core").BrowserContext["cookies"]>
>;

interface View {
  at: number;
  x: number;
  y: number;
  w: number;
}
interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}
const clamp = (value: number, low: number, high: number) =>
  Math.min(Math.max(value, low), high);
/** The part of the page to show: around the box, never narrower than `least`, never past the page. */
function around(box: Box, least: number): Omit<View, "at"> {
  const w = clamp(
    Math.max(box.width * 1.2, (box.height * 1.2) / SHAPE),
    least,
    VIEWPORT.width,
  );
  return {
    w,
    x: clamp(box.x + box.width / 2 - w / 2, 0, VIEWPORT.width - w),
    y: clamp(
      box.y + box.height / 2 - (w * SHAPE) / 2,
      0,
      VIEWPORT.height - w * SHAPE,
    ),
  };
}
const FRAME = {
  width: VIEWPORT.width * SCALE,
  height: VIEWPORT.height * SCALE,
};
/** Quiet time after the narrator finishes a caption, in milliseconds. */
const AFTER_NARRATION = 700;
const SHORTEST_CAPTION = 3200;

interface Narration {
  file: string;
  seconds: number;
}
const REGISTER =
  /^(Register a passkey or security key|Set up a security key or passkey)$/;
const narrate = (lines: string[]): Narration[] =>
  JSON.parse(
    execFileSync("npm", ["run", "--silent", "videos:narrate"], {
      input: JSON.stringify({ out: resolve(out, "narration"), lines }),
    }).toString(),
  ) as Narration[];

/** The gray placeholder shapes the portal draws while a page or panel loads. */
const PLACEHOLDER = ".animate-pulse";
/** Tells the recorder while the page shows its loading text or placeholder shapes. */
const LOADING = `(() => {
  let last = false;
  const check = () => {
    const now = !!document.querySelector('${PLACEHOLDER}') || /Loading(\\.\\.\\.|…)/.test(document.body?.innerText ?? '');
    if (now !== last) { last = now; window.qcpLoading(now, Date.now()); }
  };
  // A new document starts loaded, whatever the last one was doing when it was left.
  window.qcpLoading(false, Date.now());
  new MutationObserver(check).observe(document, { subtree: true, childList: true, characterData: true });
})();`;

/** Nudges the pointer's opacity, which makes the browser send a new frame. */
const REPAINT = `(() => {
  const cursor = document.getElementById('qcp-recording-cursor');
  if (cursor) cursor.style.opacity = cursor.style.opacity === '0.99' ? '1' : '0.99';
})()`;

/** A visible pointer, so a viewer can follow each click. */
const CURSOR = `(() => {
  const mount = () => {
    if (document.getElementById('qcp-recording-cursor')) return;
    const style = document.createElement('style');
    style.textContent =
      '#qcp-recording-cursor{position:fixed;left:0;top:0;z-index:2147483647;width:26px;height:33px;pointer-events:none;transform:translate3d(620px,420px,0);filter:drop-shadow(1px 2px 2px rgb(0 0 0 / 60%))}' +
      '#qcp-recording-cursor svg{width:100%;height:100%;overflow:visible}' +
      '#qcp-recording-cursor.qcp-pressed circle{animation:qcp-ring 420ms ease-out}' +
      '@keyframes qcp-ring{from{opacity:.95;r:5px}to{opacity:0;r:19px}}';
    const cursor = document.createElement('div');
    cursor.id = 'qcp-recording-cursor';
    cursor.setAttribute('aria-hidden', 'true');
    cursor.innerHTML = '<svg viewBox="0 0 32 40"><circle cx="13" cy="14" r="5" fill="rgb(255 213 79 / 30%)" stroke="#ffd54f" stroke-width="2" opacity="0"></circle><path d="M3 2v29l8-7 6 12 6-3-6-12 11-1L3 2z" fill="#fff" stroke="#111827" stroke-width="2.4" stroke-linejoin="round"></path></svg>';
    document.body.append(style, cursor);
    document.addEventListener('mousemove', e => { cursor.style.transform = 'translate3d(' + e.clientX + 'px,' + e.clientY + 'px,0)'; });
    document.addEventListener('mousedown', () => { cursor.classList.remove('qcp-pressed'); void cursor.offsetWidth; cursor.classList.add('qcp-pressed'); });
  };
  if (document.body) mount();
  else document.addEventListener('DOMContentLoaded', mount, { once: true });
})();`;

const inView = async (target: Locator) => {
  const box = await target.boundingBox();
  return (
    !!box &&
    box.y >= 0 &&
    box.y + Math.min(box.height, VIEWPORT.height - 120) <= VIEWPORT.height
  );
};

const loaded = (page: Page) =>
  page
    .locator(PLACEHOLDER)
    .or(page.getByText("Loading...", { exact: true }))
    .first()
    .waitFor({ state: "hidden", timeout: 20_000 });

/** Draws an outline around the box; `null` takes it away. A script string, because the Node type check has no DOM. */
const outline = (page: Page, box: Box | null) =>
  page.evaluate(`(() => {
    document.getElementById('qcp-recording-mark')?.remove();
    const box = ${JSON.stringify(box)};
    if (!box) return;
    const mark = document.createElement('div');
    mark.id = 'qcp-recording-mark';
    mark.setAttribute('aria-hidden', 'true');
    mark.style.cssText = 'position:fixed;z-index:2147483646;pointer-events:none;border:3px solid #ffbe2e;border-radius:6px;box-shadow:0 0 0 2px #162e51;left:' + (box.x - 6) + 'px;top:' + (box.y - 6) + 'px;width:' + (box.width + 12) + 'px;height:' + (box.height + 12) + 'px';
    document.body.append(mark);
  })()`);

type Camera = (view: Omit<View, "at">) => void;

function scene(page: Page, fx: Scene["fx"], camera: Camera): Scene {
  /** Scrolls in small wheel steps, so the viewer sees where the page goes. */
  const reveal = async (target: Locator) => {
    await target.waitFor();
    await outline(page, null);
    const wide = (box: Box) =>
      camera(around({ ...box, x: 0, width: VIEWPORT.width }, VIEWPORT.width));
    let still = 0;
    for (let i = 0; i < 80; i++) {
      const box = await target.boundingBox();
      assert.ok(box, "The captioned element is on the page.");
      const height = Math.min(box.height, VIEWPORT.height - 240);
      const offset = box.y + height / 2 - VIEWPORT.height / 2;
      if (box.y >= 90 && box.y + height <= VIEWPORT.height - 40)
        return wide({ ...box, height });
      wide({ ...box, y: VIEWPORT.height / 2 - 1, height: 2 });
      await page.mouse.move(760, 500);
      await page.mouse.wheel(
        0,
        // Long pages move in bigger steps, so no scroll lasts long.
        Math.sign(offset) *
          Math.min(Math.max(160, Math.abs(offset) / 4), Math.abs(offset)),
      );
      await page.waitForTimeout(70);
      const after = await target.boundingBox();
      // The top or bottom of the page stops the scroll. A large frame can be slow to draw, so one still reading is not enough.
      still = after && Math.abs(after.y - box.y) < 1 ? still + 1 : 0;
      if (still > 3) break;
    }
    assert.ok(await inView(target), "The captioned element came into view.");
    const end = await target.boundingBox();
    if (end) wide(end);
  };
  /** Moves the pointer to the element and presses it. */
  const press = async (target: Locator) => {
    const box = await target.boundingBox();
    assert.ok(box, "The click target is visible.");
    await outline(page, null);
    camera(around(box, CLICK_WIDTH));
    await page.waitForTimeout(350);
    await page.mouse.move(box.x + box.width * 0.46, box.y + box.height * 0.56, {
      steps: 28,
    });
    await page.waitForTimeout(160);
    await page.mouse.down();
    await page.waitForTimeout(90);
    await page.mouse.up();
    await page.waitForTimeout(450);
  };
  const click = async (target: Locator) => {
    await reveal(target);
    await press(target);
  };
  return {
    page,
    fx,
    password: fx.password,
    reveal,
    click,
    look: async (target) => {
      await reveal(target);
      const box = await target.boundingBox();
      assert.ok(box, "The element to look at is on the page.");
      await outline(page, box);
      camera(around(box, LOOK_WIDTH));
    },
    find: async (block, phrase) => {
      // A script string, because the Node type check has no DOM.
      const script = `(() => {
        const words = ${JSON.stringify(phrase)};
        const node = [...document.querySelectorAll(${JSON.stringify(block)})].find(e => e.textContent.includes(words));
        const range = document.createRange();
        const at = node.textContent.indexOf(words);
        range.setStart(node.firstChild, at);
        range.setEnd(node.firstChild, at + words.length);
        window.getSelection().removeAllRanges();
        window.getSelection().addRange(range);
        return range.getBoundingClientRect().top;
      })()`;
      await page.locator(block).filter({ hasText: phrase }).waitFor();
      const top = () => page.evaluate<number>(script);
      for (let i = 0; i < 200; i++) {
        const offset = (await top()) - VIEWPORT.height / 3;
        if (Math.abs(offset) < 40) break;
        await page.mouse.move(900, 500);
        await page.mouse.wheel(
          0,
          Math.sign(offset) *
            Math.min(Math.max(200, Math.abs(offset) / 4), Math.abs(offset)),
        );
        await page.waitForTimeout(60);
      }
      const at = await top();
      assert.ok(
        at > 0 && at < VIEWPORT.height - 40,
        `"${phrase}" is on screen`,
      );
      // The column of text that holds the phrase, so no line is cut at either side.
      const column = await page
        .locator(block)
        .filter({ hasText: phrase })
        .first()
        .boundingBox();
      assert.ok(column, "The text column is on the page.");
      camera(
        around(
          { x: column.x, y: at - 20, width: column.width, height: 120 },
          LOOK_WIDTH,
        ),
      );
    },
    type: async (target, text) => {
      await click(target);
      await page.keyboard.press("ControlOrMeta+a");
      await page.keyboard.type(text, { delay: 32 });
    },
    menu: async (key) => {
      const me = (await page.evaluate(async () =>
        (await fetch("/api/auth/me")).json(),
      )) as { pages: { key: string; group?: string }[] };
      const section = me.pages.find((p) => p.key === key)?.group;
      assert.ok(section, `"${key}" is a page this person can open`);
      // Messages is linked from the top bar, every other section from the side menu.
      const link = page.locator(`a[href="#/${key}"]:visible`).first();
      await press(
        page
          .getByRole("link", { name: new RegExp(`^${section}( ?\\d+)?$`) })
          .first(),
      );
      await loaded(page);
      if ((await link.getAttribute("aria-current")) === "page") return;
      await press(link);
      await loaded(page);
    },
  };
}

interface Chapter {
  at: number;
  until: number;
  title: string;
  detail: string;
  audio: string;
}

async function record(browser: Browser, clip: ClipData, voice: Narration[]) {
  const [why, ...lines] = voice;
  const gain = lines.pop()!;
  const fx = await recordingFixture();
  try {
    await clip.prepare?.(fx);
    const email = emailOf(clip.person);
    let address = 1;
    let loading = false;
    // A frame can arrive before the page reports loading, so the spans are applied again afterwards.
    const spans: { from: number; to: number }[] = [];
    const open = async (capture: boolean) => {
      const context = await browser.newContext({
        viewport: VIEWPORT,
        deviceScaleFactor: SCALE,
        reducedMotion: "reduce",
      });
      if (capture) {
        // A screen that is still loading is left out of the video: the last full screen stays up.
        await context.exposeFunction(
          "qcpLoading",
          (now: boolean, at: number) => {
            loading = now;
            if (now) spans.push({ from: at, to: Infinity });
            else if (spans.at(-1)?.to === Infinity) spans.at(-1)!.to = at + 150;
          },
        );
        await context.addInitScript(LOADING);
        await context.addInitScript(CURSOR);
      }
      await attachApplication(context, fx.e.app, `192.0.2.${address++}`);
      const page = await context.newPage();
      const cdp = await context.newCDPSession(page);
      await cdp.send("WebAuthn.enable");
      const { authenticatorId } = await cdp.send(
        "WebAuthn.addVirtualAuthenticator",
        {
          options: {
            protocol: "ctap2",
            transport: "internal",
            hasResidentKey: true,
            hasUserVerification: true,
            isUserVerified: true,
            automaticPresenceSimulation: true,
          },
        },
      );
      return { context, page, cdp, authenticatorId };
    };
    const signIn = async (page: Page, second: RegExp, as = email) => {
      await page.goto(BASE_URL);
      await page.getByLabel("Email", { exact: true }).fill(as);
      await page.getByLabel("Password", { exact: true }).fill(fx.password);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await page.getByRole("button", { name: second }).click();
      await page
        .getByRole("navigation", { name: "Main", exact: true })
        .waitFor();
    };
    // Off camera: register the second sign-in step of anyone else the clip lists as set up or changes to, and keep their sessions.
    const others = new Set([
      ...(clip.registered ?? []),
      ...clip.steps.flatMap((s) => (s.person ? [s.person] : [])),
    ]);
    others.delete(clip.person);
    const sessions = new Map<Person, Cookies>();
    for (const who of others) {
      const other = await open(false);
      await signIn(other.page, REGISTER, emailOf(who));
      sessions.set(who, await other.context.cookies());
      await other.context.unrouteAll({ behavior: "ignoreErrors" });
      await other.context.close();
    }
    // Off camera: register the person's passkey once.
    const setup = await open(false);
    await signIn(setup.page, REGISTER);
    const { credentials } = await setup.cdp.send("WebAuthn.getCredentials", {
      authenticatorId: setup.authenticatorId,
    });
    assert.ok(credentials.length, `A passkey was registered for ${email}`);
    await setup.context.unrouteAll({ behavior: "ignoreErrors" });
    await setup.context.close();

    const { context, page, cdp, authenticatorId } = await open(true);
    for (const credential of credentials)
      await cdp.send("WebAuthn.addCredential", { authenticatorId, credential });
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    if (clip.fromSignIn) {
      await page.goto(BASE_URL);
      await page.getByLabel("Email", { exact: true }).waitFor();
    } else
      await signIn(
        page,
        /^Use a (passkey or security key|security key or passkey)$/,
      );
    await loaded(page);
    await page.waitForTimeout(800);

    const frames = join(out, "raw", clip.id);
    rmSync(frames, { recursive: true, force: true });
    mkdirSync(frames, { recursive: true });
    const taken: { file: string; time: number }[] = [];
    let started = 0;
    await page.screencast.start({
      size: FRAME,
      quality: 95,
      onFrame: ({ data, timestamp }) => {
        if (loading) return;
        // When the browser drew the frame. A large frame can arrive well after that.
        const time = timestamp;
        assert.ok(Math.abs(Date.now() - time) < 60_000, "A frame time in ms.");
        started ||= time;
        const file = `${String(taken.length).padStart(6, "0")}.jpg`;
        writeFileSync(join(frames, file), data);
        taken.push({ file, time });
      },
    });
    // A first paint produces the first frame on a still page.
    await page.mouse.move(640, 420);
    await page.waitForTimeout(600);
    assert.ok(started, "The screen capture started.");

    const chapters: Chapter[] = [];
    const elapsed = () => (Date.now() - started) / 1000;
    const views: View[] = [];
    const camera: Camera = (view) => {
      const last = views.at(-1);
      const same =
        last &&
        Math.abs(last.x - view.x) < 40 &&
        Math.abs(last.y - view.y) < 30 &&
        Math.abs(last.w - view.w) < 80;
      if (!same) views.push({ at: elapsed(), ...view });
    };
    camera({
      x: 0,
      y: (VIEWPORT.height - VIEWPORT.width * SHAPE) / 2,
      w: VIEWPORT.width,
    });
    const tools = scene(page, fx, camera);
    let current = clip.person;
    const become = async (who: Person) => {
      if (who === current) return;
      // The first person's session is the one the recording itself signed in with.
      sessions.set(current, await context.cookies());
      const session = sessions.get(who);
      assert.ok(session, `${who} has a session`);
      await context.clearCookies();
      await context.addCookies(session);
      await page.goto(`${BASE_URL}/#/`);
      await page.reload();
      await page
        .getByRole("navigation", { name: "Main", exact: true })
        .getByText(STAFF[who].name)
        .or(page.getByText(STAFF[who].name))
        .first()
        .waitFor();
      current = who;
    };
    const caption = async (step: Step, line: Narration) => {
      await become(step.person ?? clip.person);
      await step.before?.(tools);
      await loaded(page);
      // Frames drawn while the page was loading were left out, so draw the loaded screen again.
      await page.waitForTimeout(250);
      await page.evaluate(REPAINT);
      const subject = step.shows?.(page);
      if (subject) await tools.reveal(subject);
      await page.waitForTimeout(500);
      if (subject)
        assert.ok(
          await inView(subject),
          `${step.title}: its subject is on screen`,
        );
      assert.doesNotMatch(
        await page.locator("body").innerText(),
        /maryland/i,
        "No recorded screen names Maryland.",
      );
      const at = elapsed();
      await step.during?.(tools);
      // With nothing to do, the picture moves in on what the caption is about.
      if (!step.during && subject) {
        await page.waitForTimeout(900);
        await tools.look(subject);
      }
      const hold = Math.max(
        SHORTEST_CAPTION,
        line.seconds * 1000 + AFTER_NARRATION,
      );
      const left = at * 1000 + hold - elapsed() * 1000;
      if (left > 0) await page.waitForTimeout(left);
      chapters.push({
        at,
        until: elapsed(),
        title: step.title,
        detail: step.detail,
        audio: line.file,
      });
      await outline(page, null);
    };
    try {
      for (const [index, step] of clip.steps.entries())
        await caption(step, lines[index]);
    } catch (error) {
      // The screen at the failed step, so the clip file can be corrected.
      await page.screenshot({
        path: join(out, `${clip.id}-failed.png`),
        fullPage: true,
      });
      throw error;
    }
    await page.waitForTimeout(800);
    const duration = elapsed();
    await page.screencast.stop();
    await context.unrouteAll({ behavior: "ignoreErrors" });
    await context.close();
    assert.deepEqual(errors, [], `${clip.title}: browser errors`);

    const shown = taken.filter(
      ({ time }) => !spans.some(({ from, to }) => time >= from && time < to),
    );
    // Frames arrive only when the screen changes, so each one is held until the next.
    const list = join(frames, "frames.txt");
    writeFileSync(
      list,
      shown
        .map(({ file, time }, i) => {
          const next = shown[i + 1]?.time ?? started + duration * 1000;
          return `file '${file}'\nduration ${Math.max(next - time, 1) / 1000}\n`;
        })
        .join("") + `file '${shown.at(-1)!.file}'\n`,
    );
    const source = join(out, "raw", `${clip.id}.mp4`);
    execFileSync("ffmpeg", [
      "-y",
      "-v",
      "error",
      "-f",
      "concat",
      "-safe",
      "0",
      "-i",
      list,
      "-vf",
      "fps=30",
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-crf",
      "16",
      "-pix_fmt",
      "yuv420p",
      source,
    ]);
    rmSync(frames, { recursive: true, force: true });
    console.log(`Recorded ${clip.id}: ${Math.round(duration)} seconds`);
    return {
      id: clip.id,
      title: clip.title,
      silent: clip.silent ?? false,
      role: STAFF[clip.person].role,
      source,
      why: { text: clip.why, audio: why.file, seconds: why.seconds },
      gain: { text: clip.gain, audio: gain.file, seconds: gain.seconds },
      views,
      chapters,
      errors,
      duration,
      lead: 0,
      recordedFrom: execFileSync("git", ["rev-parse", "HEAD"])
        .toString()
        .trim(),
    };
  } finally {
    await fx.e.app.close();
    await fx.e.db.close();
  }
}

test("record the platform walkthroughs", { timeout: 1_800_000 }, async () => {
  for (const key of [
    "DATABASE_URL",
    "DATABASE_URL_DIRECT",
    "TEST_DATABASE_URL",
    "TEST_DATABASE_URL_DIRECT",
  ])
    assert.equal(process.env[key], undefined, `Recording refuses ${key}`);
  mkdirSync(out, { recursive: true });
  cpSync("generated-artifacts/browser-build", WEB_ROOT, { recursive: true });
  const selected = process.env.QCP_RECORDING_CLIPS?.split(",");
  const chosen = CLIPS.filter((c) => !selected || selected.includes(c.id));
  // Every line is narrated before the browser opens, so each caption's length is known.
  // A silent clip has no voice: each caption is held for the time it takes to read.
  const linesOf = (c: ClipData) => [
    c.why,
    ...c.steps.map((s) => s.detail),
    c.gain,
  ];
  const spoken = chosen.filter((c) => !c.silent).flatMap(linesOf);
  const voices = spoken.length ? narrate(spoken) : [];
  const manifest = join(out, "recordings.json");
  // Re-recording some clips keeps the others already in the manifest.
  const clips =
    selected && existsSync(manifest)
      ? (
          JSON.parse(readFileSync(manifest, "utf8")) as {
            clips: { id: string }[];
          }
        ).clips
      : [];
  const options = pdfBrowserOptions();
  const browser = await chromium.launch({
    ...options,
    args: [`--force-device-scale-factor=${SCALE}`],
  });
  try {
    let next = 0;
    for (const clip of chosen) {
      const recorded = await record(
        browser,
        clip,
        clip.silent
          ? linesOf(clip).map(() => ({ file: "", seconds: 0 }))
          : voices.slice(next, (next += clip.steps.length + 2)),
      );
      const at = clips.findIndex((c) => c.id === clip.id);
      if (at >= 0) clips.splice(at, 1, recorded);
      else clips.push(recorded);
      writeFileSync(manifest, JSON.stringify({ clips }, null, 2));
    }
  } finally {
    await browser.close();
  }
});
