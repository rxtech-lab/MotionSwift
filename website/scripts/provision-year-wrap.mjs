import {database} from '../lib/db.mjs';
import {reviewApp} from '../lib/apps/review.mjs';
import {saveYearWrap,submitReview,withdrawYearWrap} from '../lib/apps/store.mjs';

async function provision() {
  const [action,id,...extra] = process.argv.slice(2);
  if (action === '--withdraw' && id && !extra.length) {
    if (!await withdrawYearWrap(id)) throw Error('Year Wrap revision not found.');
    console.log(JSON.stringify({id,status:'withdrawn'}));
    return;
  }
  if (action) throw Error('Usage: npm run provision:year-wrap [-- --withdraw VERSION_ID]');
  const bucket = process.env.APP_SOUNDTRACK_BUCKET;
  const assetId = process.env.APP_WRAP_SOUNDTRACK_KEY;
  const version = process.env.APP_WRAP_SOUNDTRACK_VERSION;
  if (!bucket || !assetId || !version) throw Error('Configure the Year Wrap bucket, object key, and S3 VersionId.');
  const pin = await saveYearWrap({bucket,assetId,version,start:0,trimStart:0,trimEnd:9,fadeIn:.15,fadeOut:.6});
  const decision = await submitReview(pin.id,process.env.APP_REVIEW_POLICY_ID || 'unconfigured',
    () => reviewApp(pin,new AbortController().signal));
  console.log(JSON.stringify({id:pin.id,...decision}));
  if (decision.status !== 'approved') process.exitCode = 1;
}

try {await provision();}
finally {database().close();}
