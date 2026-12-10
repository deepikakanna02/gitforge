/**
 * Bring MongoDB indexes in line with the Mongoose schemas.
 *
 *   npm run db:sync-indexes            # dry run: lists what would change
 *   npm run db:sync-indexes -- --apply # creates missing indexes and drops stale ones
 *
 * Only indexes change; no documents are read, modified or deleted. Needed once on databases
 * created before Phase 1, whose text indexes on `files` and `repositories` used the default
 * `language_override: "language"` and so rejected documents whose `language` field holds a
 * programming language name (e.g. "Markdown").
 */
import mongoose from 'mongoose';
import { env } from '../src/config/env';
import '../src/models/User.model';
import '../src/models/Repository.model';
import '../src/models/File.model';
import '../src/models/Commit.model';
import '../src/models/Issue.model';
import '../src/models/PullRequest.model';
import '../src/models/Comment.model';
import '../src/models/Notification.model';
import '../src/models/Social.model';
import '../src/models/Organization.model';
import '../src/models/RepositoryCounter.model';
import '../src/models/BranchBase.model';
import '../src/models/Event.model';
import '../src/models/Release.model';
import '../src/models/Webhook.model';

async function main() {
  const apply = process.argv.includes('--apply');
  await mongoose.connect(env.MONGODB_URI);
  console.log(`Database: ${mongoose.connection.db!.databaseName}${apply ? '' : ' (dry run)'}`);

  for (const model of Object.values(mongoose.models)) {
    const diff = await model.diffIndexes();
    if (!diff.toDrop.length && !diff.toCreate.length) continue;
    console.log(`\n${model.collection.collectionName}`);
    diff.toDrop.forEach((name) => console.log(`  - drop   ${name}`));
    diff.toCreate.forEach((spec) => console.log(`  + create ${JSON.stringify(spec)}`));
    if (apply) await model.syncIndexes();
  }

  console.log(apply ? '\nDone.' : '\nNothing changed. Re-run with --apply to make these changes.');
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
