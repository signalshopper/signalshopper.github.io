// Looks at the live site and says what it found.
//
// Like the status file, what comes back is facts and no verdict: did the site answer, what does
// it list, and is each file it serves for the engine's provider the one the engine last wrote.
// rules.json turns those facts into the light. It only reads, and only the site's public files.
//
// The site lists its providers in one file. A provider's own files sit beside that list, under
// providers/<id>/. The status file names the engine's provider and carries a hash of each file
// the last run wrote, so a file is the same when its hash is.
//
// A provider the list marks `"live"` is read by the site's pages from the site's database, and one
// marked `"live": "only"` has no file beside the list at all. Its files are not asked for here:
// they are not what a reader is shown, and for "only" they are not there. What the database shows
// cannot be read from here, where nobody is signed in. The sender says it, in the ledger
// (`engine/post.py`), and judge.mjs reads it there.

export async function sha256(bytes) {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

// `site` is the rules file's "site" section. `status` is the status file, or null.
// `tools` lets a test hand in its own fetch and clock.
export async function probe(site, status, tools = {}) {
  const get = tools.fetch || globalThis.fetch.bind(globalThis);
  const now = tools.now || (() => new Date());
  const engine = status && status.provider ? status.provider.id : undefined;
  const found = { probedAt: now().toISOString(), address: site.address, answered: false, listRead: false, engineKnown: engine !== undefined };
  if (engine !== undefined) found.engineId = engine;

  const list = new URL(site.providers, site.address);
  let answer;
  try {
    answer = await get(list.href, { cache: "no-store" });
  } catch (error) {
    found.error = String((error && error.message) || error);
    return found;
  }
  found.answered = true;
  found.httpStatus = answer.status;
  const changed = answer.headers && answer.headers.get("last-modified");
  if (changed && !Number.isNaN(Date.parse(changed))) found.changed = new Date(changed).toISOString();
  if (!answer.ok) return found;

  let providers;
  try {
    providers = (await answer.json()).providers;
    if (!Array.isArray(providers)) throw new Error("no list");
  } catch {
    found.error = "Its provider list could not be read.";
    return found;
  }
  found.listRead = true;
  found.providers = providers.map((provider) => provider.id);
  found.providerCount = providers.length;
  found.sampleCount = providers.filter((provider) => provider.sample === true).length;
  if (engine === undefined) return found;

  const entry = providers.find((provider) => provider.id === engine);
  found.listed = entry !== undefined;
  if (!found.listed) return found;
  // Where the site's pages read this provider from. With "database", `committed` says whether files are kept beside the list to fall back to.
  found.reads = entry.live === true || entry.live === "only" ? "database" : "files";
  if (found.reads === "database") {
    found.committed = entry.live !== "only";
    return found;
  }

  const files = status.files || [];
  const looked = await Promise.all(files.map(async (file) => {
    const at = new URL(`providers/${encodeURIComponent(engine)}/${encodeURIComponent(file.name)}`, list);
    try {
      const one = await get(at.href, { cache: "no-store" });
      if (!one.ok) return "missing";
      return (await sha256(await one.arrayBuffer())) === file.sha256 ? "same" : "different";
    } catch {
      return "missing";
    }
  }));
  const count = (kind) => looked.filter((one) => one === kind).length;
  found.filesWritten = files.length;
  found.filesSame = count("same");
  found.filesDifferent = count("different");
  found.filesMissing = count("missing");
  found.filesBehind = found.filesDifferent + found.filesMissing;
  found.notSame = files.filter((_, index) => looked[index] !== "same").map((file) => file.name).slice(0, 10);
  return found;
}
