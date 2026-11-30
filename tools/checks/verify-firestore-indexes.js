#!/usr/bin/env node
/**
 * Checks that every org-scoped Firestore query the app runs has a composite
 * index declared for it.
 *
 * Why this exists: the Firestore emulator creates indexes on demand, but
 * production refuses a query it has no index for, with
 * `failed-precondition: The query requires an index`. So a query can pass every
 * local test, every emulator-backed Maestro drive and the whole verify chain,
 * and then fail the first time a real member opens the screen. That happened
 * on 30 Nov 2026 with the expense list.
 *
 * What it does: every org query goes through `startOrgSubscription(collection,
 * mapper, callback, configure)`, and `configure` is where the extra `.where()`
 * and `.orderBy()` clauses live. The base query always carries
 * `where("orgId", "==", ...)`, so any additional equality or any ordering on a
 * different field needs a composite index.
 *
 * It is deliberately a *lower* bound: it proves the indexes it can infer exist,
 * not that every possible query shape is covered. A query built outside
 * `startOrgSubscription` is invisible to it.
 */
const fs = require("fs");
const path = require("path");

const repoRoot = path.join(__dirname, "..", "..");
const servicesDir = path.join(repoRoot, "apps", "mobile", "src", "services");
const indexesFile = path.join(repoRoot, "backend", "firebase", "firestore.indexes.json");

const quoted = (value) => value.replace(/^['"]|['"]$/g, "");

/** Pulls every startOrgSubscription call out of a service file. */
const parseQueries = (source, fileName) => {
  const queries = [];
  const marker = "startOrgSubscription(";
  let from = 0;

  for (;;) {
    const at = source.indexOf(marker, from);
    if (at === -1) {
      break;
    }
    from = at + marker.length;

    // The call's arguments, up to the start of the next call or 25 lines on.
    const rest = source.slice(from);
    const next = rest.indexOf(marker);
    const block = rest.slice(0, next === -1 ? 1200 : Math.min(next, 1200));

    const collectionMatch = block.match(/^\s*(["'][a-zA-Z_]+["'])/);
    if (!collectionMatch) {
      continue;
    }
    const collection = quoted(collectionMatch[1]);

    const whereFields = Array.from(
      block.matchAll(/\.where\(\s*(["'][a-zA-Z_.]+["'])/g),
    ).map((match) => quoted(match[1]));

    const orderByMatch = block.match(/\.orderBy\(\s*(["'][a-zA-Z_.]+["'])/);
    const orderBy = orderByMatch ? quoted(orderByMatch[1]) : null;

    queries.push({ collection, whereFields, orderBy, fileName });
  }
  return queries;
};

/**
 * The index shapes a query needs, as ordered field lists.
 *
 * Only queries that *order* by a field need a composite index. Firestore
 * serves equality-only queries - `orgId == x && status == "active"` - by
 * merging its automatic single-field indexes, which is why most of this app's
 * queries need nothing declared. Add an `orderBy` on a different field and
 * the merge no longer works, so an index has to exist.
 */
const requiredIndexes = ({ whereFields, orderBy }) => {
  if (!orderBy) {
    return [];
  }
  const unique = Array.from(new Set(whereFields)).filter(
    (field) => field !== orderBy,
  );
  const shapes = [["orgId", orderBy]];

  // Extra equalities are usually applied conditionally, so both the filtered
  // and unfiltered shapes reach Firestore and both need covering.
  for (const field of unique) {
    shapes.push(["orgId", field, orderBy]);
  }
  if (unique.length > 1) {
    shapes.push(["orgId", ...unique, orderBy]);
  }
  return shapes;
};

const indexCovers = (index, shape) => {
  const fields = index.fields.map((field) => field.fieldPath);
  if (fields.length < shape.length) {
    return false;
  }
  // The declared index must begin with exactly the shape we need; trailing
  // fields are harmless, a different prefix is not.
  return shape.every((field, position) => fields[position] === field);
};

const main = () => {
  if (!fs.existsSync(indexesFile)) {
    console.error(`Index check failed: ${indexesFile} is missing.`);
    process.exit(1);
  }
  const declared = JSON.parse(fs.readFileSync(indexesFile, "utf8")).indexes ?? [];

  const queries = fs
    .readdirSync(servicesDir)
    .filter((name) => name.endsWith(".ts"))
    .flatMap((name) =>
      parseQueries(fs.readFileSync(path.join(servicesDir, name), "utf8"), name),
    );

  const missing = [];
  for (const query of queries) {
    for (const shape of requiredIndexes(query)) {
      const covered = declared.some(
        (index) =>
          index.collectionGroup === query.collection && indexCovers(index, shape),
      );
      if (!covered) {
        missing.push({ ...query, shape });
      }
    }
  }

  if (missing.length) {
    console.error("\nFirestore index check failed.\n");
    console.error(
      "These queries would be refused in production with\n" +
        '"failed-precondition: The query requires an index".\n' +
        "The emulator creates indexes on demand, so local runs will not catch it.\n",
    );
    for (const entry of missing) {
      console.error(`  ${entry.collection}  (${entry.fileName})`);
      console.error(`    needs: ${entry.shape.join(", ")}`);
    }
    console.error(
      "\nAdd them to backend/firebase/firestore.indexes.json and deploy with\n" +
        "  npx firebase deploy --only firestore:indexes\n",
    );
    process.exit(1);
  }

  console.log(
    `Firestore index check passed (${queries.length} org queries, ${declared.length} indexes).`,
  );
};

main();
