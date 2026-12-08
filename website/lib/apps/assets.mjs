import {GetObjectCommand,S3Client} from '@aws-sdk/client-s3';

let client;
const maxBytes = 15_000_000;
const types = new Set(['audio/mpeg','audio/wav','audio/mp4','audio/aac','audio/ogg','audio/flac']);

export async function readSoundtrack(music,signal) {
  if (!music?.bucket || !music.version || music.version === 'null') throw Error('Soundtrack unavailable.');
  client ??= new S3Client({});
  const object = await client.send(new GetObjectCommand({
    Bucket:music.bucket,Key:music.assetId,VersionId:music.version,
  }),{abortSignal:signal});
  const {Body:body,ContentType:type,ContentLength:length} = object;
  if (!body || object.VersionId !== music.version || !types.has(type) || !Number.isSafeInteger(length) || length < 1 || length > maxBytes) {
    body?.destroy();
    throw Error('The pinned soundtrack is unavailable or unreadable.');
  }
  return {body,type,length};
}
