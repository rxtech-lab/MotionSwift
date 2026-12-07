import {redirect,notFound} from 'next/navigation';
export default async function OpenRun({searchParams}) {
  const {run} = await searchParams;
  if (typeof run !== 'string' || !/^[1-9]\d*-[1-9]\d*$/.test(run)) notFound();
  redirect('/runs/' + run);
}
