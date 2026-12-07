import {locale} from 'next/root-params';
import ReportNotFound from '../../(reports)/not-found';

export default async function NotFound() {
  return <ReportNotFound locale={await locale()}/>;
}
