import {redirect,notFound} from 'next/navigation';
export default async function OpenPull({searchParams}) {
  const {number} = await searchParams;
  if (!/^[1-9]\d*$/.test(number)) notFound();
  redirect('/pr/' + number);
}
